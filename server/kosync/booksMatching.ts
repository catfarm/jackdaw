import path from 'path';
import {db, md5Hex, findBookByDocumentMd5, registerBookDocumentAlias, type BookMatchMetadata} from '../db.ts';

export function extractBookMetadata(body: Record<string, unknown> | undefined): BookMatchMetadata | undefined {
  if (!body) return undefined;
  const metaObj =
    body.metadata && typeof body.metadata === 'object'
      ? (body.metadata as Record<string, unknown>)
      : undefined;
  const title =
    (typeof metaObj?.title === 'string' && metaObj.title) ||
    (typeof body.title === 'string' && body.title) ||
    undefined;
  const authors =
    (typeof metaObj?.authors === 'string' && metaObj.authors) ||
    (typeof metaObj?.author === 'string' && metaObj.author) ||
    (typeof body.authors === 'string' && body.authors) ||
    undefined;
  const filename =
    (typeof metaObj?.filename === 'string' && metaObj.filename) ||
    (typeof metaObj?.file === 'string' && metaObj.file) ||
    (typeof body.filename === 'string' && body.filename) ||
    undefined;

  if (!title && !authors && !filename) return undefined;
  return {title, authors, filename};
}

export function resolveCanonicalDocument(userId: string, rawDoc: string): string {
  let current = rawDoc.trim();
  if (!current) return '';
  const seen = new Set<string>([current.toLowerCase()]);
  const lookup = db.prepare(
    'SELECT primary_document_md5 FROM sync_document_aliases WHERE user_id = ? AND lower(alias_document_md5) = lower(?) LIMIT 1'
  );
  for (let hop = 0; hop < 4; hop++) {
    const row = lookup.get(userId, current) as {primary_document_md5: string} | undefined;
    if (!row?.primary_document_md5) break;
    const next = row.primary_document_md5.trim();
    if (!next || seen.has(next.toLowerCase())) break;
    seen.add(next.toLowerCase());
    current = next;
  }
  return current;
}

export function resolveBookAndMetadataForSync(
  userId: string,
  rawDoc: string,
  metadata?: BookMatchMetadata
): {canonicalDoc: string; matched?: {id: string; title: string; page_count: number}} {
  const cleanRaw = rawDoc.trim();
  const canonicalDoc = resolveCanonicalDocument(userId, cleanRaw) || cleanRaw;

  let matched = canonicalDoc ? findBookByDocumentMd5(canonicalDoc, metadata) : undefined;
  if (!matched && cleanRaw && cleanRaw.toLowerCase() !== canonicalDoc.toLowerCase()) {
    matched = findBookByDocumentMd5(cleanRaw, metadata);
  }

  let knownFilename = metadata?.filename?.trim() || '';
  if (!matched && (canonicalDoc || cleanRaw)) {
    const docCandidates = [canonicalDoc, cleanRaw].filter(Boolean);
    for (const candidate of docCandidates) {
      const sd = db
        .prepare(
          `SELECT book_id, title, author, filename
           FROM sync_documents
           WHERE user_id = ? AND lower(document_md5) = lower(?)
           LIMIT 1`
        )
        .get(userId, candidate) as
        | {book_id: string | null; title: string | null; author: string | null; filename: string | null}
        | undefined;

      if (sd?.filename && !knownFilename) knownFilename = sd.filename.trim();
      if (sd?.book_id) {
        const b = db
          .prepare('SELECT id, title, page_count FROM books WHERE id = ? LIMIT 1')
          .get(sd.book_id) as {id: string; title: string; page_count: number} | undefined;
        if (b) {
          matched = b;
          break;
        }
      }

      if (sd && (sd.title || sd.author || sd.filename)) {
        matched = findBookByDocumentMd5(candidate, {
          title: metadata?.title || sd.title,
          authors: metadata?.authors || sd.author,
          filename: metadata?.filename || sd.filename,
        });
        if (matched) break;
      }

      const sp = db
        .prepare(
          `SELECT book_id
           FROM sync_progress
           WHERE user_id = ? AND lower(document_md5) = lower(?) AND book_id IS NOT NULL
           LIMIT 1`
        )
        .get(userId, candidate) as {book_id: string} | undefined;
      if (sp?.book_id) {
        const b = db
          .prepare('SELECT id, title, page_count FROM books WHERE id = ? LIMIT 1')
          .get(sp.book_id) as {id: string; title: string; page_count: number} | undefined;
        if (b) {
          matched = b;
          break;
        }
      }
    }
  }

  if (matched) {
    if (canonicalDoc) registerBookDocumentAlias(canonicalDoc, matched.id, 'sync_resolved');
    if (cleanRaw && cleanRaw.toLowerCase() !== canonicalDoc.toLowerCase()) {
      registerBookDocumentAlias(cleanRaw, matched.id, 'sync_resolved');
    }
    if (knownFilename) {
      const base = path.basename(knownFilename);
      if (base) registerBookDocumentAlias(md5Hex(base), matched.id, 'sync_filename_md5');
    }
  }

  return {canonicalDoc, matched};
}
