import chokidar, {type FSWatcher} from 'chokidar';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  db,
  getSetting,
  linkBookOrphanedTelemetry,
  setSetting,
  syncBookFts,
} from './db.ts';
import {SUPPORTED_EBOOK_EXTENSIONS, parseEbookMetadata} from './ebookParser.ts';
import {
  buildLibraryBookPath,
  cleanDisplayFileName,
  copyFileAtomically,
  pruneEmptyParentDirs,
} from './libraryStorage.ts';
import {COVERS_DIR, DEFAULT_WATCH_DIR, LIBRARY_DIR, isPathInside} from './paths.ts';

let activeWatcher: FSWatcher | null = null;
let currentWatchDir: string = DEFAULT_WATCH_DIR;
let lastScanAt: number | null = null;
let watcherStatus: 'watching' | 'paused' | 'error' = 'paused';
let lastWatcherError: string | null = null;

export function getWatchStatus() {
  const watchedCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM books WHERE source_type = 'watched'").get() as {
      cnt: number;
    }
  ).cnt;
  return {
    watchDir: currentWatchDir,
    status: watcherStatus,
    lastScanAt,
    watchedCount,
    error: lastWatcherError,
  };
}

export function ingestWatchedFile(filePath: string): {added: boolean; updated: boolean} {
  const resolved = path.resolve(filePath);
  if (!isPathInside(currentWatchDir, resolved)) {
    return {added: false, updated: false};
  }
  const ext = path.extname(resolved).toLowerCase();
  if (!SUPPORTED_EBOOK_EXTENSIONS.has(ext) || !fs.existsSync(resolved)) {
    return {added: false, updated: false};
  }

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    return {added: false, updated: false};
  }

  const existing = db
    .prepare('SELECT id FROM books WHERE file_path = ?')
    .get(resolved) as {id: string} | undefined;

  const now = Math.floor(Date.now() / 1000);
  const bookId = existing ? existing.id : `bk_${crypto.randomBytes(6).toString('hex')}`;
  const cleanName = cleanDisplayFileName(path.basename(resolved), existing?.id);
  const meta = parseEbookMetadata(resolved, cleanName, bookId);
  const destPath = buildLibraryBookPath(meta.authors, cleanName, bookId);

  copyFileAtomically(resolved, destPath);

  try {
    if (existing) {
      db.prepare(
        `UPDATE books SET
          title = ?, authors = ?, series = ?, series_index = ?, publisher = ?,
          language = ?, description = ?, tags = ?, format = ?, file_path = ?, file_name = ?,
          file_size = ?, cover_path = COALESCE(?, cover_path), partial_md5 = ?, full_md5 = ?,
          page_count = ?, updated_at = ?
        WHERE id = ?`
      ).run(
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
        cleanName,
        meta.fileSize,
        meta.coverPath,
        meta.partialMd5,
        meta.fullMd5,
        meta.pageCount,
        now,
        bookId
      );
      syncBookFts(bookId);
    } else {
      db.prepare(
        `INSERT INTO books (
          id, title, authors, series, series_index, publisher, language, description,
          tags, format, file_path, file_name, file_size, cover_path, partial_md5, full_md5,
          page_count, source_type, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'watched', ?, ?)`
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
        cleanName,
        meta.fileSize,
        meta.coverPath,
        meta.partialMd5,
        meta.fullMd5,
        meta.pageCount,
        now,
        now
      );
      syncBookFts(bookId);
      linkBookOrphanedTelemetry(bookId, meta.partialMd5, meta.fullMd5, cleanName);
    }
  } catch (err) {
    if (isPathInside(LIBRARY_DIR, destPath) && fs.existsSync(destPath)) {
      try {
        fs.unlinkSync(destPath);
        pruneEmptyParentDirs(path.dirname(destPath), LIBRARY_DIR);
      } catch {
        // Ignore rollback cleanup failure
      }
    }
    if (!existing && meta.coverPath && isPathInside(COVERS_DIR, meta.coverPath) && fs.existsSync(meta.coverPath)) {
      try {
        fs.unlinkSync(meta.coverPath);
      } catch {
        // Ignore cover cleanup failure
      }
    }
    throw err;
  }

  // Import succeeded in SQLite and file is stored in library: remove source from watch folder
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
      pruneEmptyParentDirs(path.dirname(resolved), currentWatchDir);
    }
  } catch (err) {
    lastWatcherError = err instanceof Error ? err.message : 'Failed to remove imported file from watch folder';
  }

  return existing ? {added: false, updated: true} : {added: true, updated: false};
}

export function rescanWatchFolder(): {added: number; updated: number; removed: number} {
  let added = 0;
  let updated = 0;

  if (!fs.existsSync(currentWatchDir)) {
    fs.mkdirSync(currentWatchDir, {recursive: true});
  }

  const filesToImport: string[] = [];
  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, {withFileTypes: true});
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.resolve(dir, entry.name);
      if (!isPathInside(currentWatchDir, full)) continue;
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (SUPPORTED_EBOOK_EXTENSIONS.has(ext)) {
          filesToImport.push(full);
        }
      }
    }
  };

  walk(currentWatchDir);

  for (const full of filesToImport) {
    try {
      const res = ingestWatchedFile(full);
      if (res.added) added++;
      if (res.updated) updated++;
    } catch (err) {
      lastWatcherError = err instanceof Error ? err.message : 'Watch folder import error';
    }
  }

  lastScanAt = Math.floor(Date.now() / 1000);
  return {added, updated, removed: 0};
}

export async function startWatchFolder(customDir?: string): Promise<ReturnType<typeof getWatchStatus>> {
  const configured = customDir || getSetting('watch_dir') || DEFAULT_WATCH_DIR;
  const resolvedDir = path.resolve(configured);

  if (!fs.existsSync(resolvedDir)) {
    fs.mkdirSync(resolvedDir, {recursive: true});
  }

  currentWatchDir = resolvedDir;
  setSetting('watch_dir', resolvedDir);
  lastWatcherError = null;

  if (activeWatcher) {
    await activeWatcher.close();
    activeWatcher = null;
  }

  rescanWatchFolder();

  activeWatcher = chokidar.watch(resolvedDir, {
    ignored: /(^|[/\\])\../,
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 800,
      pollInterval: 150,
    },
  });

  activeWatcher
    .on('add', (p) => {
      try {
        ingestWatchedFile(p);
        lastScanAt = Math.floor(Date.now() / 1000);
      } catch (err) {
        lastWatcherError = err instanceof Error ? err.message : 'Watch folder import error';
      }
    })
    .on('change', (p) => {
      try {
        ingestWatchedFile(p);
        lastScanAt = Math.floor(Date.now() / 1000);
      } catch (err) {
        lastWatcherError = err instanceof Error ? err.message : 'Watch folder import error';
      }
    })
    .on('error', (err) => {
      watcherStatus = 'error';
      lastWatcherError = err instanceof Error ? err.message : 'Watcher error';
    });

  watcherStatus = 'watching';
  return getWatchStatus();
}
