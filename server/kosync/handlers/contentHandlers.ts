import crypto from 'crypto';
import {type Request, type Response} from 'express';
import {db, getSetting, findBookByDocumentMd5} from '../../db.ts';
import {type KosyncUserRow} from '../types.ts';
import {normalizePercentage, sanitizeSyncTimestamp} from '../utils.ts';
import {authenticateKosyncRequest} from '../auth.ts';
import {resolveCanonicalDocument} from '../booksMatching.ts';

export const handlePutClippings = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const rawDoc = String(req.params.document || req.body?.document || '').trim();
  if (!rawDoc) {
    res.status(400).json({message: 'Missing document identifier'});
    return;
  }
  const doc = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;
  const items = Array.isArray(req.body?.items)
    ? (req.body.items as Array<Record<string, unknown>>)
    : [];
  const nowSec = Math.floor(Date.now() / 1000);
  const matched = findBookByDocumentMd5(doc);
  let accepted = 0;

  const getMaxRevision = db.prepare(
    'SELECT COALESCE(MAX(revision), 0) as max_rev FROM crosspoint_clippings WHERE user_id = ? AND lower(document_md5) = lower(?)'
  );

  const upsertClip = db.prepare(`
    INSERT INTO crosspoint_clippings (
      id, user_id, document_md5, book_id, clipping_id, text, note, chapter, color, page, percentage,
      deleted, created_at, updated_at, revision, spine_index, start_page, end_page, page_count,
      start_word, end_word, word_count, paragraph_index, layout_signature, start_offset, end_offset
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, document_md5, clipping_id) DO UPDATE SET
      book_id = COALESCE(excluded.book_id, crosspoint_clippings.book_id),
      text = CASE WHEN excluded.deleted = 1 THEN crosspoint_clippings.text ELSE excluded.text END,
      note = COALESCE(excluded.note, crosspoint_clippings.note),
      chapter = COALESCE(excluded.chapter, crosspoint_clippings.chapter),
      color = COALESCE(excluded.color, crosspoint_clippings.color),
      page = COALESCE(excluded.page, crosspoint_clippings.page),
      percentage = COALESCE(excluded.percentage, crosspoint_clippings.percentage),
      deleted = excluded.deleted,
      updated_at = excluded.updated_at,
      revision = excluded.revision,
      spine_index = excluded.spine_index,
      start_page = excluded.start_page,
      end_page = excluded.end_page,
      page_count = excluded.page_count,
      start_word = excluded.start_word,
      end_word = excluded.end_word,
      word_count = excluded.word_count,
      paragraph_index = excluded.paragraph_index,
      layout_signature = COALESCE(excluded.layout_signature, crosspoint_clippings.layout_signature),
      start_offset = COALESCE(excluded.start_offset, crosspoint_clippings.start_offset),
      end_offset = COALESCE(excluded.end_offset, crosspoint_clippings.end_offset)
  `);

  const tx = db.transaction(() => {
    let nextRev = ((getMaxRevision.get(user.id, doc) as {max_rev: number} | undefined)?.max_rev || 0) + 1;
    for (const item of items.slice(0, 50)) {
      const clipId = String(
        item.id || crypto.createHash('sha256').update(JSON.stringify(item)).digest('hex').slice(0, 16)
      ).trim();
      const deleted = item.deleted ? 1 : 0;
      const text = String(item.text || '');
      const note = item.note ? String(item.note) : null;
      const chapter = item.chapter ? String(item.chapter) : null;
      const color = item.color ? String(item.color) : null;
      const startPage = Math.max(0, Math.round(Number(item.start_page ?? item.page ?? 0) || 0));
      const endPage = Math.max(startPage, Math.round(Number(item.end_page ?? startPage) || 0));
      const pageCount = Math.max(1, Math.round(Number(item.pages ?? 1) || 1));
      const spineIndex = Math.max(0, Math.round(Number(item.spine ?? 0) || 0));
      const startWord = Math.max(0, Math.round(Number(item.start_word ?? 0) || 0));
      const endWord = Math.max(0, Math.round(Number(item.end_word ?? 0) || 0));
      const wordCount = Math.max(0, Math.round(Number(item.words ?? 0) || 0));
      const paragraphIndex =
        item.para !== undefined && item.para !== null ? Math.round(Number(item.para)) : null;
      const layoutSignature =
        typeof item.layout_signature === 'string' ? item.layout_signature : null;
      const startOffset =
        item.start_offset !== undefined && item.start_offset !== null
          ? Math.round(Number(item.start_offset))
          : null;
      const endOffset =
        item.end_offset !== undefined && item.end_offset !== null
          ? Math.round(Number(item.end_offset))
          : null;
      const pct = item.percentage !== undefined ? normalizePercentage(item.percentage) : null;
      const createdAt = sanitizeSyncTimestamp(item.created_at, nowSec);

      upsertClip.run(
        `clip_${crypto.randomBytes(6).toString('hex')}`,
        user.id,
        doc,
        matched?.id || null,
        clipId,
        text,
        note,
        chapter,
        color,
        startPage,
        pct,
        deleted,
        createdAt,
        nowSec,
        nextRev++,
        spineIndex,
        startPage,
        endPage,
        pageCount,
        startWord,
        endWord,
        wordCount,
        Number.isFinite(paragraphIndex) ? paragraphIndex : null,
        layoutSignature,
        Number.isFinite(startOffset) ? startOffset : null,
        Number.isFinite(endOffset) ? endOffset : null
      );
      accepted++;
    }
  });

  tx();
  res.json({until: nowSec, accepted});
};

export const handlePutBookmarks = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const rawDoc = String(req.params.document || req.body?.document || '').trim();
  if (!rawDoc) {
    res.status(400).json({message: 'Missing document identifier'});
    return;
  }
  const doc = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;
  const items = Array.isArray(req.body?.items)
    ? (req.body.items as Array<Record<string, unknown>>)
    : [];
  const nowSec = Math.floor(Date.now() / 1000);
  const matched = findBookByDocumentMd5(doc);
  let accepted = 0;

  const getMaxRevision = db.prepare(
    'SELECT COALESCE(MAX(revision), 0) as max_rev FROM crosspoint_bookmarks WHERE user_id = ? AND lower(document_md5) = lower(?)'
  );

  const upsertBookmark = db.prepare(`
    INSERT INTO crosspoint_bookmarks (
      id, user_id, document_md5, book_id, bookmark_id, xpath, percentage, summary,
      deleted, revision, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, document_md5, bookmark_id) DO UPDATE SET
      book_id = COALESCE(excluded.book_id, crosspoint_bookmarks.book_id),
      xpath = CASE WHEN excluded.deleted = 1 THEN crosspoint_bookmarks.xpath ELSE excluded.xpath END,
      percentage = CASE WHEN excluded.deleted = 1 THEN crosspoint_bookmarks.percentage ELSE excluded.percentage END,
      summary = CASE WHEN excluded.deleted = 1 THEN crosspoint_bookmarks.summary ELSE excluded.summary END,
      deleted = excluded.deleted,
      revision = excluded.revision,
      updated_at = excluded.updated_at
  `);

  const tx = db.transaction(() => {
    let nextRev =
      ((getMaxRevision.get(user.id, doc) as {max_rev: number} | undefined)?.max_rev || 0) + 1;
    for (const item of items.slice(0, 50)) {
      const bmId = String(
        item.id || crypto.createHash('sha256').update(JSON.stringify(item)).digest('hex').slice(0, 16)
      ).trim();
      const deleted = item.deleted ? 1 : 0;
      const xpath = String(item.xpath || '').slice(0, 512);
      const pct = item.percentage !== undefined ? normalizePercentage(item.percentage) : 0;
      const summary = String(item.summary || '').slice(0, 256);
      const createdAt = sanitizeSyncTimestamp(item.created_at, nowSec);

      upsertBookmark.run(
        `bm_${crypto.randomBytes(6).toString('hex')}`,
        user.id,
        doc,
        matched?.id || null,
        bmId,
        xpath,
        pct,
        summary,
        deleted,
        nextRev++,
        createdAt,
        nowSec
      );
      accepted++;
    }
  });

  tx();
  res.json({until: nowSec, accepted});
};

export const handleExportSessionsJsonl = (req: Request, res: Response) => {
  let user = authenticateKosyncRequest(req);
  if (!user && req.query.export_token) {
    const tokenRow = getSetting(`export_token_${String(req.query.export_token)}`);
    if (tokenRow) {
      try {
        const parsed = JSON.parse(tokenRow) as {userId: string; expiresAt: number};
        if (parsed.expiresAt >= Math.floor(Date.now() / 1000)) {
          user =
            (db
              .prepare('SELECT id, username, password_md5, created_at FROM kosync_users WHERE id = ?')
              .get(parsed.userId) as KosyncUserRow | undefined) || null;
        }
      } catch {
        user = null;
      }
    }
  }

  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const tzMinutes = Number(req.query.tz) || 0;
  const rows = db
    .prepare(
      `SELECT rs.document_md5, rs.started_at, rs.duration_seconds, rs.progress_start, rs.progress_end, b.title
       FROM reading_sessions rs
       LEFT JOIN books b ON rs.book_id = b.id
       WHERE rs.user_id = ?
       ORDER BY rs.started_at ASC`
    )
    .all(user.id) as Array<{
    document_md5: string | null;
    started_at: number;
    duration_seconds: number;
    progress_start: number | null;
    progress_end: number | null;
    title: string | null;
  }>;

  const lines = rows.map((r) =>
    JSON.stringify({
      doc: r.document_md5 || '',
      start: r.started_at,
      secs: r.duration_seconds,
      tz: tzMinutes,
      from: r.progress_start ?? 0,
      to: r.progress_end ?? 0,
      title: r.title || '',
    })
  );

  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.send(lines.join('\n') + (lines.length > 0 ? '\n' : ''));
};
