import path from 'path';
import fs from 'fs';
import {db, getSetting, removeBookFts} from './db.ts';
import {pruneEmptyParentDirs} from './libraryStorage.ts';
import {isBookMissingMetadataRow} from './metadataLookup.ts';
import {COVERS_DIR, DEFAULT_WATCH_DIR, LIBRARY_DIR, isPathInside} from './paths.ts';
import {COMPLETION_THRESHOLD} from '../shared/constants.ts';

export function hydrateBooksWithDetails(rows: Array<Record<string, unknown>>, userId?: string | null) {
  if (rows.length === 0) return [];
  const bookIds = rows.map((r) => String(r.id));
  const placeholders = bookIds.map(() => '?').join(',');

  const sessionStats = db
    .prepare(
      `SELECT book_id,
              COUNT(*) as session_count,
              COALESCE(SUM(duration_seconds), 0) as total_seconds,
              COALESCE(SUM(pages_read), 0) as total_pages_read,
              MAX(ended_at) as last_read_at
       FROM reading_sessions
       WHERE book_id IN (${placeholders})
       GROUP BY book_id`
    )
    .all(...bookIds) as Array<{
    book_id: string;
    session_count: number;
    total_seconds: number;
    total_pages_read: number;
    last_read_at: number | null;
  }>;
  const statsByBook = new Map(sessionStats.map((s) => [s.book_id, s]));

  const progressRows = userId
    ? (db
        .prepare(
          `SELECT book_id, percentage, progress, device, updated_at
           FROM sync_progress
           WHERE user_id = ? AND book_id IN (${placeholders})`
        )
        .all(userId, ...bookIds) as Array<{
        book_id: string;
        percentage: number;
        progress: string;
        device: string | null;
        updated_at: number;
      }>)
    : (db
        .prepare(
          `SELECT sp.book_id, sp.percentage, sp.progress, sp.device, sp.updated_at
           FROM sync_progress sp
           INNER JOIN (
             SELECT book_id, MAX(updated_at) as max_ts
             FROM sync_progress
             WHERE book_id IN (${placeholders})
             GROUP BY book_id
           ) latest ON sp.book_id = latest.book_id AND sp.updated_at = latest.max_ts`
        )
        .all(...bookIds) as Array<{
        book_id: string;
        percentage: number;
        progress: string;
        device: string | null;
        updated_at: number;
      }>);
  const progressByBook = new Map(progressRows.map((p) => [p.book_id, p]));

  return rows.map((r) => {
    const id = String(r.id);
    let parsedTags: string[] = [];
    try {
      parsedTags = JSON.parse(String(r.tags || '[]')) as string[];
    } catch {
      parsedTags = [];
    }
    const stat = statsByBook.get(id);
    const prog = progressByBook.get(id);
    const manualCompleted = Boolean(r.is_completed);
    const isCompleted = manualCompleted || Boolean(prog && prog.percentage >= COMPLETION_THRESHOLD);
    const completedAt =
      r.completed_at !== null && r.completed_at !== undefined
        ? Number(r.completed_at)
        : prog && prog.percentage >= COMPLETION_THRESHOLD
        ? prog.updated_at
        : null;

    return {
      id,
      title: String(r.title),
      authors: String(r.authors),
      series: r.series ? String(r.series) : null,
      seriesIndex: r.series_index !== null && r.series_index !== undefined ? Number(r.series_index) : null,
      publisher: r.publisher ? String(r.publisher) : null,
      language: String(r.language || 'en'),
      description: r.description ? String(r.description) : null,
      tags: parsedTags,
      format: String(r.format),
      fileName: String(r.file_name),
      fileSize: Number(r.file_size || 0),
      hasCover: Boolean(r.cover_path),
      coverUrl: r.cover_path ? `/api/books/${encodeURIComponent(id)}/cover?v=${Number(r.updated_at)}` : null,
      downloadUrl: `/api/books/${encodeURIComponent(id)}/download`,
      partialMd5: r.partial_md5 ? String(r.partial_md5) : null,
      fullMd5: r.full_md5 ? String(r.full_md5) : null,
      pageCount: Number(r.page_count || 0),
      sourceType: String(r.source_type || 'upload'),
      isCompleted,
      manualCompleted,
      completedAt,
      missingMetadata: isBookMissingMetadataRow(r),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      progress: prog
        ? {
            percentage: prog.percentage,
            progress: prog.progress,
            device: prog.device,
            updatedAt: prog.updated_at,
          }
        : null,
      stats: {
        sessionCount: stat?.session_count || 0,
        totalSeconds: stat?.total_seconds || 0,
        totalPagesRead: stat?.total_pages_read || 0,
        lastReadAt: stat?.last_read_at || null,
      },
    };
  });
}

export function deleteBookRecordAndAssets(
  bookId: string,
  options: {deleteLibraryFile: boolean; deleteWatchedFile: boolean}
): {deleted: boolean; fileDeleted: boolean} {
  const book = db
    .prepare('SELECT id, file_path, cover_path, source_type FROM books WHERE id = ?')
    .get(bookId) as
    | {id: string; file_path: string; cover_path: string | null; source_type: string}
    | undefined;
  if (!book) {
    return {deleted: false, fileDeleted: false};
  }

  removeBookFts(book.id);
  db.prepare('DELETE FROM books WHERE id = ?').run(book.id);

  const watchDir = path.resolve(getSetting('watch_dir') || DEFAULT_WATCH_DIR);
  const inLibrary = isPathInside(LIBRARY_DIR, book.file_path);
  const safeWatched =
    options.deleteWatchedFile &&
    book.source_type === 'watched' &&
    isPathInside(watchDir, book.file_path);

  let fileDeleted = false;
  if (((inLibrary && options.deleteLibraryFile) || safeWatched) && fs.existsSync(book.file_path)) {
    try {
      fs.unlinkSync(book.file_path);
      fileDeleted = true;
      if (inLibrary) {
        pruneEmptyParentDirs(path.dirname(book.file_path), LIBRARY_DIR);
      }
    } catch {
      // Ignore cleanup
    }
  }
  if (book.cover_path && isPathInside(COVERS_DIR, book.cover_path) && fs.existsSync(book.cover_path)) {
    const stillUsed = db.prepare('SELECT 1 FROM books WHERE cover_path = ? LIMIT 1').get(book.cover_path);
    if (!stillUsed) {
      try {
        fs.unlinkSync(book.cover_path);
      } catch {
        // Ignore cleanup
      }
    }
  }

  return {deleted: true, fileDeleted};
}
