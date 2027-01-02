import path from 'path';
import {type Request, type Response} from 'express';
import {db, md5Hex, findBookByDocumentMd5, registerBookDocumentAlias} from '../../db.ts';
import {parseDateYmd, VALID_SYNC_STATUSES} from '../utils.ts';
import {authenticateKosyncRequest} from '../auth.ts';
import {resolveCanonicalDocument, resolveBookAndMetadataForSync} from '../booksMatching.ts';
import {upsertSyncDocumentRecord} from '../syncRecords.ts';

export const handlePutDocuments = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const rawItems = Array.isArray(body.items)
    ? (body.items as Array<Record<string, unknown>>)
    : body.document
    ? [body]
    : [];

  if (rawItems.length === 0 || rawItems.length > 100) {
    res.status(400).json({message: 'items array (1..100) is required'});
    return;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  let accepted = 0;

  const tx = db.transaction(() => {
    for (const item of rawItems) {
      if (!item || typeof item !== 'object') continue;
      const rawDoc = String(item.document || '').trim();
      if (!rawDoc) continue;
      const title = typeof item.title === 'string' ? item.title : null;
      const author =
        typeof item.author === 'string'
          ? item.author
          : typeof item.authors === 'string'
          ? item.authors
          : null;
      const filename = typeof item.filename === 'string' ? item.filename : null;
      const filesize = item.filesize !== undefined ? Number(item.filesize) : null;
      const pageCount = item.page_count !== undefined ? Number(item.page_count) : null;

      const {canonicalDoc: doc, matched} = resolveBookAndMetadataForSync(user.id, rawDoc, {
        title,
        authors: author,
        filename,
      });
      upsertSyncDocumentRecord({
        userId: user.id,
        documentMd5: doc,
        bookId: matched?.id || null,
        title,
        author,
        filename,
        filesize,
        pageCount: pageCount || matched?.page_count || null,
        nowSec,
      });

      if (matched?.id) {
        registerBookDocumentAlias(doc, matched.id, 'sync_documents');
        if (filename) {
          const base = path.basename(filename.trim());
          if (base) registerBookDocumentAlias(md5Hex(base), matched.id, 'sync_documents_filename');
        }
      }
      accepted++;
    }
  });

  tx();
  res.json({ok: true, accepted});
};

export const handlePutDocumentStatus = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const rawDoc = String(req.params.document || '').trim();
  if (!rawDoc) {
    res.status(400).json({message: 'Missing document identifier'});
    return;
  }

  const rawStatus = req.body?.status;
  let status: string | null = null;
  if (rawStatus !== null && rawStatus !== undefined && rawStatus !== '') {
    const normalized = String(rawStatus).trim().toLowerCase();
    if (!VALID_SYNC_STATUSES.has(normalized)) {
      res.status(400).json({message: 'Invalid reading status'});
      return;
    }
    status = normalized;
  }

  const doc = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;
  const nowSec = Math.floor(Date.now() / 1000);
  const matched = findBookByDocumentMd5(doc);

  upsertSyncDocumentRecord({
    userId: user.id,
    documentMd5: doc,
    bookId: matched?.id || null,
    nowSec,
  });

  db.prepare(
    'UPDATE sync_documents SET status = ?, status_at = ?, updated_at = ? WHERE user_id = ? AND lower(document_md5) = lower(?)'
  ).run(status, nowSec, nowSec, user.id, doc);

  if (matched?.id) {
    if (status === 'finished') {
      db.prepare(
        'UPDATE books SET is_completed = 1, completed_at = COALESCE(completed_at, ?) WHERE id = ?'
      ).run(nowSec, matched.id);
    } else if (status !== null) {
      db.prepare('UPDATE books SET is_completed = 0 WHERE id = ?').run(matched.id);
    }
  }

  res.json({ok: true, document: doc, status, status_at: nowSec});
};

export const handlePutDocumentDates = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const rawDoc = String(req.params.document || '').trim();
  if (!rawDoc) {
    res.status(400).json({message: 'Missing document identifier'});
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const hasStart = Object.prototype.hasOwnProperty.call(body, 'start_date');
  const hasFinish = Object.prototype.hasOwnProperty.call(body, 'finished_date');
  if (!hasStart && !hasFinish) {
    res.status(400).json({message: 'No dates provided'});
    return;
  }

  let parsedStart: {ymd: string; timestamp: number} | null = null;
  if (hasStart && body.start_date !== null && body.start_date !== '') {
    parsedStart = parseDateYmd(body.start_date);
    if (!parsedStart) {
      res.status(400).json({message: 'Invalid start_date (expected YYYY-MM-DD)'});
      return;
    }
  }

  let parsedFinish: {ymd: string; timestamp: number} | null = null;
  if (hasFinish && body.finished_date !== null && body.finished_date !== '') {
    parsedFinish = parseDateYmd(body.finished_date);
    if (!parsedFinish) {
      res.status(400).json({message: 'Invalid finished_date (expected YYYY-MM-DD)'});
      return;
    }
  }

  const doc = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;
  const nowSec = Math.floor(Date.now() / 1000);
  const matched = findBookByDocumentMd5(doc);

  upsertSyncDocumentRecord({
    userId: user.id,
    documentMd5: doc,
    bookId: matched?.id || null,
    nowSec,
  });

  const existing = db
    .prepare(
      'SELECT start_date, finished_date, started_at, finished_at, status, status_at FROM sync_documents WHERE user_id = ? AND lower(document_md5) = lower(?)'
    )
    .get(user.id, doc) as
    | {
        start_date: string | null;
        finished_date: string | null;
        started_at: number | null;
        finished_at: number | null;
        status: string | null;
        status_at: number | null;
      }
    | undefined;

  const nextStartDate = hasStart ? parsedStart?.ymd ?? null : existing?.start_date ?? null;
  const nextStartedAt = hasStart ? parsedStart?.timestamp ?? null : existing?.started_at ?? null;
  const nextFinishDate = hasFinish ? parsedFinish?.ymd ?? null : existing?.finished_date ?? null;
  const nextFinishedAt = hasFinish
    ? parsedFinish?.timestamp ?? null
    : existing?.finished_at ?? null;

  if (nextStartDate && nextFinishDate && nextStartDate > nextFinishDate) {
    res.status(400).json({message: 'start_date cannot be after finished_date'});
    return;
  }

  const markFinished = hasFinish && nextFinishDate !== null;
  const nextStatus = markFinished ? 'finished' : existing?.status ?? null;
  const nextStatusAt = markFinished ? nowSec : existing?.status_at ?? null;

  db.prepare(
    `UPDATE sync_documents
     SET start_date = ?, started_at = ?, finished_date = ?, finished_at = ?,
         status = ?, status_at = ?, updated_at = ?
     WHERE user_id = ? AND lower(document_md5) = lower(?)`
  ).run(
    nextStartDate,
    nextStartedAt,
    nextFinishDate,
    nextFinishedAt,
    nextStatus,
    nextStatusAt,
    nowSec,
    user.id,
    doc
  );

  if (matched?.id && markFinished && nextFinishedAt) {
    db.prepare('UPDATE books SET is_completed = 1, completed_at = ? WHERE id = ?').run(
      nextFinishedAt,
      matched.id
    );
  }

  res.json({
    ok: true,
    document: doc,
    start_date: nextStartDate,
    finished_date: nextFinishDate,
    started_at: nextStartedAt,
    finished_at: nextFinishedAt,
  });
};
