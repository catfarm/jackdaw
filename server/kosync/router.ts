import crypto from 'crypto';
import path from 'path';
import express, {type Request, type Response} from 'express';
import {db, md5Hex, setSetting, registerBookDocumentAlias} from '../db.ts';
import {inferDeviceType, resolveDeviceName, normalizePercentage, sanitizeSyncTimestamp, formatDayKey} from './utils.ts';
import {authenticateKosyncRequest} from './auth.ts';
import {extractBookMetadata, resolveCanonicalDocument} from './booksMatching.ts';
import {upsertSyncDocumentRecord, computeReadingStreakPayload, upsertKosyncProgress} from './syncRecords.ts';
import {handleUserAuth} from './handlers/authHandlers.ts';
import {handlePutProgress, handleGetDocumentProgress} from './handlers/progressHandlers.ts';
import {handlePutDocuments, handlePutDocumentStatus, handlePutDocumentDates} from './handlers/documentsHandlers.ts';
import {handlePutCrosspointSessions, handlePutCrosspointBooksStats, handlePutCrosspointGlobalStats} from './handlers/crosspointHandlers.ts';
import {handlePostKoreaderStats} from './handlers/koreaderStatsHandlers.ts';
import {handlePutClippings, handlePutBookmarks, handleExportSessionsJsonl} from './handlers/contentHandlers.ts';

export function createKosyncRouter(): express.Router {
  const router = express.Router();

  // Health checks (KOSync + CrossPoint Sync 2.0)
  router.get('/healthcheck', (_req: Request, res: Response) => {
    res.json({state: 'OK'});
  });

  router.get('/healthz', (_req: Request, res: Response) => {
    res.json({status: 'ok', version: '0.3.0', ok: true, state: 'OK'});
  });

  router.get('/api/v1/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: '0.3.0',
      ok: true,
      state: 'OK',
      counter_ids: 1,
      capabilities: [
        'kosync',
        'stats_v1',
        'sessions_v1',
        'koreader_stats_v1',
        'books_v5',
        'counters_v1',
        'clippings_v1',
        'clippings_v2',
        'bookmarks_v1',
        'progress_v1',
        'streak_v1',
        'documents_v1',
        'activity_v1',
      ],
    });
  });

  // User registration & authentication
  router.post('/users/create', (req: Request, res: Response) => {
    const username = String(req.body?.username || '').trim();
    const rawPassword = String(req.body?.password || '').trim();

    if (!username || !rawPassword || username.length > 64) {
      res.status(403).json({code: 2003, message: 'Invalid username or password'});
      return;
    }

    const existing = db
      .prepare('SELECT id FROM kosync_users WHERE lower(username) = lower(?)')
      .get(username) as {id: string} | undefined;
    if (existing) {
      res.status(402).json({code: 2002, message: 'Username is already registered.'});
      return;
    }

    const passwordMd5 = /^[a-f0-9]{32}$/i.test(rawPassword)
      ? rawPassword.toLowerCase()
      : md5Hex(rawPassword);

    const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      'INSERT INTO kosync_users (id, username, password_md5, created_at) VALUES (?, ?, ?, ?)'
    ).run(id, username, passwordMd5, now);

    res.status(201).json({username});
  });

  router.get('/users/auth', handleUserAuth);
  router.post('/users/auth', handleUserAuth);
  router.get('/api/v1/auth', handleUserAuth);
  router.post('/api/v1/auth', handleUserAuth);
  router.get('/api/v1/users/auth', handleUserAuth);
  router.post('/api/v1/users/auth', handleUserAuth);

  router.delete('/users/me', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }
    db.prepare('DELETE FROM kosync_users WHERE id = ?').run(user.id);
    res.json({deleted: true});
  });

  // =========================================================================
  // Standard KOReader Kosync Progress Endpoints (+ CrossPoint 2.0 metadata)
  // =========================================================================

  router.put('/syncs/progress', handlePutProgress);
  router.post('/syncs/progress', handlePutProgress);
  router.put('/api/v1/progress', handlePutProgress);
  router.post('/api/v1/progress', handlePutProgress);
  router.put('/api/v1/progress/batch', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const items = Array.isArray(req.body?.items)
      ? (req.body.items as Array<Record<string, unknown>>)
      : null;
    if (!items || items.length === 0 || items.length > 50) {
      res.status(400).json({message: 'items array (1..50) is required'});
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const ua = String(req.header('user-agent') || '');
    const defaultDeviceId = String(req.body?.device_id || '').trim().slice(0, 100);
    const results: Array<{document: string; timestamp: number}> = [];

    for (const item of items) {
      const documentMd5 = String(item.document || '').trim();
      if (!documentMd5) continue;
      const progress = String(item.progress ?? '').trim();
      const pct = normalizePercentage(item.percentage);
      const positionJson =
        item.position && typeof item.position === 'object' ? JSON.stringify(item.position) : null;
      const deviceId = String(item.device_id || defaultDeviceId).trim().slice(0, 100);
      const device = resolveDeviceName(item.device || item.device_name || req.body?.device, deviceId, ua);
      const deviceType = inferDeviceType(device, deviceId, ua);
      const ts = sanitizeSyncTimestamp(item.timestamp, nowSec);
      const metadata = extractBookMetadata(item);

      const {timestampSec} = upsertKosyncProgress({
        userId: user.id,
        documentMd5,
        progress,
        percentage: pct,
        positionJson,
        device,
        deviceId,
        deviceType,
        metadata,
        timestampSec: ts,
      });
      results.push({document: documentMd5, timestamp: timestampSec});
    }

    res.json({ok: true, accepted: results.length, items: results});
  });
  router.put('/api/v1/progress/:document', handlePutProgress);
  router.post('/api/v1/progress/:document', handlePutProgress);

  router.get('/api/v1/progress/changes', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }
    const sinceRaw = Number(req.query.since ?? 0);
    const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? Math.floor(sinceRaw) : 0;
    const limitRaw = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(limitRaw) && limitRaw >= 0 ? Math.min(Math.floor(limitRaw), 100) : 50;
    const excludeDevice = req.query.device ? String(req.query.device).slice(0, 128) : null;

    const latestRow = db
      .prepare('SELECT COALESCE(MAX(change_seq), 0) as max_seq FROM sync_progress WHERE user_id = ?')
      .get(user.id) as {max_seq: number};
    const maxSeq = latestRow?.max_seq || 0;

    if (limit === 0) {
      res.json({cursor: maxSeq, more: false, changes: []});
      return;
    }

    const rows = db
      .prepare(
        `SELECT document_md5, progress, percentage, position_json, device, device_id, change_seq, updated_at
         FROM sync_progress
         WHERE user_id = ? AND change_seq > ?
           AND (? IS NULL OR COALESCE(device_id, '') != ?)
         ORDER BY change_seq ASC
         LIMIT ?`
      )
      .all(user.id, since, excludeDevice, excludeDevice, limit + 1) as Array<{
      document_md5: string;
      progress: string;
      percentage: number;
      position_json: string | null;
      device: string | null;
      device_id: string | null;
      change_seq: number;
      updated_at: number;
    }>;

    const more = rows.length > limit;
    const pageRows = more ? rows.slice(0, limit) : rows;
    const cursor = pageRows.length > 0 ? pageRows[pageRows.length - 1].change_seq : since;

    res.json({
      cursor,
      more,
      changes: pageRows.map((r) => {
        let parsedPosition: Record<string, unknown> | undefined;
        if (r.position_json) {
          try {
            parsedPosition = JSON.parse(r.position_json) as Record<string, unknown>;
          } catch {
            parsedPosition = undefined;
          }
        }
        return {
          document: r.document_md5,
          aliases: [],
          percentage: r.percentage,
          progress: r.progress,
          ...(parsedPosition ? {position: parsedPosition} : {}),
          device: r.device || 'Unknown',
          timestamp: r.updated_at,
        };
      }),
    });
  });

  router.get('/syncs/progress/:document', handleGetDocumentProgress);
  router.get('/api/v1/progress/:document', handleGetDocumentProgress);

  router.get('/api/v1/progress', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }
    const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 100));
    const offsetRaw = Number(req.query.cursor ?? 0);
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0;

    const progressRows = db
      .prepare(
        `SELECT sp.document_md5 as document, sp.progress, sp.percentage, sp.device, sp.device_id, sp.updated_at as timestamp,
                sp.book_id as sp_book_id,
                sd.title as sd_title, sd.author as sd_author, sd.filename as sd_filename, sd.filesize as sd_filesize,
                sd.page_count as sd_page_count, sd.status as sd_status, sd.status_at as sd_status_at,
                sd.book_id as sd_book_id,
                b.id as b_id, b.title as b_title, b.authors as b_authors, b.file_name as b_filename,
                b.file_size as b_filesize, b.page_count as b_page_count, b.series as b_series,
                b.series_index as b_series_position, b.is_completed as b_is_completed, b.completed_at as b_completed_at
         FROM sync_progress sp
         LEFT JOIN sync_documents sd ON sd.user_id = sp.user_id AND lower(sd.document_md5) = lower(sp.document_md5)
         LEFT JOIN books b ON COALESCE(sp.book_id, sd.book_id) = b.id
         WHERE sp.user_id = ?`
      )
      .all(user.id) as Array<Record<string, unknown>>;

    const docOnlyRows = db
      .prepare(
        `SELECT sd.document_md5 as document, '' as progress, 0 as percentage, '' as device, '' as device_id,
                sd.updated_at as timestamp,
                sd.title as sd_title, sd.author as sd_author, sd.filename as sd_filename, sd.filesize as sd_filesize,
                sd.page_count as sd_page_count, sd.status as sd_status, sd.status_at as sd_status_at,
                sd.book_id as sd_book_id,
                b.id as b_id, b.title as b_title, b.authors as b_authors, b.file_name as b_filename,
                b.file_size as b_filesize, b.page_count as b_page_count, b.series as b_series,
                b.series_index as b_series_position, b.is_completed as b_is_completed, b.completed_at as b_completed_at
         FROM sync_documents sd
         LEFT JOIN books b ON sd.book_id = b.id
         WHERE sd.user_id = ?
           AND NOT EXISTS (
             SELECT 1 FROM sync_progress sp
             WHERE sp.user_id = sd.user_id AND lower(sp.document_md5) = lower(sd.document_md5)
           )`
      )
      .all(user.id) as Array<Record<string, unknown>>;

    const aliasRows = db
      .prepare(
        'SELECT alias_document_md5, primary_document_md5 FROM sync_document_aliases WHERE user_id = ?'
      )
      .all(user.id) as Array<{alias_document_md5: string; primary_document_md5: string}>;

    const aliasesByPrimary = new Map<string, string[]>();
    for (const a of aliasRows) {
      const key = a.primary_document_md5.toLowerCase();
      const list = aliasesByPrimary.get(key) || [];
      list.push(a.alias_document_md5);
      aliasesByPrimary.set(key, list);
    }

    const combined = [...progressRows, ...docOnlyRows].map((r) => {
      const doc = String(r.document || '');
      const percentage = Number(r.percentage || 0);
      const timestamp = Number(r.timestamp || 0);
      const bookId = (r.b_id || r.sp_book_id || r.sd_book_id || null) as string | null;
      const title =
        (typeof r.sd_title === 'string' && r.sd_title.trim() ? r.sd_title : null) ||
        (typeof r.b_title === 'string' && r.b_title.trim() ? r.b_title : null);
      const author =
        (typeof r.sd_author === 'string' && r.sd_author.trim() ? r.sd_author : null) ||
        (typeof r.b_authors === 'string' && r.b_authors.trim() ? r.b_authors : null);
      const filename =
        (typeof r.sd_filename === 'string' && r.sd_filename.trim() ? r.sd_filename : null) ||
        (typeof r.b_filename === 'string' && r.b_filename.trim() ? r.b_filename : null);
      const filesize = Number(r.sd_filesize || r.b_filesize || 0) || null;
      const pageCount = Number(r.sd_page_count || r.b_page_count || 0) || null;
      const manualStatus = typeof r.sd_status === 'string' ? r.sd_status : null;
      const isCompleted = Number(r.b_is_completed || 0) === 1;
      const status =
        manualStatus || (isCompleted || percentage >= 0.99 ? 'finished' : 'reading');
      const statusAt = Number(r.sd_status_at || r.b_completed_at || timestamp) || timestamp;
      const aliases = aliasesByPrimary.get(doc.toLowerCase()) || [];

      return {
        document: doc,
        progress: String(r.progress || ''),
        percentage,
        device: String(r.device || ''),
        device_id: String(r.device_id || ''),
        timestamp,
        book_id: bookId,
        title,
        author,
        authors: author,
        filename,
        filesize,
        page_count: pageCount,
        series: typeof r.b_series === 'string' ? r.b_series : null,
        series_position: r.b_series_position ?? null,
        status,
        status_at: statusAt,
        aliases,
      };
    });

    combined.sort((a, b) => b.timestamp - a.timestamp || a.document.localeCompare(b.document));
    const pageItems = combined.slice(offset, offset + limit);
    const hasMore = offset + pageItems.length < combined.length;

    res.json({
      items: pageItems,
      ...(hasMore ? {next: String(offset + pageItems.length)} : {}),
    });
  });

  router.delete('/api/v1/progress/:document', (req: Request, res: Response) => {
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
    const targetDoc = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;

    const aliasRows = db
      .prepare(
        'SELECT alias_document_md5 FROM sync_document_aliases WHERE user_id = ? AND lower(primary_document_md5) = lower(?)'
      )
      .all(user.id, targetDoc) as Array<{alias_document_md5: string}>;

    const docsToDelete = Array.from(
      new Set([rawDoc, targetDoc, ...aliasRows.map((a) => a.alias_document_md5)].filter(Boolean))
    );

    let totalDeleted = 0;
    const tx = db.transaction(() => {
      for (const doc of docsToDelete) {
        totalDeleted += db
          .prepare('DELETE FROM sync_progress WHERE user_id = ? AND lower(document_md5) = lower(?)')
          .run(user.id, doc).changes;
        totalDeleted += db
          .prepare('DELETE FROM sync_documents WHERE user_id = ? AND lower(document_md5) = lower(?)')
          .run(user.id, doc).changes;
        totalDeleted += db
          .prepare(
            'DELETE FROM sync_document_aliases WHERE user_id = ? AND (lower(alias_document_md5) = lower(?) OR lower(primary_document_md5) = lower(?))'
          )
          .run(user.id, doc, doc).changes;
        totalDeleted += db
          .prepare(
            'DELETE FROM crosspoint_clippings WHERE user_id = ? AND lower(document_md5) = lower(?)'
          )
          .run(user.id, doc).changes;
        totalDeleted += db
          .prepare(
            'DELETE FROM crosspoint_bookmarks WHERE user_id = ? AND lower(document_md5) = lower(?)'
          )
          .run(user.id, doc).changes;
        totalDeleted += db
          .prepare(
            'DELETE FROM crosspoint_book_stats WHERE user_id = ? AND lower(document_md5) = lower(?)'
          )
          .run(user.id, doc).changes;
        totalDeleted += db
          .prepare('DELETE FROM reading_sessions WHERE user_id = ? AND lower(document_md5) = lower(?)')
          .run(user.id, doc).changes;
        totalDeleted += db
          .prepare('DELETE FROM kosync_activity WHERE user_id = ? AND lower(document_md5) = lower(?)')
          .run(user.id, doc).changes;
      }
    });

    tx();
    if (totalDeleted === 0) {
      res.status(404).json({message: 'Document not found'});
      return;
    }

    res.json({ok: true, deleted: true, document: rawDoc});
  });

  // =========================================================================
  // CrossSync / CrossPoint Document Metadata, Status, Reading Dates & Merge
  // =========================================================================

  router.put('/api/v1/documents', handlePutDocuments);
  router.post('/api/v1/documents', handlePutDocuments);

  router.put('/api/v1/documents/:document/status', handlePutDocumentStatus);
  router.post('/api/v1/documents/:document/status', handlePutDocumentStatus);

  router.put('/api/v1/documents/:document/dates', handlePutDocumentDates);
  router.post('/api/v1/documents/:document/dates', handlePutDocumentDates);

  router.post('/api/v1/documents/merge', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const sourceRaw = String(req.body?.document || '').trim();
    const intoRaw = String(req.body?.into || '').trim();
    const mergeStats = req.body?.stats !== false;

    if (!sourceRaw || !intoRaw) {
      res.status(400).json({message: 'Both document and into are required'});
      return;
    }

    const sourceDoc = resolveCanonicalDocument(user.id, sourceRaw) || sourceRaw;
    const targetDoc = resolveCanonicalDocument(user.id, intoRaw) || intoRaw;
    if (sourceDoc.toLowerCase() === targetDoc.toLowerCase()) {
      res.status(400).json({message: 'Cannot merge a document into itself'});
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const tx = db.transaction(() => {
      // Point alias(es) to targetDoc and flatten chains
      db.prepare(
        `INSERT INTO sync_document_aliases (user_id, alias_document_md5, primary_document_md5, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, alias_document_md5) DO UPDATE SET primary_document_md5 = excluded.primary_document_md5`
      ).run(user.id, sourceDoc, targetDoc, nowSec);
      if (sourceRaw.toLowerCase() !== sourceDoc.toLowerCase()) {
        db.prepare(
          `INSERT INTO sync_document_aliases (user_id, alias_document_md5, primary_document_md5, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, alias_document_md5) DO UPDATE SET primary_document_md5 = excluded.primary_document_md5`
        ).run(user.id, sourceRaw, targetDoc, nowSec);
      }
      db.prepare(
        'UPDATE sync_document_aliases SET primary_document_md5 = ? WHERE user_id = ? AND lower(primary_document_md5) = lower(?)'
      ).run(targetDoc, user.id, sourceDoc);

      // Merge sync_progress keeping farthest-along position
      const srcProg = db
        .prepare('SELECT * FROM sync_progress WHERE user_id = ? AND lower(document_md5) = lower(?)')
        .get(user.id, sourceDoc) as Record<string, unknown> | undefined;
      const dstProg = db
        .prepare('SELECT * FROM sync_progress WHERE user_id = ? AND lower(document_md5) = lower(?)')
        .get(user.id, targetDoc) as Record<string, unknown> | undefined;

      if (srcProg) {
        if (!dstProg) {
          db.prepare('UPDATE sync_progress SET document_md5 = ? WHERE id = ?').run(
            targetDoc,
            srcProg.id
          );
        } else {
          const srcPct = Number(srcProg.percentage || 0);
          const dstPct = Number(dstProg.percentage || 0);
          const srcTs = Number(srcProg.updated_at || 0);
          const dstTs = Number(dstProg.updated_at || 0);
          if (srcPct > dstPct || (srcPct === dstPct && srcTs > dstTs)) {
            db.prepare(
              `UPDATE sync_progress
               SET progress = ?, percentage = ?, position_json = COALESCE(?, position_json),
                   device = ?, device_id = ?, updated_at = ?, book_id = COALESCE(book_id, ?)
               WHERE id = ?`
            ).run(
              srcProg.progress,
              srcProg.percentage,
              srcProg.position_json ?? null,
              srcProg.device,
              srcProg.device_id,
              srcProg.updated_at,
              srcProg.book_id ?? null,
              dstProg.id
            );
          }
          db.prepare('DELETE FROM sync_progress WHERE id = ?').run(srcProg.id);
        }
      }

      // Merge sync_documents metadata (keep target metadata when present, fill missing fields from source)
      const srcDoc = db
        .prepare('SELECT * FROM sync_documents WHERE user_id = ? AND lower(document_md5) = lower(?)')
        .get(user.id, sourceDoc) as Record<string, unknown> | undefined;
      if (srcDoc) {
        upsertSyncDocumentRecord({
          userId: user.id,
          documentMd5: targetDoc,
          nowSec,
        });
        db.prepare(
          `UPDATE sync_documents
           SET book_id = COALESCE(book_id, ?),
               title = COALESCE(NULLIF(title, ''), ?),
               author = COALESCE(NULLIF(author, ''), ?),
               filename = COALESCE(NULLIF(filename, ''), ?),
               filesize = COALESCE(filesize, ?),
               page_count = COALESCE(page_count, ?),
               status = COALESCE(status, ?),
               status_at = COALESCE(status_at, ?),
               start_date = COALESCE(start_date, ?),
               started_at = COALESCE(started_at, ?),
               finished_date = COALESCE(finished_date, ?),
               finished_at = COALESCE(finished_at, ?)
           WHERE user_id = ? AND lower(document_md5) = lower(?)`
        ).run(
          srcDoc.book_id ?? null,
          srcDoc.title ?? null,
          srcDoc.author ?? null,
          srcDoc.filename ?? null,
          srcDoc.filesize ?? null,
          srcDoc.page_count ?? null,
          srcDoc.status ?? null,
          srcDoc.status_at ?? null,
          srcDoc.start_date ?? null,
          srcDoc.started_at ?? null,
          srcDoc.finished_date ?? null,
          srcDoc.finished_at ?? null,
          user.id,
          targetDoc
        );
        db.prepare(
          'DELETE FROM sync_documents WHERE user_id = ? AND lower(document_md5) = lower(?)'
        ).run(user.id, sourceDoc);
      }

      const targetBookRow = db
        .prepare(
          `SELECT COALESCE(
             (SELECT book_id FROM sync_documents WHERE user_id = ? AND lower(document_md5) = lower(?)),
             (SELECT book_id FROM sync_progress WHERE user_id = ? AND lower(document_md5) = lower(?))
           ) as book_id`
        )
        .get(user.id, targetDoc, user.id, targetDoc) as {book_id: string | null} | undefined;
      if (targetBookRow?.book_id) {
        registerBookDocumentAlias(sourceDoc, targetBookRow.book_id, 'merge');
      }

      // Move clippings & bookmarks without failing on duplicate ids
      db.prepare(
        `UPDATE OR IGNORE crosspoint_clippings
         SET document_md5 = ?, book_id = COALESCE(book_id, ?)
         WHERE user_id = ? AND lower(document_md5) = lower(?)`
      ).run(targetDoc, targetBookRow?.book_id || null, user.id, sourceDoc);
      db.prepare(
        'DELETE FROM crosspoint_clippings WHERE user_id = ? AND lower(document_md5) = lower(?)'
      ).run(user.id, sourceDoc);

      db.prepare(
        `UPDATE OR IGNORE crosspoint_bookmarks
         SET document_md5 = ?, book_id = COALESCE(book_id, ?)
         WHERE user_id = ? AND lower(document_md5) = lower(?)`
      ).run(targetDoc, targetBookRow?.book_id || null, user.id, sourceDoc);
      db.prepare(
        'DELETE FROM crosspoint_bookmarks WHERE user_id = ? AND lower(document_md5) = lower(?)'
      ).run(user.id, sourceDoc);

      if (mergeStats) {
        db.prepare(
          `UPDATE reading_sessions
           SET document_md5 = ?, book_id = COALESCE(book_id, ?)
           WHERE user_id = ? AND lower(document_md5) = lower(?)`
        ).run(targetDoc, targetBookRow?.book_id || null, user.id, sourceDoc);

        const srcStats = db
          .prepare(
            'SELECT * FROM crosspoint_book_stats WHERE user_id = ? AND lower(document_md5) = lower(?)'
          )
          .all(user.id, sourceDoc) as Array<Record<string, unknown>>;

        for (const st of srcStats) {
          const existingDst = db
            .prepare(
              'SELECT * FROM crosspoint_book_stats WHERE user_id = ? AND device_id = ? AND counter_id = ? AND lower(document_md5) = lower(?)'
            )
            .get(user.id, st.device_id, st.counter_id, targetDoc) as
            | Record<string, unknown>
            | undefined;

          if (!existingDst) {
            db.prepare('UPDATE crosspoint_book_stats SET document_md5 = ? WHERE id = ?').run(
              targetDoc,
              st.id
            );
          } else {
            db.prepare(
              `UPDATE crosspoint_book_stats
               SET sessions = sessions + ?,
                   seconds = seconds + ?,
                   pages = pages + ?,
                   completed = MAX(completed, ?),
                   start_date = CASE
                     WHEN start_date IS NULL OR start_date = 0 THEN ?
                     WHEN ? IS NULL OR ? = 0 THEN start_date
                     ELSE MIN(start_date, ?)
                   END,
                   finished_date = MAX(COALESCE(finished_date, 0), COALESCE(?, 0)),
                   updated_at = MAX(updated_at, ?)
               WHERE id = ?`
            ).run(
              Number(st.sessions || 0),
              Number(st.seconds || 0),
              Number(st.pages || 0),
              Number(st.completed || 0),
              st.start_date ?? null,
              st.start_date ?? null,
              st.start_date ?? null,
              st.start_date ?? null,
              st.finished_date ?? null,
              Number(st.updated_at || nowSec),
              existingDst.id
            );
            db.prepare('DELETE FROM crosspoint_book_stats WHERE id = ?').run(st.id);
          }
        }
      }

      db.prepare('DELETE FROM kosync_activity WHERE user_id = ? AND lower(document_md5) = lower(?)').run(
        user.id,
        sourceDoc
      );
    });

    tx();
    res.json({ok: true, document: sourceRaw, into: targetDoc});
  });

  router.delete('/api/v1/documents/merge/:alias', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const alias = String(req.params.alias || '').trim();
    if (!alias) {
      res.status(400).json({message: 'Missing alias identifier'});
      return;
    }

    const result = db
      .prepare(
        'DELETE FROM sync_document_aliases WHERE user_id = ? AND lower(alias_document_md5) = lower(?)'
      )
      .run(user.id, alias);

    if (result.changes === 0) {
      res.status(404).json({message: 'Alias not found'});
      return;
    }

    res.json({ok: true, deleted: true, alias});
  });

  // =========================================================================
  // CrossPoint 2.0 Extended Statistics API (/api/v1/stats/*)
  // =========================================================================

  // 1. Measured reading session checkpoints (`PUT /api/v1/stats/sessions`)

  router.put('/api/v1/stats/sessions', handlePutCrosspointSessions);
  router.post('/api/v1/stats/sessions', handlePutCrosspointSessions);
  router.put('/stats/sessions', handlePutCrosspointSessions);
  router.post('/stats/sessions', handlePutCrosspointSessions);

  // 2. Per-book CrossPoint 2.0 v5 stats (`PUT /api/v1/stats/books` & `PUT /api/v1/stats/counters/books`)

  router.put('/api/v1/stats/books', handlePutCrosspointBooksStats);
  router.post('/api/v1/stats/books', handlePutCrosspointBooksStats);
  router.put('/api/v1/stats/counters/books', handlePutCrosspointBooksStats);
  router.post('/api/v1/stats/counters/books', handlePutCrosspointBooksStats);

  // 3. Global & reset-aware CrossPoint 2.0 stats (`PUT /api/v1/stats/global` & `PUT /api/v1/stats/counters/global`)

  router.put('/api/v1/stats/global', handlePutCrosspointGlobalStats);
  router.post('/api/v1/stats/global', handlePutCrosspointGlobalStats);
  router.put('/api/v1/stats/counters/global', handlePutCrosspointGlobalStats);
  router.post('/api/v1/stats/counters/global', handlePutCrosspointGlobalStats);

  // 3b. CrossPoint Sync KOReader Plugin stats (`POST` & `PUT /api/v1/stats/koreader`)

  router.post('/api/v1/stats/koreader', handlePostKoreaderStats);
  router.put('/api/v1/stats/koreader', handlePostKoreaderStats);
  router.post('/stats/koreader', handlePostKoreaderStats);
  router.put('/stats/koreader', handlePostKoreaderStats);

  // 4. Stats queries (`GET /api/v1/stats/summary`, `global`, `books`, `export`)
  router.get('/api/v1/stats/summary', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const sessionTotals = db
      .prepare(
        `SELECT COUNT(*) as sessions,
                COALESCE(SUM(duration_seconds), 0) as total_seconds,
                COALESCE(SUM(pages_read), 0) as total_pages
         FROM reading_sessions
         WHERE user_id = ?`
      )
      .get(user.id) as {sessions: number; total_seconds: number; total_pages: number};

    const rawCpGlobals = db
      .prepare('SELECT * FROM crosspoint_global_stats WHERE user_id = ? ORDER BY seconds DESC, updated_at DESC')
      .all(user.id) as Array<{
      device_id: string;
      device_name: string;
      sessions: number;
      seconds: number;
      pages: number;
      completed: number;
      streak: number;
      tod_json: string;
      dow_json: string;
      daily_json: string;
    }>;

    const cpByDev = new Map<string, (typeof rawCpGlobals)[number]>();
    for (const g of rawCpGlobals) {
      const key = (g.device_id || g.device_name || '').toLowerCase();
      if (!cpByDev.has(key)) cpByDev.set(key, g);
    }
    const cpGlobals = Array.from(cpByDev.values());

    const tod = [0, 0, 0, 0];
    const dow = [0, 0, 0, 0, 0, 0, 0];
    let cpSessions = 0;
    let cpSeconds = 0;
    let cpPages = 0;
    let completed = 0;
    let maxStreak = 0;

    for (const g of cpGlobals) {
      cpSessions += g.sessions;
      cpSeconds += g.seconds;
      cpPages += g.pages;
      completed += g.completed;
      maxStreak = Math.max(maxStreak, g.streak);
      try {
        const gTod = JSON.parse(g.tod_json) as number[];
        for (let i = 0; i < 4; i++) tod[i] += Number(gTod[i] || 0);
      } catch {
        // Ignore
      }
      try {
        const gDow = JSON.parse(g.dow_json) as number[];
        for (let i = 0; i < 7; i++) dow[i] += Number(gDow[i] || 0);
      } catch {
        // Ignore
      }
    }

    const dailyMap = new Map<string, number>();
    const dailyRows = db
      .prepare(
        `SELECT date(started_at, 'unixepoch', 'localtime') as date,
                COALESCE(SUM(duration_seconds), 0) as seconds
         FROM reading_sessions
         WHERE user_id = ?
         GROUP BY date
         ORDER BY date ASC`
      )
      .all(user.id) as Array<{date: string; seconds: number}>;
    for (const d of dailyRows) {
      dailyMap.set(d.date, d.seconds);
    }
    for (const g of cpGlobals) {
      try {
        const parsed = JSON.parse(g.daily_json) as Record<string, number>;
        for (const [dateStr, secs] of Object.entries(parsed)) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && secs > 0) {
            dailyMap.set(dateStr, Math.max(dailyMap.get(dateStr) || 0, Math.round(secs)));
          }
        }
      } catch {
        // Ignore malformed daily_json
      }
    }

    const daily = [...dailyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, seconds]) => ({
        date,
        seconds,
        minutes: Number((seconds / 60).toFixed(1)),
      }));

    const streakPayload = computeReadingStreakPayload(user.id, 0);
    const totalSeconds = Math.max(sessionTotals.total_seconds, cpSeconds);
    const totalPages = Math.max(sessionTotals.total_pages, cpPages);
    const sessions = Math.max(sessionTotals.sessions, cpSessions);

    res.json({
      ok: true,
      counter_ids: 1,
      sessions,
      total_seconds: totalSeconds,
      seconds: totalSeconds,
      total_pages: totalPages,
      pages: totalPages,
      completed,
      streak: Math.max(maxStreak, streakPayload.streak),
      current_streak: streakPayload.current_streak,
      anchor_day: streakPayload.anchor_day,
      history_b64: streakPayload.history_b64,
      tod,
      dow,
      daily,
    });
  });

  router.get('/api/v1/stats/activity', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const rawTz = Number(req.query.tz ?? 0);
    const tzOffsetMinutes = Number.isFinite(rawTz) && Math.abs(rawTz) <= 14 * 60 ? rawTz : 0;

    const streakPayload = computeReadingStreakPayload(user.id, tzOffsetMinutes);
    const readingDaysSet = new Set<string>(streakPayload.activeDayKeys);

    const dayAgg = new Map<string, {pages: number; syncs: number; seconds: number}>();
    const sessionDayRows = db
      .prepare(
        `SELECT date(started_at - (? * 60), 'unixepoch') as day,
                COALESCE(SUM(pages_read), 0) as pages,
                COUNT(*) as syncs,
                COALESCE(SUM(duration_seconds), 0) as seconds
         FROM reading_sessions
         WHERE user_id = ? AND duration_seconds > 0
         GROUP BY day`
      )
      .all(tzOffsetMinutes, user.id) as Array<{
      day: string;
      pages: number;
      syncs: number;
      seconds: number;
    }>;

    for (const r of sessionDayRows) {
      if (!r.day) continue;
      readingDaysSet.add(r.day);
      dayAgg.set(r.day, {
        pages: Number(r.pages || 0),
        syncs: Number(r.syncs || 0),
        seconds: Number(r.seconds || 0),
      });
    }

    const progDayRows = db
      .prepare(
        `SELECT date(updated_at - (? * 60), 'unixepoch') as day, COUNT(*) as cnt
         FROM sync_progress
         WHERE user_id = ? AND updated_at > 0
         GROUP BY day`
      )
      .all(tzOffsetMinutes, user.id) as Array<{day: string; cnt: number}>;
    for (const r of progDayRows) {
      if (!r.day) continue;
      const cur = dayAgg.get(r.day) || {pages: 0, syncs: 0, seconds: 0};
      cur.syncs = Math.max(cur.syncs, Number(r.cnt || 0));
      dayAgg.set(r.day, cur);
    }

    const days = [...dayAgg.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, val]) => ({
        day,
        pages: val.pages,
        syncs: val.syncs,
        seconds: val.seconds,
      }));

    // Per-book activity summary for CrossPoint Library stats & Start-date fix preview
    const docStatsMap = new Map<
      string,
      {
        document: string;
        pages_read: number;
        page_count: number | null;
        completed: boolean;
        started_at: number | null;
        finished_at: number | null;
      }
    >();

    const ensureEntry = (docRaw: string) => {
      const canonical = resolveCanonicalDocument(user.id, docRaw) || docRaw;
      const key = canonical.toLowerCase();
      let entry = docStatsMap.get(key);
      if (!entry) {
        entry = {
          document: canonical,
          pages_read: 0,
          page_count: null,
          completed: false,
          started_at: null,
          finished_at: null,
        };
        docStatsMap.set(key, entry);
      }
      return entry;
    };

    const sessionBookRows = db
      .prepare(
        `SELECT rs.document_md5 as document,
                COALESCE(SUM(rs.pages_read), 0) as pages_read,
                MIN(rs.started_at) as min_started_at,
                MAX(rs.ended_at) as max_ended_at,
                MAX(b.page_count) as book_page_count,
                MAX(b.is_completed) as book_completed,
                MAX(b.completed_at) as book_completed_at
         FROM reading_sessions rs
         LEFT JOIN books b ON rs.book_id = b.id
         WHERE rs.user_id = ? AND rs.document_md5 IS NOT NULL AND rs.document_md5 != ''
         GROUP BY lower(rs.document_md5)`
      )
      .all(user.id) as Array<{
      document: string;
      pages_read: number;
      min_started_at: number | null;
      max_ended_at: number | null;
      book_page_count: number | null;
      book_completed: number | null;
      book_completed_at: number | null;
    }>;

    for (const r of sessionBookRows) {
      const entry = ensureEntry(r.document);
      entry.pages_read += Number(r.pages_read || 0);
      if (r.book_page_count && r.book_page_count > 0) {
        entry.page_count = Math.max(entry.page_count || 0, r.book_page_count);
      }
      if (r.min_started_at && r.min_started_at > 0) {
        entry.started_at =
          entry.started_at !== null
            ? Math.min(entry.started_at, r.min_started_at)
            : r.min_started_at;
      }
      if (r.book_completed) {
        entry.completed = true;
        if (r.book_completed_at) {
          entry.finished_at = entry.finished_at ?? r.book_completed_at;
        }
      }
    }

    const cpBookRows = db
      .prepare(
        `SELECT cbs.document_md5 as document,
                COALESCE(SUM(cbs.pages), 0) as pages_read,
                MAX(cbs.completed) as completed,
                MIN(NULLIF(cbs.start_date, 0)) as start_date,
                MAX(NULLIF(cbs.finished_date, 0)) as finished_date,
                MAX(b.page_count) as book_page_count
         FROM crosspoint_book_stats cbs
         LEFT JOIN books b ON cbs.book_id = b.id
         WHERE cbs.user_id = ?
         GROUP BY lower(cbs.document_md5)`
      )
      .all(user.id) as Array<{
      document: string;
      pages_read: number;
      completed: number;
      start_date: number | null;
      finished_date: number | null;
      book_page_count: number | null;
    }>;

    for (const r of cpBookRows) {
      const entry = ensureEntry(r.document);
      entry.pages_read = Math.max(entry.pages_read, Number(r.pages_read || 0));
      if (r.book_page_count && r.book_page_count > 0) {
        entry.page_count = Math.max(entry.page_count || 0, r.book_page_count);
      }
      if (r.start_date && r.start_date > 0) {
        entry.started_at =
          entry.started_at !== null ? Math.min(entry.started_at, r.start_date) : r.start_date;
      }
      if (r.completed > 0) entry.completed = true;
      if (r.finished_date && r.finished_date > 0) {
        entry.finished_at = Math.max(entry.finished_at || 0, r.finished_date);
      }
    }

    const progressBookRows = db
      .prepare(
        `SELECT sp.document_md5 as document, sp.percentage, sp.updated_at,
                b.page_count as book_page_count, b.is_completed as book_completed, b.completed_at as book_completed_at
         FROM sync_progress sp
         LEFT JOIN books b ON sp.book_id = b.id
         WHERE sp.user_id = ?`
      )
      .all(user.id) as Array<{
      document: string;
      percentage: number;
      updated_at: number;
      book_page_count: number | null;
      book_completed: number | null;
      book_completed_at: number | null;
    }>;

    for (const r of progressBookRows) {
      const entry = ensureEntry(r.document);
      if (r.book_page_count && r.book_page_count > 0) {
        entry.page_count = Math.max(entry.page_count || 0, r.book_page_count);
      }
      if (r.updated_at > 0) {
        entry.started_at =
          entry.started_at !== null ? Math.min(entry.started_at, r.updated_at) : r.updated_at;
      }
      if (r.book_completed || r.percentage >= 0.99) {
        entry.completed = true;
        entry.finished_at = entry.finished_at ?? r.book_completed_at ?? r.updated_at ?? null;
      }
    }

    // Explicit sync_documents status and dates always win
    const syncDocRows = db
      .prepare(
        `SELECT sd.document_md5 as document, sd.page_count, sd.status, sd.status_at,
                sd.started_at, sd.finished_at, b.page_count as book_page_count
         FROM sync_documents sd
         LEFT JOIN books b ON sd.book_id = b.id
         WHERE sd.user_id = ?`
      )
      .all(user.id) as Array<{
      document: string;
      page_count: number | null;
      status: string | null;
      status_at: number | null;
      started_at: number | null;
      finished_at: number | null;
      book_page_count: number | null;
    }>;

    for (const r of syncDocRows) {
      const entry = ensureEntry(r.document);
      const pc = r.page_count || r.book_page_count || null;
      if (pc && pc > 0) {
        entry.page_count = Math.max(entry.page_count || 0, pc);
      }
      if (r.started_at !== null) {
        entry.started_at = r.started_at;
      }
      if (r.finished_at !== null) {
        entry.finished_at = r.finished_at;
        entry.completed = true;
      } else if (r.status === 'finished') {
        entry.completed = true;
        entry.finished_at = entry.finished_at ?? r.status_at ?? null;
      } else if (r.status !== null) {
        entry.completed = false;
        entry.finished_at = null;
      }
    }

    const books = [...docStatsMap.values()].map((b) => {
      let daysToFinish: number | null = null;
      if (b.started_at && b.finished_at && b.finished_at >= b.started_at) {
        const startDay = formatDayKey(b.started_at, tzOffsetMinutes);
        const finishDay = formatDayKey(b.finished_at, tzOffsetMinutes);
        const diffDays = Math.round(
          (Date.parse(`${finishDay}T00:00:00Z`) - Date.parse(`${startDay}T00:00:00Z`)) / 86400000
        );
        daysToFinish = Math.max(1, diffDays + 1);
      }
      return {
        document: b.document,
        pages_read: b.pages_read,
        page_count: b.page_count,
        completed: b.completed,
        started_at: b.started_at,
        finished_at: b.finished_at,
        days_to_finish: daysToFinish,
      };
    });

    res.json({
      ok: true,
      reading_days: [...readingDaysSet].sort(),
      days,
      books,
    });
  });

  router.get('/api/v1/stats/global', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const devices = db
      .prepare('SELECT * FROM crosspoint_global_stats WHERE user_id = ? ORDER BY updated_at DESC')
      .all(user.id);

    const daily = db
      .prepare(
        `SELECT date(started_at, 'unixepoch', 'localtime') as date,
                COALESCE(SUM(duration_seconds), 0) as seconds
         FROM reading_sessions
         WHERE user_id = ?
         GROUP BY date
         ORDER BY date ASC`
      )
      .all(user.id);

    res.json({ok: true, devices, stats: {daily}});
  });

  router.get('/api/v1/stats/books', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 100));
    const rows = db
      .prepare(
        `SELECT cbs.*, b.title, b.authors, b.file_name, b.language
         FROM crosspoint_book_stats cbs
         LEFT JOIN books b ON cbs.book_id = b.id
         WHERE cbs.user_id = ?
         ORDER BY cbs.updated_at DESC
         LIMIT ?`
      )
      .all(user.id, limit);

    res.json({ok: true, items: rows});
  });

  router.get('/api/v1/stats/books/:document', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const doc = String(req.params.document || '').trim();
    const rows = db
      .prepare(
        `SELECT * FROM crosspoint_book_stats
         WHERE user_id = ? AND lower(document_md5) = lower(?)
         ORDER BY updated_at DESC`
      )
      .all(user.id, doc) as Array<{
      sessions: number;
      seconds: number;
      pages: number;
      completed: number;
    }>;

    const aggregate = rows.reduce(
      (acc, r) => ({
        sessions: acc.sessions + r.sessions,
        seconds: acc.seconds + r.seconds,
        pages: acc.pages + r.pages,
        completed: acc.completed || r.completed > 0,
      }),
      {sessions: 0, seconds: 0, pages: 0, completed: false}
    );

    res.json({ok: true, document: doc, devices: rows, aggregate});
  });

  router.get('/api/v1/stats/books/:document/activity', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const doc = String(req.params.document || '').trim();
    const sessions = db
      .prepare(
        `SELECT * FROM reading_sessions
         WHERE user_id = ? AND lower(document_md5) = lower(?)
         ORDER BY started_at DESC`
      )
      .all(user.id, doc);

    res.json({ok: true, document: doc, sessions});
  });

  // 4b. CrossPoint 2.0 reading calendar streak bitset (`GET /api/v1/stats/streak`)
  router.get('/api/v1/stats/streak', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const rawTz = Number(req.query.tz ?? 0);
    const tzOffsetMinutes = Number.isFinite(rawTz) && Math.abs(rawTz) <= 14 * 60 ? rawTz : 0;
    const payload = computeReadingStreakPayload(user.id, tzOffsetMinutes);

    res.json({
      v: payload.v,
      anchor_day: payload.anchor_day,
      streak: payload.streak,
      current_streak: payload.current_streak,
      history_b64: payload.history_b64,
    });
  });

  // 5. CrossPoint 2.0 clippings sync (`GET` + `PUT /api/v1/clippings/:document`)
  router.get('/api/v1/clippings/:document', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const rawDoc = String(req.params.document || '').trim();
    const doc = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;
    const nowSec = Math.floor(Date.now() / 1000);
    const cursorRaw = Number(req.query.cursor ?? 0);
    const cursor = Number.isFinite(cursorRaw) && cursorRaw > 0 ? Math.floor(cursorRaw) : 0;
    const limitRaw = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : 50;
    const formatReader = req.query.format === 'reader';

    const rows = db
      .prepare(
        `SELECT clipping_id, revision, spine_index, start_page, end_page, page_count,
                start_word, end_word, word_count, paragraph_index, chapter, text, note,
                deleted, created_at, updated_at, layout_signature, start_offset, end_offset
         FROM crosspoint_clippings
         WHERE user_id = ? AND lower(document_md5) = lower(?) AND revision > ?
         ORDER BY revision ASC
         LIMIT ?`
      )
      .all(user.id, doc, cursor, limit + 1) as Array<{
      clipping_id: string;
      revision: number;
      spine_index: number;
      start_page: number;
      end_page: number;
      page_count: number;
      start_word: number;
      end_word: number;
      word_count: number;
      paragraph_index: number | null;
      chapter: string | null;
      text: string;
      note: string | null;
      deleted: number;
      created_at: number;
      updated_at: number;
      layout_signature: string | null;
      start_offset: number | null;
      end_offset: number | null;
    }>;

    const more = rows.length > limit;
    const items = more ? rows.slice(0, limit) : rows;
    const nextCursor = items.length > 0 ? items[items.length - 1].revision : cursor;

    res.json({
      document: doc,
      sync_version: 2,
      cursor: nextCursor,
      until: more ? items[items.length - 1].updated_at : nowSec,
      more,
      items: items.map((r) => ({
        id: r.clipping_id,
        revision: r.revision,
        spine: r.spine_index,
        start_page: r.start_page,
        end_page: r.end_page,
        pages: Math.max(1, r.page_count),
        start_word: r.start_word,
        end_word: r.end_word,
        words: r.word_count,
        para: r.paragraph_index,
        chapter: r.chapter || '',
        text: r.text,
        ...(formatReader ? {} : {note: r.note}),
        created_at: r.created_at,
        deleted: r.deleted ? 1 : 0,
        updated_at: r.updated_at,
        layout_signature: r.layout_signature,
        start_offset: r.start_offset,
        end_offset: r.end_offset,
      })),
    });
  });

  router.put('/api/v1/clippings/:document', handlePutClippings);
  router.post('/api/v1/clippings/:document', handlePutClippings);
  router.put('/api/v1/clippings', handlePutClippings);
  router.post('/api/v1/clippings', handlePutClippings);

  // 5b. CrossPoint 2.0 & crosspoint.koplugin Bookmarks Sync (`GET` / `PUT` / `POST /api/v1/bookmarks/:document`)
  router.get('/api/v1/bookmarks/:document', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const rawDoc = String(req.params.document || '').trim();
    const doc = resolveCanonicalDocument(user.id, rawDoc) || rawDoc;
    const nowSec = Math.floor(Date.now() / 1000);
    const cursorRaw = Number(req.query.cursor ?? 0);
    const cursor = Number.isFinite(cursorRaw) && cursorRaw > 0 ? Math.floor(cursorRaw) : 0;
    const limitRaw = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : 50;

    const rows = db
      .prepare(
        `SELECT bookmark_id, revision, xpath, percentage, summary, deleted, created_at, updated_at
         FROM crosspoint_bookmarks
         WHERE user_id = ? AND lower(document_md5) = lower(?) AND revision > ?
         ORDER BY revision ASC
         LIMIT ?`
      )
      .all(user.id, doc, cursor, limit + 1) as Array<{
      bookmark_id: string;
      revision: number;
      xpath: string;
      percentage: number;
      summary: string;
      deleted: number;
      created_at: number;
      updated_at: number;
    }>;

    const more = rows.length > limit;
    const items = more ? rows.slice(0, limit) : rows;
    const nextCursor = items.length > 0 ? items[items.length - 1].revision : cursor;

    res.json({
      document: doc,
      cursor: nextCursor,
      until: more ? items[items.length - 1].updated_at : nowSec,
      more,
      items: items.map((r) => ({
        id: r.bookmark_id,
        revision: r.revision,
        xpath: r.xpath,
        percentage: r.percentage,
        summary: r.summary,
        deleted: r.deleted ? 1 : 0,
        created_at: r.created_at,
        updated_at: r.updated_at,
      })),
    });
  });

  router.put('/api/v1/bookmarks/:document', handlePutBookmarks);
  router.post('/api/v1/bookmarks/:document', handlePutBookmarks);
  router.put('/api/v1/bookmarks', handlePutBookmarks);
  router.post('/api/v1/bookmarks', handlePutBookmarks);

  router.get('/api/v1/connectors', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }
    res.json({connectors: []});
  });

  // 6. Export sessions as CrossPoint reading_sessions.jsonl

  router.get('/api/v1/stats/sessions/export', handleExportSessionsJsonl);
  router.get('/stats/sessions/export', handleExportSessionsJsonl);

  router.get('/api/v1/stats/sessions/export-link', (req: Request, res: Response) => {
    const user = authenticateKosyncRequest(req);
    if (!user) {
      res.status(401).json({message: 'Unauthorized'});
      return;
    }

    const tz = Number(req.query.tz) || 0;
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    setSetting(`export_token_${token}`, JSON.stringify({userId: user.id, expiresAt}));

    const countRow = db
      .prepare('SELECT COUNT(*) as cnt FROM reading_sessions WHERE user_id = ?')
      .get(user.id) as {cnt: number};

    res.json({
      path: `/api/v1/stats/sessions/export?tz=${tz}&export_token=${token}`,
      sessions: countRow.cnt,
      estimated: 0,
    });
  });

  // Never let unknown CrossPoint/KOSync API paths fall through to the HTML SPA fallback
  router.use('/api/v1', (_req: Request, res: Response) => {
    res.status(404).json({code: 404, message: 'Not found'});
  });
  router.use('/syncs', (_req: Request, res: Response) => {
    res.status(404).json({code: 404, message: 'Not found'});
  });
  router.use('/users', (_req: Request, res: Response) => {
    res.status(404).json({code: 404, message: 'Not found'});
  });

  return router;
}
