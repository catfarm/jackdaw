import crypto from 'crypto';
import {type Request, type Response} from 'express';
import {db} from '../../db.ts';
import {syncActiveCharacterForUser} from '../../gamification.ts';
import {resolveDeviceName, normalizePercentage, sanitizeSyncTimestamp, sanitizeNumberArray} from '../utils.ts';
import {authenticateKosyncRequest} from '../auth.ts';
import {resolveBookAndMetadataForSync} from '../booksMatching.ts';
import {reconcileInferredSessionsForMeasuredWindow} from '../syncRecords.ts';

export const handlePostKoreaderStats = (req: Request, res: Response) => {
  const user = authenticateKosyncRequest(req);
  if (!user) {
    res.status(401).json({message: 'Unauthorized'});
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const ua = String(req.header('user-agent') || '');
  const deviceId = String(body.device_id || req.header('x-device-id') || '').trim().slice(0, 100);
  const counterId = String(body.counter_id || 'koreader').trim().slice(0, 64) || 'koreader';
  const rawDevLabel = body.device_name || body.device || req.header('x-device-name') || '';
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
  const deviceName = resolveDeviceName(
    effectiveRawDev || (deviceId ? `KOReader (${deviceId})` : 'KOReader'),
    deviceId,
    ua,
    'koreader'
  );
  const deviceKey = (deviceId || deviceName).slice(0, 80);
  const nowSec = Math.floor(Date.now() / 1000);

  const upsertKoSession = db.prepare(`
    INSERT INTO reading_sessions (
      id, book_id, document_md5, user_id, device_name, device_type,
      started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
      source, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, 'koreader', ?, ?, ?, ?, ?, ?, 'crosspoint_koreader', ?)
    ON CONFLICT(dedupe_key) DO UPDATE SET
      ended_at = MAX(reading_sessions.ended_at, excluded.ended_at),
      duration_seconds = MAX(reading_sessions.duration_seconds, excluded.duration_seconds),
      pages_read = MAX(reading_sessions.pages_read, excluded.pages_read),
      progress_end = COALESCE(excluded.progress_end, reading_sessions.progress_end),
      book_id = COALESCE(reading_sessions.book_id, excluded.book_id)
  `);

  const upsertBookStats = db.prepare(`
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
      start_date = COALESCE(excluded.start_date, crosspoint_book_stats.start_date),
      finished_date = COALESCE(excluded.finished_date, crosspoint_book_stats.finished_date),
      tod_json = excluded.tod_json,
      dow_json = excluded.dow_json,
      daily_json = excluded.daily_json,
      updated_at = excluded.updated_at
  `);

  let sessionsImported = 0;
  let sessionsSkipped = 0;
  let booksProcessed = 0;
  const acknowledgedIds: string[] = [];

  const resolveBookMatch = (doc: string, title?: string, authors?: string) => {
    const meta = title || authors ? {title, authors} : undefined;
    const {canonicalDoc, matched} = resolveBookAndMetadataForSync(user.id, doc, meta);
    return {canonicalDoc: canonicalDoc || doc, matched};
  };

  const ingestPageRows = (
    rawRows: Array<Record<string, unknown>>,
    fallbackDoc: string,
    fallbackTitle?: string,
    fallbackAuthors?: string,
    fallbackTotalPages = 0
  ): number => {
    if (rawRows.length === 0) return 0;
    interface PageRow {
      doc: string;
      rawDoc: string;
      title?: string;
      authors?: string;
      page: number;
      startTime: number;
      duration: number;
      totalPages: number;
    }

    const byBook = new Map<string, PageRow[]>();
    const seenRowKeys = new Map<string, PageRow>();
    for (const raw of rawRows.slice(0, 20000)) {
      if (!raw || typeof raw !== 'object') continue;
      const rawDoc = String(
        raw.document || raw.md5 || raw.document_md5 || raw.id_book || fallbackDoc || ''
      ).trim();
      const rowTitle = typeof raw.title === 'string' ? raw.title.trim() : fallbackTitle;
      const rowAuthors =
        typeof raw.authors === 'string'
          ? raw.authors.trim()
          : typeof raw.author === 'string'
          ? raw.author.trim()
          : fallbackAuthors;
      const page = Math.max(1, Math.round(Number(raw.page ?? raw.p ?? 1) || 1));
      const dur = Math.max(
        1,
        Math.min(
          3600,
          Math.round(Number(raw.duration ?? raw.period ?? raw.secs ?? raw.seconds ?? 0) || 0)
        )
      );
      const startRaw = Number(raw.start_time ?? raw.timestamp ?? raw.ts ?? raw.started_at ?? raw.start ?? 0);
      if (!Number.isFinite(startRaw) || startRaw <= 0) continue;
      const startTime = sanitizeSyncTimestamp(startRaw, nowSec);
      const totalPages = Math.max(
        fallbackTotalPages,
        Math.round(Number(raw.total_pages ?? raw.pages ?? 0) || 0)
      );
      const groupKey = rawDoc || rowTitle || 'unknown';
      const dedupePageKey = `${groupKey}|${startTime}|${page}`;
      const existingRow = seenRowKeys.get(dedupePageKey);
      if (existingRow) {
        if (dur > existingRow.duration) existingRow.duration = dur;
        if (totalPages > existingRow.totalPages) existingRow.totalPages = totalPages;
        continue;
      }
      const row: PageRow = {
        doc: rawDoc,
        rawDoc,
        title: rowTitle,
        authors: rowAuthors,
        page,
        startTime,
        duration: dur,
        totalPages,
      };
      seenRowKeys.set(dedupePageKey, row);
      const list = byBook.get(groupKey) || [];
      list.push(row);
      byBook.set(groupKey, list);
    }

    const SESSION_GAP_SEC = 300;
    let count = 0;

    for (const [, rows] of byBook.entries()) {
      rows.sort((a, b) => a.startTime - b.startTime);
      const first = rows[0];
      const {canonicalDoc, matched} = resolveBookMatch(first.doc, first.title, first.authors);
      const docForSession = canonicalDoc || first.doc || '';
      const maxTotalPages = Math.max(
        first.totalPages,
        matched?.page_count || 0,
        ...rows.map((r) => r.totalPages)
      );

      interface Accumulator {
        startedAt: number;
        endedAt: number;
        duration: number;
        pages: Set<number>;
        firstPage: number;
        lastPage: number;
      }

      const grouped: Accumulator[] = [];
      let cur: Accumulator | null = null;

      for (const r of rows) {
        const rowEnd = Math.min(nowSec + 300, r.startTime + r.duration);
        if (!cur || r.startTime - cur.endedAt > SESSION_GAP_SEC) {
          if (cur) grouped.push(cur);
          cur = {
            startedAt: r.startTime,
            endedAt: rowEnd,
            duration: r.duration,
            pages: new Set([r.page]),
            firstPage: r.page,
            lastPage: r.page,
          };
        } else {
          cur.endedAt = Math.max(cur.endedAt, rowEnd);
          cur.duration += r.duration;
          cur.pages.add(r.page);
          cur.lastPage = r.page;
        }
      }
      if (cur) grouped.push(cur);

      let bookHasMeasuredSessions = false;

      for (const ses of grouped) {
        const docKey = docForSession || matched?.id || first.title || 'koreader_book';
        const dedupeKey = `cp_ko:${user.id}:${deviceKey}:${docKey}:${ses.startedAt}`;
        const pStart = maxTotalPages > 0 ? Math.min(1, ses.firstPage / maxTotalPages) : null;
        const pEnd = maxTotalPages > 0 ? Math.min(1, ses.lastPage / maxTotalPages) : null;

        reconcileInferredSessionsForMeasuredWindow({
          userId: user.id,
          bookId: matched?.id || null,
          documentMd5s: [docForSession, first.rawDoc],
          startedAt: ses.startedAt,
          endedAt: ses.endedAt,
        });

        const existingByKey = db
          .prepare('SELECT id, duration_seconds, pages_read FROM reading_sessions WHERE dedupe_key = ?')
          .get(dedupeKey) as {id: string; duration_seconds: number; pages_read: number} | undefined;

        if (
          existingByKey &&
          existingByKey.duration_seconds >= ses.duration &&
          existingByKey.pages_read >= ses.pages.size
        ) {
          bookHasMeasuredSessions = true;
          sessionsSkipped++;
          continue;
        }

        // Check for overlapping/touching sessions on the same book to prevent double-counting across
        // incremental batches, deviceKey changes, or synced KOReader statistics.sqlite3 files.
        const docCandidates = Array.from(
          new Set([docForSession, first.rawDoc].map((d) => d.trim().toLowerCase()).filter(Boolean))
        );
        const overlapClauses: string[] = [];
        const overlapParams: unknown[] = [user.id, ses.startedAt - SESSION_GAP_SEC, ses.endedAt + SESSION_GAP_SEC];
        if (docCandidates.length > 0) {
          overlapClauses.push(`lower(document_md5) IN (${docCandidates.map(() => '?').join(',')})`);
          overlapParams.push(...docCandidates);
        }
        if (matched?.id) {
          overlapClauses.push('book_id = ?');
          overlapParams.push(matched.id);
        }

        let handledOverlap = false;
        if (!existingByKey && overlapClauses.length > 0) {
          const candidates = db
            .prepare(
              `SELECT id, device_name, started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end
               FROM reading_sessions
               WHERE user_id = ?
                 AND source IN ('crosspoint_koreader', 'sqlite_import')
                 AND ended_at >= ?
                 AND started_at <= ?
                 AND (${overlapClauses.join(' OR ')})
               ORDER BY started_at ASC`
            )
            .all(...overlapParams) as Array<{
            id: string;
            device_name: string;
            started_at: number;
            ended_at: number;
            duration_seconds: number;
            pages_read: number;
            progress_start: number | null;
            progress_end: number | null;
          }>;

          const sameDevice = candidates.find(
            (c) => c.device_name.toLowerCase() === deviceName.toLowerCase()
          );
          if (sameDevice) {
            bookHasMeasuredSessions = true;
            if (ses.startedAt >= sameDevice.started_at && ses.endedAt <= sameDevice.ended_at) {
              if (
                ses.duration > sameDevice.duration_seconds ||
                ses.pages.size > sameDevice.pages_read
              ) {
                db.prepare(
                  `UPDATE reading_sessions
                   SET duration_seconds = MAX(duration_seconds, ?),
                       pages_read = MAX(pages_read, ?),
                       progress_end = COALESCE(?, progress_end),
                       book_id = COALESCE(book_id, ?)
                   WHERE id = ?`
                ).run(ses.duration, ses.pages.size, pEnd, matched?.id || null, sameDevice.id);
                sessionsImported++;
                count++;
              } else {
                sessionsSkipped++;
              }
            } else if (
              sameDevice.started_at >= ses.startedAt &&
              sameDevice.ended_at <= ses.endedAt
            ) {
              db.prepare(
                `UPDATE reading_sessions
                 SET started_at = ?,
                     ended_at = ?,
                     duration_seconds = MAX(duration_seconds, ?),
                     pages_read = MAX(pages_read, ?),
                     progress_start = COALESCE(progress_start, ?),
                     progress_end = COALESCE(?, progress_end),
                     book_id = COALESCE(book_id, ?)
                 WHERE id = ?`
              ).run(
                ses.startedAt,
                ses.endedAt,
                ses.duration,
                ses.pages.size,
                pStart,
                pEnd,
                matched?.id || null,
                sameDevice.id
              );
              sessionsImported++;
              count++;
            } else {
              const overlapSec = Math.max(
                0,
                Math.min(sameDevice.ended_at, ses.endedAt) - Math.max(sameDevice.started_at, ses.startedAt)
              );
              const sesSpan = Math.max(1, ses.endedAt - ses.startedAt);
              const nonOverlapRatio = overlapSec > 0 ? Math.max(0, 1 - overlapSec / sesSpan) : 1;
              const addedDuration =
                overlapSec > 0 ? Math.round(ses.duration * nonOverlapRatio) : ses.duration;
              const addedPages =
                overlapSec > 0 ? Math.round(ses.pages.size * nonOverlapRatio) : ses.pages.size;
              db.prepare(
                `UPDATE reading_sessions
                 SET started_at = MIN(started_at, ?),
                     ended_at = MAX(ended_at, ?),
                     duration_seconds = duration_seconds + ?,
                     pages_read = pages_read + ?,
                     progress_start = COALESCE(progress_start, ?),
                     progress_end = COALESCE(?, progress_end),
                     book_id = COALESCE(book_id, ?)
                 WHERE id = ?`
              ).run(
                ses.startedAt,
                ses.endedAt,
                addedDuration,
                addedPages,
                pStart,
                pEnd,
                matched?.id || null,
                sameDevice.id
              );
              sessionsImported++;
              count++;
            }
            handledOverlap = true;
          } else {
            // Different device label: if timestamps strongly overlap (>= 75%), it's duplicate synced statistics.sqlite3 data
            const crossDup = candidates.find((c) => {
              const overlapSec = Math.max(
                0,
                Math.min(c.ended_at, ses.endedAt) - Math.max(c.started_at, ses.startedAt)
              );
              const minSpan = Math.max(1, Math.min(c.ended_at - c.started_at, ses.endedAt - ses.startedAt));
              return overlapSec / minSpan >= 0.75;
            });
            if (crossDup) {
              bookHasMeasuredSessions = true;
              if (crossDup.device_name === 'KOReader' && deviceName !== 'KOReader') {
                db.prepare('UPDATE reading_sessions SET device_name = ? WHERE id = ?').run(
                  deviceName,
                  crossDup.id
                );
              }
              sessionsSkipped++;
              handledOverlap = true;
            }
          }
        }

        if (handledOverlap) {
          continue;
        }

        upsertKoSession.run(
          `ses_${crypto.randomBytes(6).toString('hex')}`,
          matched?.id || null,
          docForSession || null,
          user.id,
          deviceName,
          ses.startedAt,
          ses.endedAt,
          ses.duration,
          ses.pages.size,
          pStart,
          pEnd,
          dedupeKey
        );
        bookHasMeasuredSessions = true;
        sessionsImported++;
        count++;
      }

      // If granular KOReader page-stat sessions exist for this book/device, remove coarse KOReader book-stats
      // fallback sessions for this device so we never double-count (without deleting other devices' sessions).
      if (bookHasMeasuredSessions) {
        db.prepare(
          `DELETE FROM reading_sessions
           WHERE user_id = ? AND source = 'crosspoint_book_stats'
             AND (lower(device_name) = lower(?) OR device_type = 'koreader')
             AND ((? != '' AND lower(document_md5) IN (lower(?), lower(?))) OR (? IS NOT NULL AND book_id = ?))`
        ).run(
          user.id,
          deviceName,
          docForSession || first.rawDoc || '',
          docForSession || '',
          first.rawDoc || '',
          matched?.id || null,
          matched?.id || null
        );
      }
    }

    return count;
  };

  const ingestExplicitSessions = (
    rawSessions: Array<Record<string, unknown>>,
    fallbackDoc = '',
    fallbackTitle?: string,
    fallbackAuthors?: string
  ): number => {
    let count = 0;
    for (const raw of rawSessions.slice(0, 1000)) {
      if (!raw || typeof raw !== 'object') continue;
      const doc = String(raw.document || raw.doc || raw.md5 || raw.document_md5 || fallbackDoc || '').trim();
      const title = typeof raw.title === 'string' ? raw.title.trim() : fallbackTitle;
      const authors =
        typeof raw.authors === 'string'
          ? raw.authors.trim()
          : typeof raw.author === 'string'
          ? raw.author.trim()
          : fallbackAuthors;
      const seconds = Math.round(
        Number(
          raw.seconds ??
            raw.active_seconds ??
            raw.secs ??
            raw.duration_seconds ??
            raw.duration ??
            raw.reading_time ??
            0
        )
      );
      if (!Number.isFinite(seconds) || seconds < 1) continue;

      let startedRaw = Number(raw.started_at ?? raw.start ?? raw.start_time ?? 0);
      if (startedRaw > 1e12) startedRaw = Math.round(startedRaw / 1000);
      let endedRaw = Number(raw.ended_at ?? raw.end ?? 0);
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

      const sessionId = String(raw.session_id || `${startedAt}_${doc || title || 'book'}`)
        .trim()
        .slice(0, 64);
      const {canonicalDoc, matched} = resolveBookMatch(doc, title, authors);
      const docForSession = canonicalDoc || doc;
      const pagesRead = Math.max(0, Math.round(Number(raw.pages ?? raw.pages_read ?? 0) || 0));
      const pStart = raw.from !== undefined ? normalizePercentage(raw.from) : null;
      const pEnd = raw.to !== undefined ? normalizePercentage(raw.to) : null;
      const dedupeKey = `cp_ko_ses:${user.id}:${deviceKey}:${sessionId}`;

      reconcileInferredSessionsForMeasuredWindow({
        userId: user.id,
        bookId: matched?.id || null,
        documentMd5s: [docForSession, doc],
        startedAt,
        endedAt,
      });

      upsertKoSession.run(
        `ses_${crypto.randomBytes(6).toString('hex')}`,
        matched?.id || null,
        docForSession || null,
        user.id,
        deviceName,
        startedAt,
        endedAt,
        seconds,
        pagesRead,
        pStart,
        pEnd,
        dedupeKey
      );
      acknowledgedIds.push(sessionId);
      sessionsImported++;
      count++;
    }
    return count;
  };

  const granularDocKeys = new Set<string>();
  const pluginBookObj =
    body.book && typeof body.book === 'object' && !Array.isArray(body.book)
      ? (body.book as Record<string, unknown>)
      : null;
  const pluginPagesArr = Array.isArray(body.pages)
    ? (body.pages as Array<Record<string, unknown>>)
    : null;
  const isPluginV1Payload = Boolean(pluginBookObj && pluginPagesArr);
  let pluginBookDoc = '';
  let pluginAcceptedPages = 0;

  const tx = db.transaction(() => {
    // 0. Official crosspoint.koplugin v1 payload:
    // { version: 1, book: { md5, title, authors }, timezone, pages: [{ page, total_pages, start_time, duration }], summary?: { status, modified } }
    if (isPluginV1Payload && pluginBookObj && pluginPagesArr) {
      pluginBookDoc = String(
        pluginBookObj.md5 || pluginBookObj.document || pluginBookObj.document_md5 || ''
      )
        .trim()
        .toLowerCase();
      const bookTitle =
        typeof pluginBookObj.title === 'string' ? pluginBookObj.title.trim() : undefined;
      const bookAuthors =
        typeof pluginBookObj.authors === 'string'
          ? pluginBookObj.authors.trim()
          : typeof pluginBookObj.author === 'string'
          ? pluginBookObj.author.trim()
          : undefined;
      const summaryObj =
        body.summary && typeof body.summary === 'object' && !Array.isArray(body.summary)
          ? (body.summary as Record<string, unknown>)
          : null;
      const summaryComplete = summaryObj?.status === 'complete';

      const {canonicalDoc: resolvedPluginDoc, matched} = resolveBookMatch(
        pluginBookDoc,
        bookTitle,
        bookAuthors
      );
      const canonicalPluginDoc = resolvedPluginDoc || pluginBookDoc;
      booksProcessed++;
      pluginAcceptedPages = Math.min(pluginPagesArr.length, 20000);

      if (pluginPagesArr.length > 0) {
        ingestPageRows(pluginPagesArr, pluginBookDoc, bookTitle, bookAuthors, 0);
      }

      // Compute aggregate book stats & daily/tod/dow breakdown for crosspoint_book_stats
      let totalSecs = 0;
      const uniquePages = new Set<string>();
      const tod = [0, 0, 0, 0];
      const dow = [0, 0, 0, 0, 0, 0, 0];
      const dailySecs = new Map<string, number>();
      let minStart: number | null = null;
      let maxStart: number | null = null;
      let estSessions = 0;
      let lastRowEnd = 0;
      const tzName = typeof body.timezone === 'string' ? body.timezone.trim() : '';

      const dedupedPluginRows = new Map<string, {st: number; dur: number; pg: number; tp: number}>();
      for (const raw of pluginPagesArr.slice(0, 20000)) {
        if (!raw || typeof raw !== 'object') continue;
        const dur = Math.max(
          1,
          Math.min(3600, Math.round(Number(raw.duration ?? raw.period ?? raw.secs ?? 0) || 0))
        );
        const startRaw = Number(raw.start_time ?? raw.timestamp ?? raw.ts ?? 0);
        if (!Number.isFinite(startRaw) || startRaw <= 0) continue;
        const st = sanitizeSyncTimestamp(startRaw, nowSec);
        const pg = Math.max(1, Math.round(Number(raw.page ?? 1) || 1));
        const tp = Math.max(0, Math.round(Number(raw.total_pages ?? 0) || 0));
        const key = `${st}|${pg}`;
        const prev = dedupedPluginRows.get(key);
        if (!prev || dur > prev.dur) {
          dedupedPluginRows.set(key, {st, dur, pg, tp});
        }
      }

      const sortedPluginRows = Array.from(dedupedPluginRows.values()).sort((a, b) => a.st - b.st);
      for (const {st, dur, pg, tp} of sortedPluginRows) {
        uniquePages.add(`${pg}:${tp}`);
        totalSecs += dur;
        if (minStart === null || st < minStart) minStart = st;
        if (maxStart === null || st > maxStart) maxStart = st;
        if (lastRowEnd === 0 || st - lastRowEnd > 300) estSessions++;
        lastRowEnd = Math.max(lastRowEnd, st + dur);

        const dt = new Date(st * 1000);
        let hr = dt.getHours();
        let dowIdx = (dt.getDay() + 6) % 7;
        let dayKey = dt.toISOString().slice(0, 10);
        if (tzName) {
          try {
            const parts = new Intl.DateTimeFormat('en-CA', {
              timeZone: tzName,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              hour12: false,
              weekday: 'short',
            }).formatToParts(dt);
            const partMap = new Map(parts.map((p) => [p.type, p.value]));
            const y = partMap.get('year');
            const m = partMap.get('month');
            const d = partMap.get('day');
            const h = Number(partMap.get('hour'));
            const wd = partMap.get('weekday');
            if (y && m && d) dayKey = `${y}-${m}-${d}`;
            if (Number.isFinite(h)) hr = h % 24;
            const wdMap: Record<string, number> = {
              Mon: 0,
              Tue: 1,
              Wed: 2,
              Thu: 3,
              Fri: 4,
              Sat: 5,
              Sun: 6,
            };
            if (wd && wd in wdMap) dowIdx = wdMap[wd];
          } catch {
            // Fall back to server local / UTC if invalid IANA timezone
          }
        }
        const todIdx = hr >= 5 && hr < 12 ? 0 : hr >= 12 && hr < 17 ? 1 : hr >= 17 && hr < 22 ? 2 : 3;
        tod[todIdx] += dur;
        dow[dowIdx] += dur;
        dailySecs.set(dayKey, (dailySecs.get(dayKey) || 0) + dur);
      }

      const finishedAt =
        summaryComplete && typeof summaryObj?.modified === 'string'
          ? Math.floor(Date.parse(`${summaryObj.modified}T12:00:00Z`) / 1000) || nowSec
          : summaryComplete
          ? maxStart || nowSec
          : null;

      if (canonicalPluginDoc) {
        const dailyArr = Array.from(dailySecs.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, seconds]) => ({date, seconds}));

        upsertBookStats.run(
          `cpb_${crypto.randomBytes(6).toString('hex')}`,
          user.id,
          deviceKey,
          counterId,
          canonicalPluginDoc,
          matched?.id || null,
          deviceName,
          estSessions,
          totalSecs,
          uniquePages.size,
          summaryComplete ? 1 : 0,
          null,
          null,
          null,
          minStart,
          finishedAt,
          JSON.stringify(tod),
          JSON.stringify(dow),
          JSON.stringify(dailyArr),
          nowSec
        );
      }

      if (summaryComplete && matched?.id) {
        db.prepare(
          `UPDATE books
           SET is_completed = 1,
               completed_at = COALESCE(completed_at, ?),
               updated_at = MAX(updated_at, ?)
           WHERE id = ?`
        ).run(finishedAt || nowSec, nowSec, matched.id);
      }

      if (pluginBookDoc) granularDocKeys.add(pluginBookDoc);
      if (bookTitle) granularDocKeys.add(bookTitle);
    }

    // 1. Top-level explicit sessions (`sessions: [...]`)
    if (Array.isArray(body.sessions)) {
      const topDoc = String(body.document || body.md5 || body.document_md5 || '').trim();
      const topTitle = typeof body.title === 'string' ? body.title : undefined;
      const added = ingestExplicitSessions(
        body.sessions as Array<Record<string, unknown>>,
        topDoc,
        topTitle,
        typeof body.authors === 'string' ? body.authors : undefined
      );
      if (added > 0 && (topDoc || topTitle)) {
        granularDocKeys.add(topDoc || topTitle || '');
      }
    }

    // 2. Top-level raw page_stat rows (`page_stats`, `page_stat_data`, `pages_history`, `history`, `rows`, `stats`, or root `pages` array when not using body.book)
    const topPageRows =
      (!isPluginV1Payload && Array.isArray(body.pages) && body.pages) ||
      (Array.isArray(body.page_stats) && body.page_stats) ||
      (Array.isArray(body.page_stat_data) && body.page_stat_data) ||
      (Array.isArray(body.pages_history) && body.pages_history) ||
      (Array.isArray(body.history) && body.history) ||
      (Array.isArray(body.rows) && body.rows) ||
      (Array.isArray(body.stats) && body.stats) ||
      null;

    if (topPageRows) {
      const topDoc = String(body.document || body.md5 || body.document_md5 || '').trim();
      const topTitle = typeof body.title === 'string' ? body.title : undefined;
      const added = ingestPageRows(
        topPageRows as Array<Record<string, unknown>>,
        topDoc,
        topTitle,
        typeof body.authors === 'string' ? body.authors : undefined,
        Math.round(Number(body.total_pages ?? (!Array.isArray(body.pages) ? body.pages : 0) ?? 0) || 0)
      );
      if (added > 0 && (topDoc || topTitle)) {
        granularDocKeys.add(topDoc || topTitle || '');
      }
    }

    // 3. Per-book records (`books`, `items`, root array, or single-book root payload)
    const bookEntries: Array<Record<string, unknown>> = isPluginV1Payload
      ? []
      : Array.isArray(req.body)
      ? (req.body as Array<Record<string, unknown>>)
      : Array.isArray(body.books)
      ? (body.books as Array<Record<string, unknown>>)
      : Array.isArray(body.items)
      ? (body.items as Array<Record<string, unknown>>)
      : body.document || body.md5 || body.document_md5 || body.id_book || body.title
      ? [body]
      : [];

    for (const entry of bookEntries.slice(0, 500)) {
      if (!entry || typeof entry !== 'object') continue;
      const doc = String(
        entry.document || entry.md5 || entry.document_md5 || entry.id_book || ''
      ).trim();
      const title = typeof entry.title === 'string' ? entry.title.trim() : undefined;
      const authors =
        typeof entry.authors === 'string'
          ? entry.authors.trim()
          : typeof entry.author === 'string'
          ? entry.author.trim()
          : undefined;
      if (!doc && !title) continue;

      booksProcessed++;
      const {canonicalDoc: resolvedEntryDoc, matched} = resolveBookMatch(doc, title, authors);
      const docForEntry = resolvedEntryDoc || doc;
      const totalPages = Math.max(
        0,
        Math.round(Number(entry.total_pages ?? entry.pages ?? matched?.page_count ?? 0) || 0)
      );
      const pagesRead = Math.max(
        0,
        Math.round(Number(entry.pages_read ?? entry.total_read_pages ?? entry.pages ?? 0) || 0)
      );
      const totalSecs = Math.max(
        0,
        Math.round(Number(entry.reading_time ?? entry.total_read_time ?? entry.seconds ?? entry.secs ?? 0) || 0)
      );
      const bookSessionsCount = Math.max(0, Math.round(Number(entry.sessions ?? 0) || 0));
      const completed = entry.completed || entry.finished_time || entry.finished_date ? 1 : 0;
      const startDateRaw = Number(entry.started_time ?? entry.start_date ?? 0);
      const finishDateRaw = Number(entry.finished_time ?? entry.finished_date ?? 0);
      const startDate =
        Number.isFinite(startDateRaw) && startDateRaw > 0
          ? sanitizeSyncTimestamp(startDateRaw, nowSec)
          : null;
      const finishedDate =
        Number.isFinite(finishDateRaw) && finishDateRaw > 0
          ? sanitizeSyncTimestamp(finishDateRaw, nowSec)
          : null;
      const lastOpenRaw = Number(entry.last_open ?? entry.updated_at ?? 0);
      const lastOpen =
        Number.isFinite(lastOpenRaw) && lastOpenRaw > 0
          ? sanitizeSyncTimestamp(lastOpenRaw, nowSec)
          : nowSec;

      const nestedDailyRaw = entry.daily || entry.days || entry.daily_stats;
      const normalizedDaily: Array<{date: string; seconds: number; pages: number}> = [];
      if (Array.isArray(nestedDailyRaw)) {
        for (const d of nestedDailyRaw) {
          if (!d || typeof d !== 'object') continue;
          const rec = d as Record<string, unknown>;
          const dateStr = String(rec.date || rec.day || '').trim();
          const dSecs = Math.max(
            0,
            Math.round(Number(rec.seconds ?? rec.secs ?? rec.duration ?? rec.reading_time ?? 0) || 0)
          );
          const dPages = Math.max(0, Math.round(Number(rec.pages ?? rec.pages_read ?? 0) || 0));
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && dSecs > 0) {
            normalizedDaily.push({date: dateStr, seconds: dSecs, pages: dPages});
          }
        }
      } else if (nestedDailyRaw && typeof nestedDailyRaw === 'object') {
        for (const [dateStr, val] of Object.entries(nestedDailyRaw as Record<string, unknown>)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
          const dSecs =
            typeof val === 'number'
              ? Math.max(0, Math.round(val))
              : val && typeof val === 'object'
              ? Math.max(
                  0,
                  Math.round(
                    Number(
                      (val as Record<string, unknown>).seconds ??
                        (val as Record<string, unknown>).duration ??
                        (val as Record<string, unknown>).reading_time ??
                        0
                    ) || 0
                  )
                )
              : 0;
          const dPages =
            val && typeof val === 'object'
              ? Math.max(
                  0,
                  Math.round(
                    Number(
                      (val as Record<string, unknown>).pages ??
                        (val as Record<string, unknown>).pages_read ??
                        0
                    ) || 0
                  )
                )
              : 0;
          if (dSecs > 0) {
            normalizedDaily.push({date: dateStr, seconds: dSecs, pages: dPages});
          }
        }
      }

      if (docForEntry) {
        upsertBookStats.run(
          `cpb_${crypto.randomBytes(6).toString('hex')}`,
          user.id,
          deviceKey,
          counterId,
          docForEntry,
          matched?.id || null,
          deviceName,
          bookSessionsCount,
          totalSecs,
          pagesRead,
          completed,
          null,
          null,
          null,
          startDate,
          finishedDate,
          JSON.stringify(sanitizeNumberArray(entry.tod, 4)),
          JSON.stringify(sanitizeNumberArray(entry.dow, 7)),
          JSON.stringify(normalizedDaily),
          nowSec
        );
      }

      let granularInserted = 0;

      if (Array.isArray(entry.sessions) && entry !== body) {
        granularInserted += ingestExplicitSessions(
          entry.sessions as Array<Record<string, unknown>>,
          docForEntry,
          title,
          authors
        );
      }

      const nestedPageRows =
        (Array.isArray(entry.page_stats) && entry.page_stats) ||
        (Array.isArray(entry.page_stat_data) && entry.page_stat_data) ||
        (Array.isArray(entry.pages_history) && entry.pages_history) ||
        (Array.isArray(entry.history) && entry.history) ||
        (Array.isArray(entry.rows) && entry.rows) ||
        null;

      if (nestedPageRows && entry !== body) {
        granularInserted += ingestPageRows(
          nestedPageRows as Array<Record<string, unknown>>,
          docForEntry,
          title,
          authors,
          totalPages
        );
      }

      const alreadyCoveredAtRoot =
        entry === body &&
        (granularDocKeys.has(doc) ||
          granularDocKeys.has(docForEntry) ||
          (title ? granularDocKeys.has(title) : false));

      if (granularInserted === 0 && !alreadyCoveredAtRoot) {
        const docKey = docForEntry || matched?.id || title || 'koreader_book';
        if (normalizedDaily.length > 0) {
          for (const d of normalizedDaily) {
            const dayNoon = Math.floor(new Date(`${d.date}T12:00:00Z`).getTime() / 1000);
            const endedAt = Math.min(nowSec, dayNoon + Math.min(43200, d.seconds));
            const startedAt = endedAt - d.seconds;
            reconcileInferredSessionsForMeasuredWindow({
              userId: user.id,
              bookId: matched?.id || null,
              documentMd5s: [docForEntry, doc],
              startedAt,
              endedAt,
            });
            const dedupeKey = `cp_ko_daily:${user.id}:${deviceKey}:${docKey}:${d.date}`;
            const existingDay = db
              .prepare('SELECT duration_seconds FROM reading_sessions WHERE dedupe_key = ?')
              .get(dedupeKey) as {duration_seconds: number} | undefined;
            if (existingDay && existingDay.duration_seconds >= d.seconds) {
              sessionsSkipped++;
              continue;
            }
            const pEnd =
              totalPages > 0 && pagesRead > 0 ? Math.min(1, pagesRead / totalPages) : completed ? 1 : null;
            upsertKoSession.run(
              `ses_${crypto.randomBytes(6).toString('hex')}`,
              matched?.id || null,
              docForEntry || null,
              user.id,
              deviceName,
              startedAt,
              endedAt,
              d.seconds,
              d.pages,
              null,
              pEnd,
              dedupeKey
            );
            sessionsImported++;
          }
        } else if (totalSecs > 0) {
          const dedupeKey = `cp_ko_book:${user.id}:${deviceKey}:${docKey}`;
          const existingOtherSecs = (
            db
              .prepare(
                `SELECT COALESCE(SUM(duration_seconds), 0) as secs
                 FROM reading_sessions
                 WHERE user_id = ? AND source IN ('crosspoint_koreader', 'sqlite_import')
                   AND lower(device_name) = lower(?)
                   AND COALESCE(dedupe_key, '') != ?
                   AND ((? != '' AND lower(document_md5) IN (lower(?), lower(?))) OR (? IS NOT NULL AND book_id = ?))`
              )
              .get(
                user.id,
                deviceName,
                dedupeKey,
                docForEntry || doc,
                docForEntry,
                doc,
                matched?.id || null,
                matched?.id || null
              ) as {secs: number}
          ).secs;

          const targetAggSecs = Math.max(0, totalSecs - existingOtherSecs);
          if (targetAggSecs > 0) {
            const endedAt = lastOpen;
            const startedAt = Math.max(0, endedAt - targetAggSecs);
            reconcileInferredSessionsForMeasuredWindow({
              userId: user.id,
              bookId: matched?.id || null,
              documentMd5s: [docForEntry, doc],
              startedAt,
              endedAt,
            });
            const existingSelf = db
              .prepare('SELECT duration_seconds FROM reading_sessions WHERE dedupe_key = ?')
              .get(dedupeKey) as {duration_seconds: number} | undefined;
            if (existingSelf && existingSelf.duration_seconds >= targetAggSecs) {
              sessionsSkipped++;
            } else {
              const pEnd =
                totalPages > 0 && pagesRead > 0 ? Math.min(1, pagesRead / totalPages) : completed ? 1 : null;
              upsertKoSession.run(
                `ses_${crypto.randomBytes(6).toString('hex')}`,
                matched?.id || null,
                docForEntry || null,
                user.id,
                deviceName,
                startedAt,
                endedAt,
                targetAggSecs,
                pagesRead,
                null,
                pEnd,
                dedupeKey
              );
              sessionsImported++;
            }
          }
        }
      }
    }

    // 4. Optional embedded global counters/daily totals (`body.global`)
    if (body.global && typeof body.global === 'object') {
      const g = body.global as Record<string, unknown>;
      const gSessions = Math.max(0, Math.round(Number(g.sessions ?? 0) || 0));
      const gSeconds = Math.max(0, Math.round(Number(g.seconds ?? 0) || 0));
      const gPages = Math.max(0, Math.round(Number(g.pages ?? 0) || 0));
      const gCompleted = Math.max(0, Math.round(Number(g.completed ?? 0) || 0));
      const gStreak = Math.max(0, Math.round(Number(g.streak ?? 0) || 0));
      const gDailyMap: Record<string, number> = {};
      if (Array.isArray(g.daily)) {
        for (const d of g.daily as Array<Record<string, unknown>>) {
          const dateStr = String(d?.date || '').trim();
          const secs = Math.max(0, Math.round(Number(d?.seconds ?? 0) || 0));
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) gDailyMap[dateStr] = secs;
        }
      }
      db.prepare(
        `INSERT INTO crosspoint_global_stats (
          id, user_id, device_id, counter_id, device_name,
          sessions, seconds, pages, completed, tod_json, dow_json,
          anchor_day, history_b64, streak, daily_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
        ON CONFLICT(user_id, device_id, counter_id) DO UPDATE SET
          device_name = excluded.device_name,
          sessions = MAX(crosspoint_global_stats.sessions, excluded.sessions),
          seconds = MAX(crosspoint_global_stats.seconds, excluded.seconds),
          pages = MAX(crosspoint_global_stats.pages, excluded.pages),
          completed = MAX(crosspoint_global_stats.completed, excluded.completed),
          tod_json = excluded.tod_json,
          dow_json = excluded.dow_json,
          streak = MAX(crosspoint_global_stats.streak, excluded.streak),
          daily_json = excluded.daily_json,
          updated_at = excluded.updated_at`
      ).run(
        `cpg_${crypto.randomBytes(6).toString('hex')}`,
        user.id,
        deviceKey,
        counterId,
        deviceName,
        gSessions,
        gSeconds,
        gPages,
        gCompleted,
        JSON.stringify(sanitizeNumberArray(g.tod, 4)),
        JSON.stringify(sanitizeNumberArray(g.dow, 7)),
        gStreak,
        JSON.stringify(gDailyMap),
        nowSec
      );
    }
  });

  tx();

  if (sessionsImported > 0 || booksProcessed > 0) {
    syncActiveCharacterForUser(user.id);
  }

  res.json({
    ok: true,
    version: 1,
    ...(pluginBookDoc ? {document: pluginBookDoc} : {}),
    until: nowSec,
    counter_ids: 1,
    accepted: isPluginV1Payload ? pluginAcceptedPages : sessionsImported,
    books_processed: booksProcessed,
    sessions_imported: sessionsImported,
    sessions_skipped: sessionsSkipped,
    accepted_session_ids: acknowledgedIds,
    acknowledged_ids: acknowledgedIds,
  });
};
