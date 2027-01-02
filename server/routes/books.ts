import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import {type Request, type Response} from 'express';
import {db, linkBookOrphanedTelemetry, syncBookFts} from '../db.ts';
import {syncActiveCharacterForUser} from '../gamification.ts';
import {findDuplicateGroups, mergeDuplicateBooks, type DuplicateReason} from '../duplicates.ts';
import {COMPLETION_THRESHOLD} from '../../shared/constants.ts';
import {SUPPORTED_EBOOK_EXTENSIONS, parseEbookMetadata} from '../ebookParser.ts';
import {buildLibraryBookPath, cleanDisplayFileName, moveFileSafely, relocateBookFileInLibrary} from '../libraryStorage.ts';
import {applyMetadataCandidateToBook, isBookMissingMetadataRow, searchBookMetadataCandidates, type MetadataCandidate} from '../metadataLookup.ts';
import {getWatchStatus} from '../watcher.ts';
import {COVERS_DIR, LIBRARY_DIR, isPathInside, resolveSafeChildPath} from '../paths.ts';
import {deleteBookRecordAndAssets, hydrateBooksWithDetails} from '../booksRepository.ts';
import {coverUpload, upload} from '../uploads.ts';
import {stripHtmlToText} from '../textUtils.ts';

function detectImageExtensionFromFile(
  filePath: string
): '.jpg' | '.png' | '.webp' | '.gif' | '.avif' | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 8) return null;

    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return '.jpg';
    }
    if (
      buf
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ) {
      return '.png';
    }
    const header6 = buf.subarray(0, 6).toString('ascii');
    if (header6 === 'GIF87a' || header6 === 'GIF89a') {
      return '.gif';
    }
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return '.webp';
    }
    if (bytesRead >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      const brand = buf.subarray(8, 12).toString('ascii');
      if (brand === 'avif' || brand === 'avis') {
        return '.avif';
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close failure
      }
    }
  }
}

const router = express.Router();

const AUTHOR_SUFFIX_RE = /^(?:jr|sr|ii|iii|iv|v|phd|m\.?d|esq)\.?$/i;

function getAuthorLastNameSortKey(authorsRaw: string): {
  isUnknown: number;
  lastName: string;
  firstNames: string;
} {
  const trimmed = String(authorsRaw || '').trim();
  if (!trimmed || /^unknown(?:\s+author)?$/i.test(trimmed)) {
    return {isUnknown: 1, lastName: '', firstNames: ''};
  }

  // Pick the first author when separated by ';', '&', or 'and'
  const firstSegment = trimmed.split(/\s*(?:;|\s+&\s+|\s+and\s+)\s*/i)[0]?.trim() || trimmed;

  // Handle "Last, First" vs "First Last, Co-Author"
  if (firstSegment.includes(',')) {
    const commaParts = firstSegment.split(',').map((p) => p.trim()).filter(Boolean);
    if (
      commaParts.length === 2 &&
      !/\s/.test(commaParts[0]) &&
      !AUTHOR_SUFFIX_RE.test(commaParts[1])
    ) {
      return {
        isUnknown: 0,
        lastName: commaParts[0],
        firstNames: commaParts[1],
      };
    }
    // Otherwise treat first comma-separated segment as primary author
    const primary = commaParts[0] || firstSegment;
    const tokens = primary.split(/\s+/).filter(Boolean);
    while (tokens.length > 1 && AUTHOR_SUFFIX_RE.test(tokens[tokens.length - 1])) {
      tokens.pop();
    }
    const lastName = tokens.pop() || '';
    return {isUnknown: 0, lastName, firstNames: tokens.join(' ')};
  }

  const tokens = firstSegment.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && AUTHOR_SUFFIX_RE.test(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  const lastName = tokens.pop() || '';
  return {isUnknown: 0, lastName, firstNames: tokens.join(' ')};
}

router.get('/api/books', (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim();
  const format = String(req.query.format || '').trim().toLowerCase();
  const status = String(req.query.status || '').trim(); // 'reading' | 'finished' | 'unread'
  const sort = String(req.query.sort || 'recent');
  const userId = req.query.userId ? String(req.query.userId) : null;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q) {
    // Combine FTS prefix matching when clean alphanumeric tokens exist with LIKE fallback
    const tokens = q
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length > 0) {
      const ftsQuery = tokens.map((t) => `"${t}"*`).join(' ');
      const likeTerm = `%${q}%`;
      conditions.push(
        `(b.id IN (SELECT book_id FROM books_fts WHERE books_fts MATCH ?) OR b.title LIKE ? OR b.authors LIKE ? OR COALESCE(b.series, '') LIKE ? OR COALESCE(b.partial_md5, '') LIKE ?)`
      );
      params.push(ftsQuery, likeTerm, likeTerm, likeTerm, likeTerm);
    }
  }

  if (format && format !== 'all') {
    conditions.push('lower(b.format) = ?');
    params.push(format);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy =
    sort === 'title'
      ? 'ORDER BY b.title COLLATE NOCASE ASC'
      : sort === 'author'
      ? 'ORDER BY b.title COLLATE NOCASE ASC'
      : sort === 'series'
      ? "ORDER BY CASE WHEN COALESCE(b.series, '') = '' THEN 1 ELSE 0 END ASC, b.series COLLATE NOCASE ASC, COALESCE(b.series_index, 999999) ASC, b.title COLLATE NOCASE ASC"
      : 'ORDER BY b.created_at DESC';

  const rows = db
    .prepare(`SELECT b.* FROM books b ${whereClause} ${orderBy}`)
    .all(...params) as Array<Record<string, unknown>>;

  let hydrated = hydrateBooksWithDetails(rows, userId);

  if (status === 'reading') {
    hydrated = hydrated.filter(
      (b) => !b.isCompleted && b.progress && b.progress.percentage > 0 && b.progress.percentage < COMPLETION_THRESHOLD
    );
  } else if (status === 'finished') {
    hydrated = hydrated.filter((b) => b.isCompleted);
  } else if (status === 'unread') {
    hydrated = hydrated.filter((b) => !b.isCompleted && (!b.progress || b.progress.percentage === 0));
  }

  if (sort === 'lastRead') {
    hydrated.sort((a, b) => (b.stats.lastReadAt || 0) - (a.stats.lastReadAt || 0));
  } else if (sort === 'author') {
    hydrated.sort((a, b) => {
      const ka = getAuthorLastNameSortKey(String(a.authors || ''));
      const kb = getAuthorLastNameSortKey(String(b.authors || ''));
      if (ka.isUnknown !== kb.isUnknown) return ka.isUnknown - kb.isUnknown;
      const lastCmp = ka.lastName.localeCompare(kb.lastName, undefined, {sensitivity: 'base'});
      if (lastCmp !== 0) return lastCmp;
      const firstCmp = ka.firstNames.localeCompare(kb.firstNames, undefined, {sensitivity: 'base'});
      if (firstCmp !== 0) return firstCmp;
      return String(a.title || '').localeCompare(String(b.title || ''), undefined, {
        sensitivity: 'base',
      });
    });
  }

  res.json({books: hydrated, total: hydrated.length});
});

router.get('/api/books/duplicates', (_req: Request, res: Response) => {
  res.json(findDuplicateGroups());
});

router.post('/api/books/duplicates/merge', (req: Request, res: Response) => {
  const keepBookId = String(req.body?.keepBookId || '').trim();
  const removeBookIds = Array.isArray(req.body?.removeBookIds)
    ? req.body.removeBookIds.map((id: unknown) => String(id || '').trim()).filter(Boolean)
    : [];
  if (!keepBookId || removeBookIds.length === 0) {
    res.status(400).json({error: 'keepBookId and removeBookIds are required'});
    return;
  }

  try {
    const result = mergeDuplicateBooks(keepBookId, removeBookIds, {
      mergeMetadata: req.body?.mergeMetadata !== false,
      deleteFiles: req.body?.deleteFiles !== false,
    });
    res.json({result, scan: findDuplicateGroups()});
  } catch (err) {
    res.status(400).json({error: err instanceof Error ? err.message : 'Failed to merge duplicates'});
  }
});

router.post('/api/books/duplicates/auto-resolve', (req: Request, res: Response) => {
  const allowedReasons = new Set<DuplicateReason>(
    Array.isArray(req.body?.reasons) && req.body.reasons.length > 0
      ? (req.body.reasons.filter((r: unknown) =>
          ['exact_file', 'same_hash', 'same_title_author', 'same_title'].includes(String(r))
        ) as DuplicateReason[])
      : ['exact_file', 'same_hash']
  );

  const initialScan = findDuplicateGroups();
  let resolvedGroups = 0;
  let removedCount = 0;
  let reclaimedBytes = 0;

  for (const group of initialScan.groups) {
    if (!allowedReasons.has(group.reason)) continue;
    const removeIds = group.books
      .filter((b) => b.id !== group.recommendedKeepId)
      .map((b) => b.id);
    if (removeIds.length === 0) continue;

    const merged = mergeDuplicateBooks(group.recommendedKeepId, removeIds, {
      mergeMetadata: true,
      deleteFiles: true,
    });
    resolvedGroups++;
    removedCount += merged.removedCount;
    reclaimedBytes += merged.reclaimedBytes;
  }

  res.json({
    resolvedGroups,
    removedCount,
    reclaimedBytes,
    scan: findDuplicateGroups(),
  });
});

router.get('/api/books/:id', (req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({error: 'Book not found'});
    return;
  }
  const userId = req.query.userId ? String(req.query.userId) : null;
  const [book] = hydrateBooksWithDetails([row], userId);

  const sessions = db
    .prepare(
      `SELECT rs.*, ku.username
       FROM reading_sessions rs
       LEFT JOIN kosync_users ku ON rs.user_id = ku.id
       WHERE rs.book_id = ?
          OR (rs.document_md5 IS NOT NULL AND (
            lower(rs.document_md5) IN (lower(?), lower(?))
            OR lower(rs.document_md5) IN (SELECT lower(document_md5) FROM book_document_aliases WHERE book_id = ?)
            OR lower(rs.document_md5) IN (SELECT lower(document_md5) FROM sync_documents WHERE book_id = ?)
          ))
       ORDER BY rs.started_at DESC
       LIMIT 100`
    )
    .all(book.id, book.partialMd5 || '', book.fullMd5 || '', book.id, book.id) as Array<Record<string, unknown>>;

  const deviceProgress = db
    .prepare(
      `SELECT sp.*, ku.username
       FROM sync_progress sp
       JOIN kosync_users ku ON sp.user_id = ku.id
       WHERE sp.book_id = ?
          OR lower(sp.document_md5) IN (lower(?), lower(?))
          OR lower(sp.document_md5) IN (SELECT lower(document_md5) FROM book_document_aliases WHERE book_id = ?)
          OR lower(sp.document_md5) IN (SELECT lower(document_md5) FROM sync_documents WHERE book_id = ?)
       ORDER BY sp.updated_at DESC`
    )
    .all(book.id, book.partialMd5 || '', book.fullMd5 || '', book.id, book.id) as Array<Record<string, unknown>>;

  res.json({book, sessions, deviceProgress});
});

router.post('/api/books/upload', upload.array('files', 20), (req: Request, res: Response) => {
  const files = (req.files as Express.Multer.File[]) || [];
  if (files.length === 0) {
    res.status(400).json({error: 'No ebook files uploaded'});
    return;
  }

  const createdBooks: Array<Record<string, unknown>> = [];
  const errors: string[] = [];
  const now = Math.floor(Date.now() / 1000);

  for (const file of files) {
    try {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!SUPPORTED_EBOOK_EXTENSIONS.has(ext)) {
        errors.push(`Unsupported format for ${file.originalname}`);
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
        continue;
      }

      const bookId = `bk_${crypto.randomBytes(6).toString('hex')}`;
      const safeName = cleanDisplayFileName(file.originalname);
      const meta = parseEbookMetadata(file.path, safeName, bookId);
      const destPath = buildLibraryBookPath(meta.authors, safeName, bookId);

      moveFileSafely(file.path, destPath);

      db.prepare(
        `INSERT INTO books (
          id, title, authors, series, series_index, publisher, language, description,
          tags, format, file_path, file_name, file_size, cover_path, partial_md5, full_md5,
          page_count, source_type, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upload', ?, ?)`
      ).run(
        bookId,
        meta.title,
        meta.authors,
        meta.series,
        meta.seriesIndex,
        meta.publisher,
        meta.language,
        meta.description,
        JSON.stringify(meta.tags),
        meta.format,
        destPath,
        safeName,
        meta.fileSize,
        meta.coverPath,
        meta.partialMd5,
        meta.fullMd5,
        meta.pageCount,
        now,
        now
      );

      syncBookFts(bookId);

      // Link matching orphaned Kosync progress & sessions (partial_md5, full_md5, filename_md5)
      linkBookOrphanedTelemetry(bookId, meta.partialMd5, meta.fullMd5, safeName);

      const row = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId) as Record<string, unknown>;
      createdBooks.push(...hydrateBooksWithDetails([row]));
    } catch (err) {
      errors.push(
        `Failed to process ${file.originalname}: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
      if (fs.existsSync(file.path)) {
        try {
          fs.unlinkSync(file.path);
        } catch {
          // Ignore cleanup
        }
      }
    }
  }

  res.status(createdBooks.length > 0 ? 201 : 400).json({books: createdBooks, errors});
});

router.patch('/api/books/:id', (req: Request, res: Response) => {
  const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({error: 'Book not found'});
    return;
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : String(existing.title);
  const authors =
    req.body?.authors !== undefined ? String(req.body.authors).trim() : String(existing.authors);
  const series =
    req.body?.series !== undefined
      ? req.body.series
        ? String(req.body.series).trim()
        : null
      : (existing.series as string | null);
  let seriesIndex =
    existing.series_index !== null && existing.series_index !== undefined
      ? Number(existing.series_index)
      : null;
  if (req.body?.seriesIndex !== undefined) {
    if (req.body.seriesIndex === null || String(req.body.seriesIndex).trim() === '') {
      seriesIndex = null;
    } else {
      const parsedIdx = Number(req.body.seriesIndex);
      if (!Number.isFinite(parsedIdx) || parsedIdx < 0) {
        res.status(400).json({error: 'Series number must be a valid non-negative number'});
        return;
      }
      seriesIndex = parsedIdx;
    }
  }
  const publisher =
    req.body?.publisher !== undefined
      ? req.body.publisher
        ? String(req.body.publisher).trim()
        : null
      : (existing.publisher as string | null);
  const description =
    req.body?.description !== undefined
      ? req.body.description
        ? stripHtmlToText(String(req.body.description)) || null
        : null
      : (existing.description as string | null);
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
    : JSON.parse(String(existing.tags || '[]'));

  const now = Math.floor(Date.now() / 1000);
  const isCompleted =
    req.body?.isCompleted !== undefined
      ? req.body.isCompleted
        ? 1
        : 0
      : Number(existing.is_completed || 0);
  let completedAt = existing.completed_at !== null && existing.completed_at !== undefined
    ? Number(existing.completed_at)
    : null;
  if (req.body?.isCompleted !== undefined) {
    if (isCompleted === 0) {
      completedAt = null;
    } else if (req.body?.completedAt !== undefined && req.body.completedAt !== null) {
      const parsed = Math.round(Number(req.body.completedAt));
      completedAt = Number.isFinite(parsed) && parsed > 0 ? parsed : now;
    } else if (!completedAt) {
      completedAt = now;
    }
  } else if (req.body?.completedAt !== undefined) {
    if (req.body.completedAt === null) {
      completedAt = null;
    } else {
      const parsed = Math.round(Number(req.body.completedAt));
      if (Number.isFinite(parsed) && parsed > 0) {
        completedAt = parsed;
      }
    }
  }

  db.prepare(
    `UPDATE books SET title = ?, authors = ?, series = ?, series_index = ?, publisher = ?, description = ?, tags = ?, is_completed = ?, completed_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    title || String(existing.title),
    authors || 'Unknown Author',
    series,
    seriesIndex,
    publisher,
    description,
    JSON.stringify(tags),
    isCompleted,
    completedAt,
    now,
    req.params.id
  );

  syncBookFts(String(req.params.id));
  relocateBookFileInLibrary(String(req.params.id));
  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id) as Record<
    string,
    unknown
  >;
  res.json({book: hydrateBooksWithDetails([updated])[0]});
});

router.post('/api/books/bulk-complete', (req: Request, res: Response) => {
  const rawIds = Array.isArray(req.body?.bookIds) ? req.body.bookIds : [];
  const bookIds = Array.from(
    new Set(rawIds.map((id: unknown) => String(id || '').trim()).filter(Boolean))
  );
  if (bookIds.length === 0) {
    res.status(400).json({error: 'bookIds array is required'});
    return;
  }

  const isCompleted = req.body?.isCompleted !== false;
  const now = Math.floor(Date.now() / 1000);
  const requestedTs =
    req.body?.completedAt !== undefined && req.body.completedAt !== null
      ? Math.round(Number(req.body.completedAt))
      : now;
  const completedAt = isCompleted
    ? Number.isFinite(requestedTs) && requestedTs > 0
      ? requestedTs
      : now
    : null;

  let updated = 0;
  const stmt = db.prepare(
    'UPDATE books SET is_completed = ?, completed_at = ?, updated_at = ? WHERE id = ?'
  );
  const tx = db.transaction(() => {
    for (const id of bookIds) {
      const info = stmt.run(isCompleted ? 1 : 0, completedAt, now, id);
      updated += info.changes;
    }
  });
  tx();

  res.json({updated, isCompleted, completedAt});
});

router.post('/api/books/bulk-delete', (req: Request, res: Response) => {
  const rawBookIds: unknown[] = Array.isArray(req.body?.bookIds) ? req.body.bookIds : [];
  const bookIds: string[] = Array.from(
    new Set(rawBookIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (bookIds.length === 0) {
    res.status(400).json({error: 'bookIds array is required'});
    return;
  }

  const deleteFiles = req.body?.deleteFiles !== false;
  let deletedCount = 0;
  let deletedFilesCount = 0;

  for (const bookId of bookIds) {
    const result = deleteBookRecordAndAssets(bookId, {
      deleteLibraryFile: deleteFiles,
      deleteWatchedFile: deleteFiles,
    });
    if (result.deleted) {
      deletedCount++;
      if (result.fileDeleted) deletedFilesCount++;
    }
  }

  res.json({deleted: deletedCount, deletedFiles: deletedFilesCount});
});

router.post('/api/books/metadata/fetch-missing', async (req: Request, res: Response) => {
  const rawIds = Array.isArray(req.body?.bookIds) ? req.body.bookIds : null;
  const mode = req.body?.mode === 'overwrite' ? 'overwrite' : 'missing';
  const includeCovers = req.body?.includeCovers !== false;

  let targetRows: Array<Record<string, unknown>> = [];
  if (rawIds && rawIds.length > 0) {
    const cleanIds = Array.from(
      new Set(rawIds.map((id: unknown) => String(id || '').trim()).filter(Boolean))
    );
    if (cleanIds.length > 0) {
      const placeholders = cleanIds.map(() => '?').join(',');
      targetRows = db
        .prepare(`SELECT * FROM books WHERE id IN (${placeholders})`)
        .all(...cleanIds) as Array<Record<string, unknown>>;
    }
  } else {
    const allRows = db
      .prepare('SELECT * FROM books ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    targetRows = allRows.filter((row) => isBookMissingMetadataRow(row));
  }

  const batch = targetRows.slice(0, 50);
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const updatedBookIds: string[] = [];

  for (let i = 0; i < batch.length; i++) {
    const row = batch[i];
    const bookId = String(row.id);
    try {
      const candidates = await searchBookMetadataCandidates({
        title: String(row.title || ''),
        authors: String(row.authors || ''),
      });
      const best = candidates[0];
      if (!best || best.score < 25) {
        skipped++;
      } else {
        await applyMetadataCandidateToBook(bookId, best, {
          mode,
          includeCover: includeCovers,
        });
        updated++;
        updatedBookIds.push(bookId);
      }
    } catch {
      failed++;
    }

    if (i < batch.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  res.json({
    scanned: batch.length,
    remaining: Math.max(0, targetRows.length - batch.length),
    updated,
    skipped,
    failed,
    updatedBookIds,
  });
});

router.post('/api/books/:id/metadata/search', async (req: Request, res: Response) => {
  const book = db
    .prepare('SELECT id, title, authors FROM books WHERE id = ?')
    .get(req.params.id) as {id: string; title: string; authors: string} | undefined;
  if (!book) {
    res.status(404).json({error: 'Book not found'});
    return;
  }

  const customQuery =
    typeof req.body?.query === 'string' && req.body.query.trim()
      ? req.body.query.trim()
      : undefined;

  const candidates = await searchBookMetadataCandidates({
    title: String(book.title || ''),
    authors: String(book.authors || ''),
    customQuery,
  });
  res.json({candidates});
});

router.post('/api/books/:id/metadata/apply', async (req: Request, res: Response) => {
  const bookId = String(req.params.id);
  const existing = db.prepare('SELECT id FROM books WHERE id = ?').get(bookId) as
    | {id: string}
    | undefined;
  if (!existing) {
    res.status(404).json({error: 'Book not found'});
    return;
  }

  const rawCand = req.body?.candidate;
  if (!rawCand || typeof rawCand !== 'object' || !String(rawCand.title || '').trim()) {
    res.status(400).json({error: 'Valid metadata candidate is required'});
    return;
  }

  const parsedCandSeriesIndex =
    rawCand.seriesIndex !== null && rawCand.seriesIndex !== undefined && rawCand.seriesIndex !== ''
      ? Number(rawCand.seriesIndex)
      : null;

  const candidate: MetadataCandidate = {
    id: String(rawCand.id || 'manual'),
    source: rawCand.source === 'open_library' ? 'open_library' : 'google_books',
    title: String(rawCand.title).trim(),
    authors: String(rawCand.authors || 'Unknown Author').trim(),
    series: rawCand.series ? String(rawCand.series).trim() : null,
    seriesIndex:
      parsedCandSeriesIndex !== null && Number.isFinite(parsedCandSeriesIndex) && parsedCandSeriesIndex >= 0
        ? parsedCandSeriesIndex
        : null,
    publisher: rawCand.publisher ? String(rawCand.publisher).trim() : null,
    publishedYear: rawCand.publishedYear ? String(rawCand.publishedYear).trim() : null,
    language: rawCand.language ? String(rawCand.language).trim() : null,
    description: rawCand.description ? stripHtmlToText(String(rawCand.description)) || null : null,
    tags: Array.isArray(rawCand.tags)
      ? rawCand.tags.map((t: unknown) => String(t || '').trim()).filter(Boolean)
      : [],
    pageCount:
      rawCand.pageCount !== null && rawCand.pageCount !== undefined && Number(rawCand.pageCount) > 0
        ? Math.round(Number(rawCand.pageCount))
        : null,
    coverUrl: rawCand.coverUrl ? String(rawCand.coverUrl).trim() : null,
    workKey: rawCand.workKey ? String(rawCand.workKey).trim() : null,
    score: Number(rawCand.score || 0),
  };

  const mode = req.body?.mode === 'overwrite' ? 'overwrite' : 'missing';
  const includeCover = req.body?.includeCover !== false;

  const result = await applyMetadataCandidateToBook(bookId, candidate, {mode, includeCover});
  const updatedRow = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId) as Record<
    string,
    unknown
  >;

  res.json({
    book: hydrateBooksWithDetails([updatedRow])[0],
    coverDownloaded: result.coverDownloaded,
  });
});

router.post('/api/books/:id/sessions', (req: Request, res: Response) => {
  const book = db
    .prepare('SELECT id, title, partial_md5 FROM books WHERE id = ?')
    .get(req.params.id) as {id: string; title: string; partial_md5: string | null} | undefined;
  if (!book) {
    res.status(404).json({error: 'Book not found'});
    return;
  }

  const now = Math.floor(Date.now() / 1000);
  const durationSeconds =
    req.body?.durationSeconds !== undefined
      ? Math.max(0, Math.round(Number(req.body.durationSeconds) || 0))
      : Math.max(0, Math.round((Number(req.body?.durationMinutes) || 0) * 60));

  const parsedStarted =
    req.body?.startedAt !== undefined && req.body.startedAt !== null
      ? Math.round(Number(req.body.startedAt))
      : null;
  const parsedEnded =
    req.body?.endedAt !== undefined && req.body.endedAt !== null
      ? Math.round(Number(req.body.endedAt))
      : null;

  let endedAt = parsedEnded && Number.isFinite(parsedEnded) && parsedEnded > 0 ? parsedEnded : now;
  let startedAt =
    parsedStarted && Number.isFinite(parsedStarted) && parsedStarted > 0
      ? parsedStarted
      : Math.max(0, endedAt - durationSeconds);
  if (!parsedEnded && parsedStarted && Number.isFinite(parsedStarted) && parsedStarted > 0) {
    endedAt = startedAt + durationSeconds;
  }
  if (endedAt < startedAt) {
    endedAt = startedAt + durationSeconds;
  }

  const pagesRead = Math.max(0, Math.round(Number(req.body?.pagesRead) || 0));
  const deviceName = String(req.body?.deviceName || 'Manual Log').trim().slice(0, 100) || 'Manual Log';
  const userId = req.body?.userId ? String(req.body.userId).trim() : null;
  if (userId) {
    const userExists = db.prepare('SELECT id FROM kosync_users WHERE id = ?').get(userId);
    if (!userExists) {
      res.status(400).json({error: 'Selected reader profile does not exist'});
      return;
    }
  }

  let progressEnd: number | null = null;
  if (req.body?.progressEnd !== undefined && req.body.progressEnd !== null && req.body.progressEnd !== '') {
    const rawPct = Number(req.body.progressEnd);
    if (Number.isFinite(rawPct)) {
      progressEnd = rawPct > 1 ? Math.max(0, Math.min(1, rawPct / 100)) : Math.max(0, Math.min(1, rawPct));
    }
  }

  const sessionId = `ses_${crypto.randomBytes(6).toString('hex')}`;
  const dedupeKey = `manual:${book.id}:${startedAt}:${crypto.randomBytes(4).toString('hex')}`;

  db.prepare(
    `INSERT INTO reading_sessions (
      id, book_id, document_md5, user_id, device_name, device_type,
      started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
      source, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, NULL, ?, 'manual', ?)`
  ).run(
    sessionId,
    book.id,
    book.partial_md5,
    userId,
    deviceName,
    startedAt,
    endedAt,
    durationSeconds,
    pagesRead,
    progressEnd,
    dedupeKey
  );

  if (req.body?.markComplete) {
    db.prepare(
      'UPDATE books SET is_completed = 1, completed_at = ?, updated_at = ? WHERE id = ?'
    ).run(endedAt, now, book.id);
  }

  if (userId) {
    syncActiveCharacterForUser(userId);
  }

  const session = db.prepare('SELECT * FROM reading_sessions WHERE id = ?').get(sessionId);
  const updatedBookRow = db.prepare('SELECT * FROM books WHERE id = ?').get(book.id) as Record<
    string,
    unknown
  >;
  res.status(201).json({session, book: hydrateBooksWithDetails([updatedBookRow])[0]});
});

router.delete('/api/sessions/:id', (req: Request, res: Response) => {
  const info = db.prepare('DELETE FROM reading_sessions WHERE id = ?').run(req.params.id);
  if (info.changes === 0) {
    res.status(404).json({error: 'Session not found'});
    return;
  }
  res.json({deleted: true});
});

router.delete('/api/books/:id', (req: Request, res: Response) => {
  const deleteWatchedFile = req.query.deleteWatchedFile === '1' || req.query.deleteWatchedFile === 'true';
  const result = deleteBookRecordAndAssets(String(req.params.id), {
    deleteLibraryFile: true,
    deleteWatchedFile,
  });
  if (!result.deleted) {
    res.status(404).json({error: 'Book not found'});
    return;
  }

  res.json({deleted: true});
});

router.get('/api/books/:id/cover', (req: Request, res: Response) => {
  const book = db.prepare('SELECT cover_path FROM books WHERE id = ?').get(req.params.id) as
    | {cover_path: string | null}
    | undefined;
  if (!book?.cover_path || !isPathInside(COVERS_DIR, book.cover_path) || !fs.existsSync(book.cover_path)) {
    res.status(404).send('Cover not found');
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(path.resolve(book.cover_path));
});

router.post('/api/books/:id/cover', (req: Request, res: Response) => {
  coverUpload.single('cover')(req, res, (uploadErr: unknown) => {
    const uploadedFile = req.file;
    const cleanupUploadedTemp = () => {
      if (uploadedFile?.path && fs.existsSync(uploadedFile.path)) {
        try {
          fs.unlinkSync(uploadedFile.path);
        } catch {
          // Ignore temp cleanup failure
        }
      }
    };

    if (uploadErr) {
      cleanupUploadedTemp();
      const message =
        uploadErr instanceof Error ? uploadErr.message : 'Failed to upload cover image';
      res.status(400).json({error: message});
      return;
    }

    const bookId = String(req.params.id || '').trim();
    const existing = db
      .prepare('SELECT id, cover_path FROM books WHERE id = ?')
      .get(bookId) as {id: string; cover_path: string | null} | undefined;
    if (!existing) {
      cleanupUploadedTemp();
      res.status(404).json({error: 'Book not found'});
      return;
    }

    if (!uploadedFile) {
      res.status(400).json({error: 'No cover image uploaded'});
      return;
    }

    const ext = detectImageExtensionFromFile(uploadedFile.path);
    if (!ext) {
      cleanupUploadedTemp();
      res.status(400).json({
        error: 'Unsupported image file. Please upload a valid JPG, PNG, WebP, GIF, or AVIF image.',
      });
      return;
    }

    const destPath = resolveSafeChildPath(COVERS_DIR, `${existing.id}_cover${ext}`);
    if (!destPath || !isPathInside(COVERS_DIR, destPath)) {
      cleanupUploadedTemp();
      res.status(400).json({error: 'Invalid cover destination path'});
      return;
    }

    try {
      moveFileSafely(uploadedFile.path, destPath);
    } catch {
      cleanupUploadedTemp();
      res.status(500).json({error: 'Failed to save cover image'});
      return;
    }

    if (
      existing.cover_path &&
      path.resolve(existing.cover_path) !== path.resolve(destPath) &&
      isPathInside(COVERS_DIR, existing.cover_path) &&
      fs.existsSync(existing.cover_path)
    ) {
      const stillUsed = db
        .prepare('SELECT 1 FROM books WHERE cover_path = ? AND id != ? LIMIT 1')
        .get(existing.cover_path, existing.id);
      if (!stillUsed) {
        try {
          fs.unlinkSync(existing.cover_path);
        } catch {
          // Ignore old cover cleanup failure
        }
      }
    }

    const now = Math.floor(Date.now() / 1000);
    db.prepare('UPDATE books SET cover_path = ?, updated_at = ? WHERE id = ?').run(
      destPath,
      now,
      existing.id
    );

    const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(existing.id) as Record<
      string,
      unknown
    >;
    res.json({book: hydrateBooksWithDetails([updated])[0]});
  });
});

router.delete('/api/books/:id/cover', (req: Request, res: Response) => {
  const bookId = String(req.params.id || '').trim();
  const existing = db
    .prepare('SELECT id, cover_path FROM books WHERE id = ?')
    .get(bookId) as {id: string; cover_path: string | null} | undefined;
  if (!existing) {
    res.status(404).json({error: 'Book not found'});
    return;
  }

  const now = Math.floor(Date.now() / 1000);
  db.prepare('UPDATE books SET cover_path = NULL, updated_at = ? WHERE id = ?').run(now, existing.id);

  if (
    existing.cover_path &&
    isPathInside(COVERS_DIR, existing.cover_path) &&
    fs.existsSync(existing.cover_path)
  ) {
    const stillUsed = db
      .prepare('SELECT 1 FROM books WHERE cover_path = ? LIMIT 1')
      .get(existing.cover_path);
    if (!stillUsed) {
      try {
        fs.unlinkSync(existing.cover_path);
      } catch {
        // Ignore cover cleanup failure
      }
    }
  }

  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(existing.id) as Record<
    string,
    unknown
  >;
  res.json({book: hydrateBooksWithDetails([updated])[0]});
});

router.get('/api/books/:id/download', (req: Request, res: Response) => {
  const book = db
    .prepare('SELECT file_path, file_name, format FROM books WHERE id = ?')
    .get(req.params.id) as {file_path: string; file_name: string; format: string} | undefined;
  const watchDir = getWatchStatus().watchDir;

  if (
    !book ||
    (!isPathInside(LIBRARY_DIR, book.file_path) && !isPathInside(watchDir, book.file_path)) ||
    !fs.existsSync(book.file_path)
  ) {
    res.status(404).json({error: 'Ebook file not found on disk'});
    return;
  }

  res.download(path.resolve(book.file_path), book.file_name);
});

export const booksRouter = router;
