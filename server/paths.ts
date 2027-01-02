import fs from 'fs';
import path from 'path';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = path.resolve(
  ROOT_DIR,
  process.env.JACKDAW_DATA_DIR || process.env.FOLIO_DATA_DIR || 'data'
);
export const LIBRARY_DIR = path.resolve(DATA_DIR, 'library');
export const COVERS_DIR = path.resolve(DATA_DIR, 'covers');
export const TMP_DIR = path.resolve(DATA_DIR, 'tmp');
export const DEFAULT_WATCH_DIR = path.resolve(
  ROOT_DIR,
  process.env.JACKDAW_WATCH_DIR || process.env.FOLIO_WATCH_DIR || path.join(DATA_DIR, 'watch')
);

export function ensureAppDirectories(): void {
  for (const dir of [
    DATA_DIR,
    LIBRARY_DIR,
    COVERS_DIR,
    TMP_DIR,
    DEFAULT_WATCH_DIR,
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, {recursive: true});
    }
  }
}

export function isPathInside(baseDir: string, candidatePath: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedCandidate = path.resolve(candidatePath);
  if (resolvedCandidate === resolvedBase) {
    return false;
  }
  return resolvedCandidate.startsWith(resolvedBase + path.sep);
}

export function resolveSafeChildPath(baseDir: string, relativeOrName: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativeOrName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._\-\s()]/g, '_').trim();
  return base || `book_${Date.now()}.epub`;
}
