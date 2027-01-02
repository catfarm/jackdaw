import crypto from 'crypto';
import {type Request, type Response} from 'express';
import {db} from '../../db.ts';
import {syncActiveCharacterForUser} from '../../gamification.ts';
import {inferDeviceType, resolveDeviceName, normalizePercentage, sanitizeNumberArray} from '../utils.ts';
import {authenticateKosyncRequest} from '../auth.ts';
import {resolveBookAndMetadataForSync} from '../booksMatching.ts';
import {reconcileInferredSessionsForMeasuredWindow} from '../syncRecords.ts';

export const handlePutCrosspointSessions = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const rawItems = Array.isArray(body.items)
    ? body.items
    : Array.isArray(body.sessions)
    ? body.sessions
    : body.document || body.doc
    ? [body]
    : [];

  if (rawItems.length === 0) {
    res.status(400).json({message: 'No reading sessions provided'});
    return;
  }

  const ua = String(req.header('user-agent') || '');
  const deviceId = String(body.device_id || '').trim().slice(0, 100);
  const hint = String(body.device_type || body.client || body.source || '').trim();
  const rawDevLabel = String(body.device_name || body.device || '').trim();
  const acceptHeader = String(req.header('accept') || '').toLowerCase();
  const fallbackHint =
    hint || (rawDevLabel ? '' : acceptHeader.includes('koreader') ? 'koreader' : 'xteink');
  const inferredDefault = inferDeviceType(rawDevLabel, deviceId, ua, fallbackHint);
  const deviceType = inferredDefault === 'web' ? 'xteink' : inferredDefault;
  const deviceName = resolveDeviceName(
    rawDevLabel || (deviceId ? `${deviceType === 'koreader' ? 'KOReader' : 'Xteink'} (${deviceId})` : undefined),
    deviceId,
    ua,
    deviceType
  );
  const nowSec = Math.floor(Date.now() / 1000);

  const upsertSession = db.prepare(`
    INSERT INTO reading_sessions (
      id, book_id, document_md5, user_id, device_name, device_type,
      started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
      source, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'crosspoint_sessions', ?)
    ON CONFLICT(dedupe_key) DO UPDATE SET
      ended_at = MAX(reading_sessions.ended_at, excluded.ended_at),
      duration_seconds = MAX(reading_sessions.duration_seconds, excluded.duration_seconds),
      pages_read = MAX(reading_sessions.pages_read, excluded.pages_read),
      progress_end = COALESCE(excluded.progress_end, reading_sessions.progress_end),
      book_id = COALESCE(reading_sessions.book_id, excluded.book_id)
  `);

  const acknowledgedIds: string[] = [];
  let acceptedCount = 0;

  const tx = db.transaction(() => {
    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;

      const rawDoc = String(item.document || item.doc || '').trim();
      const seconds = Math.round(
        Number(item.seconds ?? item.active_seconds ?? item.secs ?? item.duration_seconds ?? 0)
      );
      if (!Number.isFinite(seconds) || seconds < 1) continue;

      let startedRaw = Number(item.started_at ?? item.start ?? 0);
      if (startedRaw > 1e12) startedRaw = Math.round(startedRaw / 1000);
      let endedRaw = Number(item.ended_at ?? item.end ?? 0);
      if (endedRaw > 1e12) endedRaw = Math.round(endedRaw / 1000);

      const startedAt =
        Number.isFinite(startedRaw) && startedRaw >= 1577836800
          ? Math.min(nowSec + 300, Math.round(startedRaw))
          : Math.max(
              0,
              (Number.isFinite(endedRaw) && endedRaw >= 1577836800 ? Math.round(endedRaw) : nowSec) -
                seconds
            );
      const endedAt =
        Number.isFinite(endedRaw) && endedRaw >= startedAt
          ? Math.min(nowSec + 300, Math.round(endedRaw))
          : startedAt + seconds;

      const sessionId = String(item.session_id || `${startedAt}_${rawDoc || 'book'}`).trim().slice(0, 64);
      const title = typeof item.title === 'string' ? item.title : undefined;
      const {canonicalDoc, matched} = resolveBookAndMetadataForSync(
        user.id,
        rawDoc,
        title ? {title} : undefined
      );
      const doc = canonicalDoc || rawDoc;

      const pagesRead = Math.max(0, Math.round(Number(item.pages ?? item.pages_read ?? 0) || 0));
      const pStart = item.from !== undefined ? normalizePercentage(item.from) : null;
      const pEnd = item.to !== undefined ? normalizePercentage(item.to) : null;
      const dedupeKey = `cp_ses:${user.id}:${deviceId || deviceName}:${sessionId}`;

      reconcileInferredSessionsForMeasuredWindow({
        userId: user.id,
        bookId: matched?.id || null,
        documentMd5s: [doc, rawDoc],
        startedAt,
        endedAt,
      });

      upsertSession.run(
        `ses_${crypto.randomBytes(6).toString('hex')}`,
        matched?.id || null,
        doc || null,
        user.id,
        deviceName,
        deviceType,
        startedAt,
        endedAt,
        seconds,
        pagesRead,
        pStart,
        pEnd,
        dedupeKey
      );

      acknowledgedIds.push(sessionId);
      acceptedCount++;
    }
  });

  tx();

  if (acceptedCount > 0) {
    syncActiveCharacterForUser(user.id);
  }

  res.json({
    ok: true,
    until: nowSec,
    counter_ids: 1,
    accepted: acceptedCount,
    accepted_session_ids: acknowledgedIds,
    acknowledged_ids: acknowledgedIds,
  });
};

export const handlePutCrosspointBooksStats = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
  const ua = String(req.header('user-agent') || '');
  const deviceId = String(body.device_id || 'crosspoint').trim().slice(0, 100);
  const defaultCounterId = String(body.counter_id || 'default').trim().slice(0, 64) || 'default';
  const hint = String(body.device_type || body.client || body.source || '').trim();
  const rawDevLabel = body.device_name || body.device || '';
  let knownDeviceName = '';
  if (!String(rawDevLabel || '').trim() && deviceId) {
    const gRow = db
      .prepare(
        'SELECT device_name FROM crosspoint_global_stats WHERE user_id = ? AND device_id = ? ORDER BY updated_at DESC LIMIT 1'
      )
      .get(user.id, deviceId) as {device_name: string} | undefined;
    const pRow = !gRow?.device_name
      ? (db
          .prepare(
            "SELECT device FROM sync_progress WHERE user_id = ? AND device_id = ? AND device IS NOT NULL AND device != '' ORDER BY updated_at DESC LIMIT 1"
          )
          .get(user.id, deviceId) as {device: string} | undefined)
      : undefined;
    knownDeviceName = gRow?.device_name || pRow?.device || '';
  }
  const effectiveRawDev = String(rawDevLabel || knownDeviceName || '').trim();
  const acceptHeader = String(req.header('accept') || '').toLowerCase();
  const fallbackHint =
    hint || (effectiveRawDev ? '' : acceptHeader.includes('koreader') ? 'koreader' : 'xteink');
  const inferredDefault = inferDeviceType(effectiveRawDev, deviceId, ua, fallbackHint);
  const deviceType = inferredDefault === 'web' ? 'xteink' : inferredDefault;
  const deviceName = resolveDeviceName(
    effectiveRawDev || `${deviceType === 'koreader' ? 'KOReader' : 'Xteink'} (${deviceId})`,
    deviceId,
    ua,
    deviceType
  );
  const nowSec = Math.floor(Date.now() / 1000);
  let accepted = 0;

  const upsertBookTable = db.prepare(`
    INSERT INTO crosspoint_book_stats (
      id, user_id, device_id, counter_id, document_md5, book_id, device_name,
      sessions, seconds, pages, completed, avg_fwd, pace_n, eta,
      start_date, finished_date, tod_json, dow_json, daily_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, device_id, counter_id, document_md5) DO UPDATE SET
      book_id = COALESCE(excluded.book_id, crosspoint_book_stats.book_id),
      device_name = excluded.device_name,
      sessions = MAX(crosspoint_book_stats.sessions, excluded.sessions),
      seconds = MAX(crosspoint_book_stats.seconds, excluded.seconds),
      pages = MAX(crosspoint_book_stats.pages, excluded.pages),
      completed = MAX(crosspoint_book_stats.completed, excluded.completed),
      avg_fwd = COALESCE(excluded.avg_fwd, crosspoint_book_stats.avg_fwd),
      pace_n = COALESCE(excluded.pace_n, crosspoint_book_stats.pace_n),
      eta = COALESCE(excluded.eta, crosspoint_book_stats.eta),
      start_date = COALESCE(excluded.start_date, crosspoint_book_stats.start_date),
      finished_date = COALESCE(excluded.finished_date, crosspoint_book_stats.finished_date),
      tod_json = excluded.tod_json,
      dow_json = excluded.dow_json,
      daily_json = excluded.daily_json,
      updated_at = excluded.updated_at
  `);

  const upsertSessionFallback = db.prepare(`
    INSERT INTO reading_sessions (
      id, book_id, document_md5, user_id, device_name, device_type,
      started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
      source, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'crosspoint_book_stats', ?)
    ON CONFLICT(dedupe_key) DO UPDATE SET
      ended_at = MAX(reading_sessions.ended_at, excluded.ended_at),
      duration_seconds = MAX(reading_sessions.duration_seconds, excluded.duration_seconds),
      pages_read = MAX(reading_sessions.pages_read, excluded.pages_read),
      progress_end = COALESCE(excluded.progress_end, reading_sessions.progress_end),
      book_id = COALESCE(reading_sessions.book_id, excluded.book_id)
  `);

  const tx = db.transaction(() => {
    for (const item of items) {
      const rawDoc = String(item.document || '').trim();
      if (!rawDoc) continue;

      const counterId = String(item.counter_id || defaultCounterId).trim().slice(0, 64) || 'default';
      const {canonicalDoc: doc, matched} = resolveBookAndMetadataForSync(user.id, rawDoc);
      const totalSessions = Math.max(0, Math.round(Number(item.sessions ?? 0) || 0));
      const totalSecs = Math.max(0, Math.round(Number(item.seconds ?? 0) || 0));
      const totalPages = Math.max(0, Math.round(Number(item.pages ?? 0) || 0));
      const completed = item.completed ? 1 : 0;
      const avgFwd = item.avg_fwd !== undefined ? Number(item.avg_fwd) : null;
      const paceN = item.pace_n !== undefined ? Math.round(Number(item.pace_n)) : null;
      const eta = item.eta !== undefined ? Math.round(Number(item.eta)) : null;
      const startDate = item.start_date ? Math.round(Number(item.start_date)) : null;
      const finishedDate = item.finished_date ? Math.round(Number(item.finished_date)) : null;
      const tod = sanitizeNumberArray(item.tod, 4);
      const dow = sanitizeNumberArray(item.dow, 7);
      const daily = Array.isArray(item.daily)
        ? (item.daily as Array<Record<string, unknown>>)
        : [];

      const prevStats = db
        .prepare(
          `SELECT sessions, seconds, pages, updated_at
           FROM crosspoint_book_stats
           WHERE user_id = ? AND device_id = ? AND counter_id = ? AND lower(document_md5) IN (lower(?), lower(?))
           ORDER BY updated_at DESC LIMIT 1`
        )
        .get(user.id, deviceId, counterId, doc, rawDoc) as
        | {sessions: number; seconds: number; pages: number; updated_at: number}
        | undefined;

      upsertBookTable.run(
        `cpb_${crypto.randomBytes(6).toString('hex')}`,
        user.id,
        deviceId,
        counterId,
        doc,
        matched?.id || null,
        deviceName,
        totalSessions,
        totalSecs,
        totalPages,
        completed,
        Number.isFinite(avgFwd) ? avgFwd : null,
        Number.isFinite(paceN) ? paceN : null,
        Number.isFinite(eta) ? eta : null,
        Number.isFinite(startDate) && startDate ? startDate : null,
        Number.isFinite(finishedDate) && finishedDate ? finishedDate : null,
        JSON.stringify(tod),
        JSON.stringify(dow),
        JSON.stringify(daily),
        nowSec
      );

      if (matched?.id) {
        db.prepare(
          `UPDATE reading_sessions
           SET book_id = ?
           WHERE user_id = ? AND book_id IS NULL AND lower(document_md5) IN (lower(?), lower(?))`
        ).run(matched.id, user.id, doc, rawDoc);
      }

      // Also mirror into reading_sessions if detailed session checkpoints for this device/type don't already cover this book
      const coveredDetailed = db
        .prepare(
          `SELECT COALESCE(SUM(duration_seconds), 0) as secs,
                  COALESCE(SUM(pages_read), 0) as pages
           FROM reading_sessions
           WHERE user_id = ?
             AND source IN ('crosspoint_sessions', 'crosspoint_koreader', 'sqlite_import')
             AND (lower(device_name) = lower(?) OR device_type = ?)
             AND (lower(document_md5) IN (lower(?), lower(?)) OR (? IS NOT NULL AND book_id = ?))`
        )
        .get(user.id, deviceName, deviceType, doc, rawDoc, matched?.id || null, matched?.id || null) as {
        secs: number;
        pages: number;
      };

      const coveredAll = db
        .prepare(
          `SELECT COALESCE(SUM(duration_seconds), 0) as secs,
                  COALESCE(SUM(pages_read), 0) as pages
           FROM reading_sessions
           WHERE user_id = ?
             AND source IN ('crosspoint_sessions', 'crosspoint_koreader', 'crosspoint_book_stats', 'sqlite_import')
             AND (lower(device_name) = lower(?) OR device_type = ?)
             AND (lower(document_md5) IN (lower(?), lower(?)) OR (? IS NOT NULL AND book_id = ?))`
        )
        .get(user.id, deviceName, deviceType, doc, rawDoc, matched?.id || null, matched?.id || null) as {
        secs: number;
        pages: number;
      };

      const roundNoiseTolerance = coveredDetailed.secs > 0 ? 15 : 0;

      if (daily.length > 0 && coveredDetailed.secs + roundNoiseTolerance < totalSecs) {
        for (const d of daily) {
          const dateStr = String(d.date || '').trim();
          const dSecs = Math.max(0, Math.round(Number(d.seconds ?? d.secs ?? d.duration ?? 0) || 0));
          const dPages = Math.max(0, Math.round(Number(d.pages ?? d.pages_read ?? 0) || 0));
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || dSecs <= 0) continue;

          const dayStartSec = Math.floor(new Date(`${dateStr}T00:00:00Z`).getTime() / 1000);
          const dayEndSec = dayStartSec + 86400;
          const coveredDay = db
            .prepare(
              `SELECT COALESCE(SUM(duration_seconds), 0) as secs,
                      COALESCE(SUM(pages_read), 0) as pages
               FROM reading_sessions
               WHERE user_id = ?
                 AND source IN ('crosspoint_sessions', 'crosspoint_koreader', 'sqlite_import')
                 AND (lower(device_name) = lower(?) OR device_type = ?)
                 AND started_at >= ? AND started_at < ?
                 AND (lower(document_md5) IN (lower(?), lower(?)) OR (? IS NOT NULL AND book_id = ?))`
            )
            .get(
              user.id,
              deviceName,
              deviceType,
              dayStartSec - 43200,
              dayEndSec + 43200,
              doc,
              rawDoc,
              matched?.id || null,
              matched?.id || null
            ) as {secs: number; pages: number};

          const missingDaySecs = dSecs - coveredDay.secs;
          if (coveredDay.secs > 0 && missingDaySecs <= 15) {
            reconcileInferredSessionsForMeasuredWindow({
              userId: user.id,
              bookId: matched?.id || null,
              documentMd5s: [doc, rawDoc],
              startedAt: dayStartSec,
              endedAt: dayEndSec,
            });
            continue;
          }
          const effectiveDaySecs = Math.max(0, missingDaySecs);
          if (effectiveDaySecs <= 0) continue;

          const dayNoon = Math.floor(new Date(`${dateStr}T12:00:00Z`).getTime() / 1000);
          const endedAt = Math.min(nowSec, dayNoon + Math.min(43200, effectiveDaySecs));
          const startedAt = endedAt - effectiveDaySecs;
          reconcileInferredSessionsForMeasuredWindow({
            userId: user.id,
            bookId: matched?.id || null,
            documentMd5s: [doc, rawDoc],
            startedAt,
            endedAt,
          });
          const dedupeKey = `cp_book_daily:${user.id}:${deviceId}:${counterId}:${doc}:${dateStr}`;
          upsertSessionFallback.run(
            `ses_${crypto.randomBytes(6).toString('hex')}`,
            matched?.id || null,
            doc,
            user.id,
            deviceName,
            deviceType,
            startedAt,
            endedAt,
            effectiveDaySecs,
            Math.max(0, dPages - coveredDay.pages),
            null,
            completed ? 1 : null,
            dedupeKey
          );
        }
      } else if (daily.length === 0 && totalSecs > coveredAll.secs + (coveredAll.secs > 0 ? 15 : 0)) {
        const deltaSecs = totalSecs - coveredAll.secs;
        const deltaPages = Math.max(0, totalPages - coveredAll.pages);
        const deltaSessions = prevStats
          ? Math.max(0, totalSessions - prevStats.sessions)
          : Math.max(1, totalSessions);

        const latestProg = db
          .prepare(
            `SELECT percentage
             FROM sync_progress
             WHERE user_id = ?
               AND (lower(document_md5) IN (lower(?), lower(?)) OR (? IS NOT NULL AND book_id = ?))
             ORDER BY updated_at DESC LIMIT 1`
          )
          .get(user.id, doc, rawDoc, matched?.id || null, matched?.id || null) as
          | {percentage: number}
          | undefined;

        const lastCpBookSession = db
          .prepare(
            `SELECT id, started_at, ended_at, duration_seconds, pages_read, progress_end
             FROM reading_sessions
             WHERE user_id = ? AND source = 'crosspoint_book_stats'
               AND lower(device_name) = lower(?)
               AND (lower(document_md5) IN (lower(?), lower(?)) OR (? IS NOT NULL AND book_id = ?))
             ORDER BY ended_at DESC LIMIT 1`
          )
          .get(user.id, deviceName, doc, rawDoc, matched?.id || null, matched?.id || null) as
          | {
              id: string;
              started_at: number;
              ended_at: number;
              duration_seconds: number;
              pages_read: number;
              progress_end: number | null;
            }
          | undefined;

        // Reconcile any active-reading inferred session(s) for this stint so we never double-count
        const reconcileSince = nowSec - Math.max(3600, deltaSecs + 1800);
        const inferredRows = db
          .prepare(
            `SELECT id, progress_start
             FROM reading_sessions
             WHERE user_id = ? AND source = 'kosync_inferred' AND ended_at >= ?
               AND (lower(document_md5) IN (lower(?), lower(?)) OR (? IS NOT NULL AND book_id = ?))
             ORDER BY started_at ASC`
          )
          .all(user.id, reconcileSince, doc, rawDoc, matched?.id || null, matched?.id || null) as Array<{
          id: string;
          progress_start: number | null;
        }>;
        const earliestInferredStart = inferredRows[0]?.progress_start ?? null;
        reconcileInferredSessionsForMeasuredWindow({
          userId: user.id,
          bookId: matched?.id || null,
          documentMd5s: [doc, rawDoc],
          startedAt: reconcileSince,
          endedAt: nowSec,
        });

        const progressEnd =
          latestProg?.percentage !== undefined ? latestProg.percentage : completed ? 1 : null;

        if (
          lastCpBookSession &&
          nowSec - lastCpBookSession.ended_at <= 600 &&
          deltaSessions === 0
        ) {
          db.prepare(
            `UPDATE reading_sessions
             SET ended_at = MAX(ended_at, ?),
                 duration_seconds = duration_seconds + ?,
                 pages_read = pages_read + ?,
                 progress_end = COALESCE(?, progress_end),
                 book_id = COALESCE(book_id, ?),
                 device_name = ?,
                 device_type = ?
             WHERE id = ?`
          ).run(
            nowSec,
            deltaSecs,
            deltaPages,
            progressEnd,
            matched?.id || null,
            deviceName,
            deviceType,
            lastCpBookSession.id
          );
        } else {
          const endedAt = nowSec;
          const startedAt =
            startDate && !lastCpBookSession && totalSessions <= 1
              ? Math.max(startDate, endedAt - deltaSecs)
              : Math.max(0, endedAt - deltaSecs);
          const progressStart = lastCpBookSession?.progress_end ?? earliestInferredStart ?? null;
          const dedupeKey = `cp_book:${user.id}:${deviceId}:${counterId}:${doc}:${totalSessions}:${nowSec}`;
          upsertSessionFallback.run(
            `ses_${crypto.randomBytes(6).toString('hex')}`,
            matched?.id || null,
            doc,
            user.id,
            deviceName,
            deviceType,
            startedAt,
            endedAt,
            deltaSecs,
            deltaPages,
            progressStart,
            progressEnd,
            dedupeKey
          );
        }
      }
      accepted++;
    }
  });

  tx();

  if (accepted > 0) {
    syncActiveCharacterForUser(user.id);
  }

  res.json({ok: true, until: nowSec, accepted, counter_ids: 1});
};

export const handlePutCrosspointGlobalStats = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const ua = String(req.header('user-agent') || '');
  const deviceId = String(body.device_id || 'crosspoint').trim().slice(0, 100);
  const counterId = String(body.counter_id || 'default').trim().slice(0, 64) || 'default';
  const hint = String(body.device_type || body.client || body.source || '').trim();
  const rawDevLabel = String(body.device_name || body.device || '').trim();
  const acceptHeader = String(req.header('accept') || '').toLowerCase();
  const fallbackHint =
    hint || (rawDevLabel ? '' : acceptHeader.includes('koreader') ? 'koreader' : 'xteink');
  const inferredDefault = inferDeviceType(rawDevLabel, deviceId, ua, fallbackHint);
  const deviceType = inferredDefault === 'web' ? 'xteink' : inferredDefault;
  const deviceName = resolveDeviceName(
    rawDevLabel || `${deviceType === 'koreader' ? 'KOReader' : 'Xteink'} (${deviceId})`,
    deviceId,
    ua,
    deviceType
  );
  const nowSec = Math.floor(Date.now() / 1000);

  const existing = db
    .prepare(
      'SELECT daily_json FROM crosspoint_global_stats WHERE user_id = ? AND device_id = ? AND counter_id = ?'
    )
    .get(user.id, deviceId, counterId) as {daily_json: string} | undefined;

  let dailyMap: Record<string, number> = {};
  if (existing?.daily_json) {
    try {
      dailyMap = JSON.parse(existing.daily_json) as Record<string, number>;
    } catch {
      dailyMap = {};
    }
  }

  const daily = Array.isArray(body.daily)
    ? (body.daily as Array<Record<string, unknown>>)
    : [];
  let acceptedDaily = 0;
  for (const d of daily) {
    const dateStr = String(d.date || '').trim();
    const secs = Math.max(0, Math.round(Number(d.seconds ?? 0) || 0));
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      dailyMap[dateStr] = Math.max(dailyMap[dateStr] || 0, secs);
      acceptedDaily++;
    }
  }

  const sessions = Math.max(0, Math.round(Number(body.sessions ?? 0) || 0));
  const seconds = Math.max(0, Math.round(Number(body.seconds ?? 0) || 0));
  const pages = Math.max(0, Math.round(Number(body.pages ?? 0) || 0));
  const completed = Math.max(0, Math.round(Number(body.completed ?? 0) || 0));
  const streak = Math.max(0, Math.round(Number(body.streak ?? 0) || 0));
  const anchorDay =
    body.anchor_day !== undefined && body.anchor_day !== null
      ? Math.round(Number(body.anchor_day))
      : null;
  const historyB64 = typeof body.history_b64 === 'string' ? body.history_b64 : null;
  const tod = sanitizeNumberArray(body.tod, 4);
  const dow = sanitizeNumberArray(body.dow, 7);

  db.prepare(
    `INSERT INTO crosspoint_global_stats (
      id, user_id, device_id, counter_id, device_name,
      sessions, seconds, pages, completed, tod_json, dow_json,
      anchor_day, history_b64, streak, daily_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, device_id, counter_id) DO UPDATE SET
      device_name = excluded.device_name,
      sessions = MAX(crosspoint_global_stats.sessions, excluded.sessions),
      seconds = MAX(crosspoint_global_stats.seconds, excluded.seconds),
      pages = MAX(crosspoint_global_stats.pages, excluded.pages),
      completed = MAX(crosspoint_global_stats.completed, excluded.completed),
      tod_json = excluded.tod_json,
      dow_json = excluded.dow_json,
      anchor_day = COALESCE(excluded.anchor_day, crosspoint_global_stats.anchor_day),
      history_b64 = COALESCE(excluded.history_b64, crosspoint_global_stats.history_b64),
      streak = MAX(crosspoint_global_stats.streak, excluded.streak),
      daily_json = excluded.daily_json,
      updated_at = excluded.updated_at`
  ).run(
    `cpg_${crypto.randomBytes(6).toString('hex')}`,
    user.id,
    deviceId,
    counterId,
    deviceName,
    sessions,
    seconds,
    pages,
    completed,
    JSON.stringify(tod),
    JSON.stringify(dow),
    Number.isFinite(anchorDay) ? anchorDay : null,
    historyB64,
    streak,
    JSON.stringify(dailyMap),
    nowSec
  );

  res.json({ok: true, until: nowSec, accepted_daily: acceptedDaily, counter_ids: 1});
};
