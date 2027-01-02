import fs from 'fs';
import path from 'path';
import {db, getSetting} from './db.ts';
import {
  DEFAULT_WATCH_DIR,
  LIBRARY_DIR,
  isPathInside,
  resolveSafeChildPath,
  sanitizeFilename,
} from './paths.ts';

const SURNAME_PREFIXES = new Set([
  'da',
  'de',
  'del',
  'della',
  'den',
  'der',
  'di',
  'la',
  'le',
  'san',
  'santa',
  'st',
  'st.',
  'van',
  'von',
]);

const COMPOUND_PREFIX_FIRST = new Set(['van', 'von', 'de']);
const COMPOUND_PREFIX_SECOND = new Set(['der', 'den', 'la', 'le']);
const NAME_SUFFIXES = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv', 'phd', 'ph.d.']);

function sanitizePathSegment(raw: string, fallback: string, maxLen = 80): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen).replace(/[\s.]+$/g, '').trim() || fallback;
}

/**
 * Formats an author string into "Last, First" for clean filesystem browsing.
 * Examples:
 * - "Elena Vance" -> "Vance, Elena"
 * - "Ursula K. Le Guin" -> "Le Guin, Ursula K."
 * - "Vance, Elena" -> "Vance, Elena"
 * - "Elena Vance, Marcus Reid" -> "Vance, Elena"
 * - "Unknown Author" -> "Unknown Author"
 */
export function formatAuthorFolderName(authors: string | null | undefined): string {
  const raw = String(authors || '').trim();
  if (!raw || raw.toLowerCase() === 'unknown author' || raw.toLowerCase() === 'unknown') {
    return 'Unknown Author';
  }

  // Take primary author when separated by semicolon, ampersand, or " and "
  let primary = raw.split(/\s*(?:;|&|\band\b)\s*/i)[0]?.trim() || raw;

  if (primary.includes(',')) {
    const commaParts = primary
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    if (commaParts.length >= 2) {
      const firstPart = commaParts[0];
      const secondPart = commaParts[1];
      const secondNorm = secondPart.toLowerCase();

      if (NAME_SUFFIXES.has(secondNorm)) {
        // e.g. "John Smith, Jr." -> parse as "John Smith Jr."
        primary = `${firstPart} ${secondPart}`;
      } else if (!firstPart.includes(' ')) {
        // Already "Last, First" (e.g. "Tolkien, J.R.R." or "Vance, Elena")
        return sanitizePathSegment(`${firstPart}, ${secondPart}`, 'Unknown Author');
      } else {
        // Multiple comma-separated authors like "Elena Vance, Marcus Reid"
        primary = firstPart;
      }
    }
  }

  const rawWords = primary.split(/\s+/).filter(Boolean);
  if (rawWords.length <= 1) {
    return sanitizePathSegment(primary, 'Unknown Author');
  }

  let suffix = '';
  const words = [...rawWords];
  if (words.length >= 3 && NAME_SUFFIXES.has(words[words.length - 1].toLowerCase())) {
    suffix = words.pop() || '';
  }

  if (words.length <= 1) {
    return sanitizePathSegment(`${words[0] || primary}${suffix ? ` ${suffix}` : ''}`, 'Unknown Author');
  }

  let splitIdx = words.length - 1;
  if (words.length >= 4) {
    const wPrev2 = words[words.length - 3].toLowerCase();
    const wPrev1 = words[words.length - 2].toLowerCase();
    if (COMPOUND_PREFIX_FIRST.has(wPrev2) && COMPOUND_PREFIX_SECOND.has(wPrev1)) {
      splitIdx = words.length - 3;
    }
  }
  if (splitIdx === words.length - 1 && words.length >= 3) {
    const wPrev = words[words.length - 2].toLowerCase();
    if (SURNAME_PREFIXES.has(wPrev)) {
      splitIdx = words.length - 2;
    }
  }

  const firstNames = words.slice(0, splitIdx).join(' ');
  const lastName = words.slice(splitIdx).join(' ');
  const formatted = firstNames
    ? `${lastName}, ${firstNames}${suffix ? ` ${suffix}` : ''}`
    : `${lastName}${suffix ? ` ${suffix}` : ''}`;

  return sanitizePathSegment(formatted, 'Unknown Author');
}

export function cleanDisplayFileName(originalName: string, bookId?: string): string {
  let base = sanitizeFilename(path.basename(originalName || 'book.epub'));
  if (bookId) {
    const escapedId = bookId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    base = base.replace(new RegExp(`^${escapedId}_`, 'i'), '');
  }
  base = base.replace(/^bk_[a-f0-9]{6,}_/i, '');
  return sanitizeFilename(base);
}

export function buildLibraryBookFilename(originalFileName: string, bookId: string): string {
  const safeName = cleanDisplayFileName(originalFileName, bookId);
  const ext = path.extname(safeName) || '.epub';
  let stem = path.basename(safeName, ext);
  stem = stem
    .replace(new RegExp(`_${bookId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '')
    .replace(/_bk_[a-f0-9]{6,}$/i, '')
    .trim();
  if (!stem) stem = 'book';
  if (stem.length > 140) {
    stem = stem.slice(0, 140).trim();
  }
  return `${stem}_${bookId}${ext}`;
}

export function buildLibraryBookPath(
  authors: string | null | undefined,
  originalFileName: string,
  bookId: string
): string {
  const authorFolder = formatAuthorFolderName(authors);
  const fileName = buildLibraryBookFilename(originalFileName, bookId);
  const resolved = resolveSafeChildPath(LIBRARY_DIR, path.join(authorFolder, fileName));
  if (resolved) return resolved;
  const fallback = resolveSafeChildPath(LIBRARY_DIR, fileName);
  if (fallback) return fallback;
  return path.resolve(LIBRARY_DIR, `${bookId}.epub`);
}

export function moveFileSafely(srcPath: string, destPath: string): void {
  const resolvedSrc = path.resolve(srcPath);
  const resolvedDest = path.resolve(destPath);
  if (resolvedSrc === resolvedDest) return;

  const destDir = path.dirname(resolvedDest);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, {recursive: true});
  }

  try {
    fs.renameSync(resolvedSrc, resolvedDest);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'EXDEV') {
      throw err;
    }
    const tmpDest = `${resolvedDest}.tmp_${process.pid}_${Date.now()}`;
    fs.copyFileSync(resolvedSrc, tmpDest);
    fs.renameSync(tmpDest, resolvedDest);
    fs.unlinkSync(resolvedSrc);
  }
}

export function copyFileAtomically(srcPath: string, destPath: string): void {
  const resolvedSrc = path.resolve(srcPath);
  const resolvedDest = path.resolve(destPath);
  if (resolvedSrc === resolvedDest) return;

  const destDir = path.dirname(resolvedDest);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, {recursive: true});
  }

  const tmpDest = `${resolvedDest}.tmp_${process.pid}_${Date.now()}`;
  try {
    fs.copyFileSync(resolvedSrc, tmpDest);
    fs.renameSync(tmpDest, resolvedDest);
  } catch (err) {
    if (fs.existsSync(tmpDest)) {
      try {
        fs.unlinkSync(tmpDest);
      } catch {
        // Ignore temp cleanup
      }
    }
    throw err;
  }
}

export function pruneEmptyParentDirs(startDir: string, rootBoundary: string): void {
  let current = path.resolve(startDir);
  const root = path.resolve(rootBoundary);
  while (current !== root && isPathInside(root, current)) {
    if (!fs.existsSync(current)) {
      current = path.dirname(current);
      continue;
    }
    const entries = fs.readdirSync(current);
    if (entries.length > 0) break;
    fs.rmdirSync(current);
    current = path.dirname(current);
  }
}

export function relocateBookFileInLibrary(bookId: string): {
  moved: boolean;
  oldPath?: string;
  newPath?: string;
} {
  const row = db
    .prepare('SELECT id, authors, file_path, file_name FROM books WHERE id = ?')
    .get(bookId) as
    | {id: string; authors: string; file_path: string; file_name: string}
    | undefined;

  if (!row || !isPathInside(LIBRARY_DIR, row.file_path) || !fs.existsSync(row.file_path)) {
    return {moved: false};
  }

  const cleanName = cleanDisplayFileName(row.file_name || path.basename(row.file_path), row.id);
  const targetPath = buildLibraryBookPath(row.authors, cleanName, row.id);
  if (path.resolve(targetPath) === path.resolve(row.file_path)) {
    return {moved: false};
  }

  moveFileSafely(row.file_path, targetPath);
  db.prepare('UPDATE books SET file_path = ?, file_name = ? WHERE id = ?').run(
    targetPath,
    cleanName,
    row.id
  );
  pruneEmptyParentDirs(path.dirname(row.file_path), LIBRARY_DIR);
  return {moved: true, oldPath: row.file_path, newPath: targetPath};
}

export interface MigrateItemResult {
  id: string;
  title: string;
  authors: string;
  authorFolder: string;
  from: string;
  to: string;
}

export interface MigrateLibrarySummary {
  dryRun: boolean;
  totalBooks: number;
  movedCount: number;
  alreadyOrganizedCount: number;
  missingFileCount: number;
  skippedExternalCount: number;
  moves: MigrateItemResult[];
  missingFiles: Array<{id: string; title: string; filePath: string}>;
}

export function migrateExistingLibrary(
  options: {dryRun?: boolean; includeWatched?: boolean} = {}
): MigrateLibrarySummary {
  const dryRun = Boolean(options.dryRun);
  const includeWatched = options.includeWatched !== false;
  const watchDir = path.resolve(getSetting('watch_dir') || DEFAULT_WATCH_DIR);

  const rows = db
    .prepare('SELECT id, title, authors, file_path, file_name, source_type FROM books ORDER BY created_at ASC')
    .all() as Array<{
    id: string;
    title: string;
    authors: string;
    file_path: string;
    file_name: string;
    source_type: string;
  }>;

  let movedCount = 0;
  let alreadyOrganizedCount = 0;
  let missingFileCount = 0;
  let skippedExternalCount = 0;
  const moves: MigrateItemResult[] = [];
  const missingFiles: Array<{id: string; title: string; filePath: string}> = [];

  for (const row of rows) {
    const currentPath = path.resolve(row.file_path);
    const inLibrary = isPathInside(LIBRARY_DIR, currentPath);
    const inWatch = includeWatched && isPathInside(watchDir, currentPath);

    if (!inLibrary && !inWatch) {
      skippedExternalCount++;
      continue;
    }

    if (!fs.existsSync(currentPath)) {
      missingFileCount++;
      missingFiles.push({id: row.id, title: row.title, filePath: currentPath});
      continue;
    }

    const cleanName = cleanDisplayFileName(row.file_name || path.basename(currentPath), row.id);
    const targetPath = buildLibraryBookPath(row.authors, cleanName, row.id);
    const authorFolder = formatAuthorFolderName(row.authors);

    if (currentPath === path.resolve(targetPath) && cleanName === row.file_name) {
      alreadyOrganizedCount++;
      continue;
    }

    if (!dryRun) {
      if (currentPath !== path.resolve(targetPath)) {
        moveFileSafely(currentPath, targetPath);
        if (inLibrary) {
          pruneEmptyParentDirs(path.dirname(currentPath), LIBRARY_DIR);
        } else if (inWatch) {
          pruneEmptyParentDirs(path.dirname(currentPath), watchDir);
        }
      }
      db.prepare('UPDATE books SET file_path = ?, file_name = ? WHERE id = ?').run(
        targetPath,
        cleanName,
        row.id
      );
    }

    movedCount++;
    moves.push({
      id: row.id,
      title: row.title,
      authors: row.authors,
      authorFolder,
      from: currentPath,
      to: targetPath,
    });
  }

  return {
    dryRun,
    totalBooks: rows.length,
    movedCount,
    alreadyOrganizedCount,
    missingFileCount,
    skippedExternalCount,
    moves,
    missingFiles,
  };
}
