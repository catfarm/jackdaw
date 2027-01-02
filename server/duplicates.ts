import fs from 'fs';
import path from 'path';
import {db, getSetting, removeBookFts, registerBookDocumentAlias, syncBookFts} from './db.ts';
import {pruneEmptyParentDirs, relocateBookFileInLibrary} from './libraryStorage.ts';
import {COVERS_DIR, DEFAULT_WATCH_DIR, LIBRARY_DIR, isPathInside} from './paths.ts';
import {COMPLETION_THRESHOLD} from '../shared/constants.ts';

export type DuplicateReason =
  | 'exact_file'
  | 'same_hash'
  | 'same_title_author'
  | 'same_title';

export interface DuplicateBookItem {
  id: string;
  title: string;
  authors: string;
  format: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  sourceType: string;
  hasCover: boolean;
  coverUrl: string | null;
  partialMd5: string | null;
  fullMd5: string | null;
  pageCount: number;
  isCompleted: boolean;
  sessionCount: number;
  totalSeconds: number;
  progressPct: number;
  createdAt: number;
  updatedAt: number;
  isRecommendedKeep: boolean;
}

export interface DuplicateGroup {
  groupId: string;
  reason: DuplicateReason;
  recommendedKeepId: string;
  reclaimableBytes: number;
  books: DuplicateBookItem[];
}

export interface DuplicatesScanResult {
  groups: DuplicateGroup[];
  totalGroups: number;
  totalExtraCopies: number;
  totalReclaimableBytes: number;
}

const REASON_PRIORITY: Record<DuplicateReason, number> = {
  exact_file: 4,
  same_hash: 3,
  same_title_author: 2,
  same_title: 1,
};

const FORMAT_PRIORITY: Record<string, number> = {
  epub: 12,
  azw3: 8,
  mobi: 6,
  fb2: 5,
  pdf: 4,
  cbz: 3,
  txt: 1,
};

export function normalizeDuplicateTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[\[\(][^\]\)]*(z-lib|libgen|epub|pdf|retail|converted|calibre)[^\]\)]*[\]\)]/gi, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDuplicateAuthors(raw: string): string {
  const cleaned = raw.toLowerCase().trim();
  if (!cleaned || cleaned === 'unknown author' || cleaned === 'unknown') {
    return '';
  }
  const tokens = cleaned
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort();
  return tokens.join(' ');
}

function scoreBookForKeep(item: {
  sessionCount: number;
  progressPct: number;
  isCompleted: boolean;
  hasCover: boolean;
  hasDescription: boolean;
  authors: string;
  publisher: string | null;
  tagsCount: number;
  format: string;
  fileSize: number;
  createdAt: number;
}): number {
  let score = 0;
  score += item.sessionCount * 50;
  if (item.progressPct > 0) score += 40;
  if (item.isCompleted) score += 35;

  if (item.hasCover) score += 25;
  if (item.hasDescription) score += 15;
  if (item.authors && item.authors.toLowerCase() !== 'unknown author') score += 15;
  if (item.publisher) score += 5;
  if (item.tagsCount > 0) score += 5;

  score += FORMAT_PRIORITY[item.format.toLowerCase()] || 0;
  score += Math.min(5, Math.floor(item.fileSize / (1024 * 1024)));
  return score;
}

export function findDuplicateGroups(): DuplicatesScanResult {
  const rows = db
    .prepare('SELECT * FROM books ORDER BY created_at ASC, id ASC')
    .all() as Array<Record<string, unknown>>;

  if (rows.length < 2) {
    return {
      groups: [],
      totalGroups: 0,
      totalExtraCopies: 0,
      totalReclaimableBytes: 0,
    };
  }

  // Activity aggregates per book
  const sessionStatsMap = new Map<string, {sessionCount: number; totalSeconds: number}>();
  const sessionRows = db
    .prepare(
      `SELECT book_id, COUNT(*) as cnt, COALESCE(SUM(duration_seconds), 0) as secs
       FROM reading_sessions
       WHERE book_id IS NOT NULL
       GROUP BY book_id`
    )
    .all() as Array<{book_id: string; cnt: number; secs: number}>;
  for (const r of sessionRows) {
    sessionStatsMap.set(r.book_id, {sessionCount: r.cnt, totalSeconds: r.secs});
  }

  const progressMap = new Map<string, number>();
  const progRows = db
    .prepare(
      `SELECT book_id, MAX(percentage) as max_pct
       FROM sync_progress
       WHERE book_id IS NOT NULL
       GROUP BY book_id`
    )
    .all() as Array<{book_id: string; max_pct: number}>;
  for (const r of progRows) {
    progressMap.set(r.book_id, Number(r.max_pct || 0));
  }

  const n = rows.length;
  const parent = Array.from({length: n}, (_, i) => i);
  const compReason: Array<DuplicateReason | null> = Array.from({length: n}, () => null);

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };

  const union = (a: number, b: number, reason: DuplicateReason) => {
    const ra = find(a);
    const rb = find(b);
    const existingA = compReason[ra];
    const existingB = compReason[rb];
    let bestReason = reason;
    if (existingA && REASON_PRIORITY[existingA] > REASON_PRIORITY[bestReason]) {
      bestReason = existingA;
    }
    if (existingB && REASON_PRIORITY[existingB] > REASON_PRIORITY[bestReason]) {
      bestReason = existingB;
    }
    if (ra !== rb) {
      parent[rb] = ra;
    }
    compReason[ra] = bestReason;
  };

  // Bucket passes
  const fullMd5Buckets = new Map<string, number[]>();
  const partialMd5Buckets = new Map<string, number[]>();
  const titleAuthorBuckets = new Map<string, number[]>();
  const titleOnlyBuckets = new Map<string, number[]>();

  const normTitles = rows.map((r) => normalizeDuplicateTitle(String(r.title || '')));
  const normAuthors = rows.map((r) => normalizeDuplicateAuthors(String(r.authors || '')));

  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const fullMd5 = r.full_md5 ? String(r.full_md5).trim().toLowerCase() : '';
    if (fullMd5) {
      const list = fullMd5Buckets.get(fullMd5) || [];
      list.push(i);
      fullMd5Buckets.set(fullMd5, list);
    }

    const partialMd5 = r.partial_md5 ? String(r.partial_md5).trim().toLowerCase() : '';
    if (partialMd5) {
      const list = partialMd5Buckets.get(partialMd5) || [];
      list.push(i);
      partialMd5Buckets.set(partialMd5, list);
    }

    const nt = normTitles[i];
    const na = normAuthors[i];
    if (nt.length >= 2 && na.length >= 2) {
      const key = `${nt}:::${na}`;
      const list = titleAuthorBuckets.get(key) || [];
      list.push(i);
      titleAuthorBuckets.set(key, list);
    }

    if (nt.length >= 3) {
      const list = titleOnlyBuckets.get(nt) || [];
      list.push(i);
      titleOnlyBuckets.set(nt, list);
    }
  }

  for (const list of fullMd5Buckets.values()) {
    for (let i = 1; i < list.length; i++) union(list[0], list[i], 'exact_file');
  }

  for (const list of partialMd5Buckets.values()) {
    for (let i = 1; i < list.length; i++) union(list[0], list[i], 'same_hash');
  }

  for (const list of titleAuthorBuckets.values()) {
    for (let i = 1; i < list.length; i++) union(list[0], list[i], 'same_title_author');
  }

  // Only match by title alone when an Unknown Author copy matches a single unambiguous author (or another Unknown Author)
  for (const list of titleOnlyBuckets.values()) {
    if (list.length < 2) continue;
    const unknownIndices = list.filter((idx) => !normAuthors[idx]);
    if (unknownIndices.length === 0) continue;

    const distinctNamedAuthors = new Set(
      list.map((idx) => normAuthors[idx]).filter(Boolean)
    );
    if (distinctNamedAuthors.size <= 1) {
      for (let i = 1; i < list.length; i++) {
        union(list[0], list[i], 'same_title');
      }
    } else {
      for (let i = 1; i < unknownIndices.length; i++) {
        union(unknownIndices[0], unknownIndices[i], 'same_title');
      }
    }
  }

  const components = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = components.get(root) || [];
    list.push(i);
    components.set(root, list);
  }

  const groups: DuplicateGroup[] = [];
  let totalExtraCopies = 0;
  let totalReclaimableBytes = 0;

  for (const [root, indices] of components.entries()) {
    if (indices.length < 2) continue;
    const reason = compReason[root] || 'same_title_author';

    const scoredItems = indices.map((idx) => {
      const r = rows[idx];
      const id = String(r.id);
      const sess = sessionStatsMap.get(id) || {sessionCount: 0, totalSeconds: 0};
      const progPct = progressMap.get(id) || 0;
      const isCompleted = Number(r.is_completed || 0) === 1 || progPct >= COMPLETION_THRESHOLD;
      let tagsCount = 0;
      try {
        const parsed = JSON.parse(String(r.tags || '[]'));
        if (Array.isArray(parsed)) tagsCount = parsed.length;
      } catch {
        tagsCount = 0;
      }
      const hasCover = Boolean(r.cover_path);
      const hasDescription = Boolean(r.description && String(r.description).trim());
      const authors = String(r.authors || 'Unknown Author');
      const publisher = r.publisher ? String(r.publisher) : null;
      const format = String(r.format || 'epub');
      const fileSize = Number(r.file_size || 0);
      const createdAt = Number(r.created_at || 0);

      const keepScore = scoreBookForKeep({
        sessionCount: sess.sessionCount,
        progressPct: progPct,
        isCompleted,
        hasCover,
        hasDescription,
        authors,
        publisher,
        tagsCount,
        format,
        fileSize,
        createdAt,
      });

      return {
        keepScore,
        item: {
          id,
          title: String(r.title || ''),
          authors,
          format,
          fileName: String(r.file_name || ''),
          filePath: String(r.file_path || ''),
          fileSize,
          sourceType: String(r.source_type || 'upload'),
          hasCover,
          coverUrl: hasCover
            ? `/api/books/${encodeURIComponent(id)}/cover?v=${Number(r.updated_at || 0)}`
            : null,
          partialMd5: r.partial_md5 ? String(r.partial_md5) : null,
          fullMd5: r.full_md5 ? String(r.full_md5) : null,
          pageCount: Number(r.page_count || 0),
          isCompleted,
          sessionCount: sess.sessionCount,
          totalSeconds: sess.totalSeconds,
          progressPct: Math.round(progPct * 100),
          createdAt,
          updatedAt: Number(r.updated_at || 0),
          isRecommendedKeep: false as boolean,
        },
      };
    });

    scoredItems.sort((a, b) => {
      if (b.keepScore !== a.keepScore) return b.keepScore - a.keepScore;
      return a.item.createdAt - b.item.createdAt;
    });

    const recommendedKeepId = scoredItems[0].item.id;
    scoredItems[0].item.isRecommendedKeep = true;

    const books = scoredItems.map((s) => s.item);
    const reclaimableBytes = books
      .filter((b) => b.id !== recommendedKeepId)
      .reduce((sum, b) => sum + b.fileSize, 0);

    totalExtraCopies += books.length - 1;
    totalReclaimableBytes += reclaimableBytes;

    groups.push({
      groupId: `dup_${recommendedKeepId}`,
      reason,
      recommendedKeepId,
      reclaimableBytes,
      books,
    });
  }

  groups.sort((a, b) => {
    const rpDiff = REASON_PRIORITY[b.reason] - REASON_PRIORITY[a.reason];
    if (rpDiff !== 0) return rpDiff;
    return b.reclaimableBytes - a.reclaimableBytes;
  });

  return {
    groups,
    totalGroups: groups.length,
    totalExtraCopies,
    totalReclaimableBytes,
  };
}

export interface MergeDuplicatesResult {
  keptBookId: string;
  removedCount: number;
  reclaimedBytes: number;
  transferredSessions: number;
}

export function mergeDuplicateBooks(
  keepBookId: string,
  removeBookIds: string[],
  options: {mergeMetadata?: boolean; deleteFiles?: boolean} = {}
): MergeDuplicatesResult {
  const cleanRemoveIds = Array.from(
    new Set(removeBookIds.map((id) => String(id || '').trim()).filter((id) => id && id !== keepBookId))
  );
  if (cleanRemoveIds.length === 0) {
    throw new Error('At least one duplicate book ID is required');
  }

  const keepRow = db.prepare('SELECT * FROM books WHERE id = ?').get(keepBookId) as
    | Record<string, unknown>
    | undefined;
  if (!keepRow) {
    throw new Error('Primary book to keep was not found');
  }

  const placeholders = cleanRemoveIds.map(() => '?').join(',');
  const removeRows = db
    .prepare(`SELECT * FROM books WHERE id IN (${placeholders})`)
    .all(...cleanRemoveIds) as Array<Record<string, unknown>>;
  if (removeRows.length === 0) {
    throw new Error('No matching duplicate books found');
  }

  const mergeMetadata = options.mergeMetadata !== false;
  const deleteFiles = options.deleteFiles !== false;
  const watchDir = path.resolve(getSetting('watch_dir') || DEFAULT_WATCH_DIR);

  let transferredSessions = 0;
  let reclaimedBytes = 0;

  let nextAuthors = String(keepRow.authors || '').trim();
  let nextSeries = keepRow.series ? String(keepRow.series) : null;
  let nextSeriesIndex =
    keepRow.series_index !== null && keepRow.series_index !== undefined
      ? Number(keepRow.series_index)
      : null;
  let nextPublisher = keepRow.publisher ? String(keepRow.publisher) : null;
  let nextDesc = keepRow.description ? String(keepRow.description) : null;
  let nextTags: string[] = (() => {
    try {
      const parsed = JSON.parse(String(keepRow.tags || '[]'));
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  })();
  let nextPageCount = Number(keepRow.page_count || 0);
  let nextCoverPath = keepRow.cover_path ? String(keepRow.cover_path) : null;
  let nextCompleted = Number(keepRow.is_completed || 0);
  let nextCompletedAt =
    keepRow.completed_at !== null && keepRow.completed_at !== undefined
      ? Number(keepRow.completed_at)
      : null;

  const filesToDelete: Array<{filePath: string; sourceType: string}> = [];
  const coversToDelete: string[] = [];

  const tx = db.transaction(() => {
    for (const rem of removeRows) {
      const remId = String(rem.id);
      reclaimedBytes += Number(rem.file_size || 0);

      // Preserve telemetry links and document MD5 aliases
      const sesRes = db
        .prepare('UPDATE reading_sessions SET book_id = ? WHERE book_id = ?')
        .run(keepBookId, remId);
      transferredSessions += sesRes.changes;

      db.prepare('UPDATE sync_progress SET book_id = ? WHERE book_id = ?').run(keepBookId, remId);
      db.prepare('UPDATE crosspoint_book_stats SET book_id = ? WHERE book_id = ?').run(
        keepBookId,
        remId
      );
      db.prepare('UPDATE crosspoint_clippings SET book_id = ? WHERE book_id = ?').run(
        keepBookId,
        remId
      );
      db.prepare('UPDATE book_document_aliases SET book_id = ? WHERE book_id = ?').run(
        keepBookId,
        remId
      );

      if (rem.partial_md5) {
        registerBookDocumentAlias(String(rem.partial_md5), keepBookId, 'duplicate_merge');
      }
      if (rem.full_md5) {
        registerBookDocumentAlias(String(rem.full_md5), keepBookId, 'duplicate_merge');
      }

      if (mergeMetadata) {
        const remAuthors = String(rem.authors || '').trim();
        if (
          (!nextAuthors || nextAuthors.toLowerCase() === 'unknown author') &&
          remAuthors &&
          remAuthors.toLowerCase() !== 'unknown author'
        ) {
          nextAuthors = remAuthors;
        }
        if (!nextSeries && rem.series) {
          nextSeries = String(rem.series);
          if (nextSeriesIndex === null && rem.series_index !== null && rem.series_index !== undefined) {
            nextSeriesIndex = Number(rem.series_index);
          }
        }
        if (!nextPublisher && rem.publisher) nextPublisher = String(rem.publisher);
        if (!nextDesc && rem.description) nextDesc = String(rem.description);
        if (nextTags.length === 0) {
          try {
            const remTags = JSON.parse(String(rem.tags || '[]'));
            if (Array.isArray(remTags) && remTags.length > 0) {
              nextTags = remTags.map((t) => String(t).trim()).filter(Boolean);
            }
          } catch {
            // Ignore malformed tags
          }
        }
        if (nextPageCount <= 0 && Number(rem.page_count || 0) > 0) {
          nextPageCount = Number(rem.page_count);
        }
        if ((!nextCoverPath || !fs.existsSync(nextCoverPath)) && rem.cover_path) {
          const candCover = String(rem.cover_path);
          if (fs.existsSync(candCover)) {
            nextCoverPath = candCover;
          }
        }
        if (!nextCompleted && Number(rem.is_completed || 0) === 1) {
          nextCompleted = 1;
          nextCompletedAt =
            rem.completed_at !== null && rem.completed_at !== undefined
              ? Number(rem.completed_at)
              : Math.floor(Date.now() / 1000);
        }
      }

      if (rem.cover_path) {
        coversToDelete.push(String(rem.cover_path));
      }
      if (rem.file_path && String(rem.file_path) !== String(keepRow.file_path || '')) {
        filesToDelete.push({
          filePath: String(rem.file_path),
          sourceType: String(rem.source_type || 'upload'),
        });
      }

      removeBookFts(remId);
      db.prepare('DELETE FROM books WHERE id = ?').run(remId);
    }

    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `UPDATE books
       SET authors = ?, series = ?, series_index = ?, publisher = ?, description = ?,
           tags = ?, page_count = ?, cover_path = ?, is_completed = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextAuthors || 'Unknown Author',
      nextSeries,
      nextSeriesIndex,
      nextPublisher,
      nextDesc,
      JSON.stringify(nextTags),
      nextPageCount,
      nextCoverPath,
      nextCompleted,
      nextCompletedAt,
      now,
      keepBookId
    );

    syncBookFts(keepBookId);
  });

  tx();

  relocateBookFileInLibrary(keepBookId);

  // Clean up unreferenced cover & ebook files after DB transaction commits
  for (const covPath of coversToDelete) {
    if (covPath === nextCoverPath) continue;
    if (isPathInside(COVERS_DIR, covPath) && fs.existsSync(covPath)) {
      const stillUsed = db.prepare('SELECT 1 FROM books WHERE cover_path = ? LIMIT 1').get(covPath);
      if (!stillUsed) {
        try {
          fs.unlinkSync(covPath);
        } catch {
          // Ignore cleanup error
        }
      }
    }
  }

  if (deleteFiles) {
    for (const f of filesToDelete) {
      const inLibrary = isPathInside(LIBRARY_DIR, f.filePath);
      const safeWatched = f.sourceType === 'watched' && isPathInside(watchDir, f.filePath);
      if ((inLibrary || safeWatched) && fs.existsSync(f.filePath)) {
        const stillUsed = db.prepare('SELECT 1 FROM books WHERE file_path = ? LIMIT 1').get(f.filePath);
        if (!stillUsed) {
          try {
            fs.unlinkSync(f.filePath);
            if (inLibrary) {
              pruneEmptyParentDirs(path.dirname(f.filePath), LIBRARY_DIR);
            }
          } catch {
            // Ignore cleanup error
          }
        }
      }
    }
  }

  return {
    keptBookId: keepBookId,
    removedCount: removeRows.length,
    reclaimedBytes,
    transferredSessions,
  };
}
