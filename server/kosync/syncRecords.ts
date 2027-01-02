import crypto from 'crypto';
import {db, isProgressInferenceEnabled, type BookMatchMetadata} from '../db.ts';
import {syncActiveCharacterForUser} from '../gamification.ts';
import {resolveBookAndMetadataForSync} from './booksMatching.ts';

export function upsertSyncDocumentRecord(params: {
  userId: string;
  documentMd5: string;
  bookId?: string | null;
  title?: string | null;
  author?: string | null;
  filename?: string | null;
  filesize?: number | null;
  pageCount?: number | null;
  nowSec: number;
}): void {
  const {userId, documentMd5, bookId, title, author, filename, filesize, pageCount, nowSec} =
    params;
  if (!documentMd5) return;

  const cleanTitle = title ? title.trim().slice(0, 500) : null;
  const cleanAuthor = author ? author.trim().slice(0, 500) : null;
  const cleanFilename = filename ? filename.trim().slice(0, 500) : null;
  const cleanFilesize =
    typeof filesize === 'number' && Number.isFinite(filesize) && filesize > 0
      ? Math.round(filesize)
      : null;
  const cleanPageCount =
    typeof pageCount === 'number' && Number.isFinite(pageCount) && pageCount > 0
      ? Math.round(pageCount)
      : null;

  db.prepare(
    `INSERT INTO sync_documents (
       user_id, document_md5, book_id, title, author, filename, filesize, page_count, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, document_md5) DO UPDATE SET
       book_id = COALESCE(excluded.book_id, sync_documents.book_id),
       title = COALESCE(NULLIF(excluded.title, ''), sync_documents.title),
       author = COALESCE(NULLIF(excluded.author, ''), sync_documents.author),
       filename = COALESCE(NULLIF(excluded.filename, ''), sync_documents.filename),
       filesize = COALESCE(excluded.filesize, sync_documents.filesize),
       page_count = COALESCE(excluded.page_count, sync_documents.page_count),
       updated_at = excluded.updated_at`
  ).run(
    userId,
    documentMd5,
    bookId || null,
    cleanTitle,
    cleanAuthor,
    cleanFilename,
    cleanFilesize,
    cleanPageCount,
    nowSec
  );
}

export function computeReadingStreakPayload(userId: string, tzOffsetMinutes: number) {
  const HISTORY_DAYS = 730;
  const HISTORY_BYTES = 92; // Math.ceil(730 / 8)
  const DAY_MS = 86400000;
  const EPOCH_MS = Date.UTC(2000, 0, 1);
  const today = Math.floor((Date.now() - tzOffsetMinutes * 60000 - EPOCH_MS) / DAY_MS);

  const activeDays = new Set<number>();

  const sessionDays = db
    .prepare(
      `SELECT DISTINCT date(started_at - (? * 60), 'unixepoch') as day
       FROM reading_sessions
       WHERE user_id = ? AND duration_seconds > 0`
    )
    .all(tzOffsetMinutes, userId) as Array<{day: string}>;

  for (const row of sessionDays) {
    const day = Math.floor((Date.parse(`${row.day}T00:00:00Z`) - EPOCH_MS) / DAY_MS);
    if (Number.isInteger(day) && day >= 0 && day <= today) activeDays.add(day);
  }

  const cpGlobals = db
    .prepare('SELECT anchor_day, history_b64, daily_json FROM crosspoint_global_stats WHERE user_id = ?')
    .all(userId) as Array<{
    anchor_day: number | null;
    history_b64: string | null;
    daily_json: string;
  }>;

  for (const g of cpGlobals) {
    if (g.anchor_day && g.anchor_day > 0 && g.history_b64) {
      const buf = Buffer.from(g.history_b64, 'base64');
      const maxBits = Math.min(HISTORY_DAYS, buf.length * 8);
      for (let n = 0; n < maxBits; n++) {
        const day = g.anchor_day - n;
        if (day >= 0 && day <= today && (buf[n >> 3] & (1 << (n & 7))) !== 0) {
          activeDays.add(day);
        }
      }
    }
    if (g.daily_json) {
      try {
        const daily = JSON.parse(g.daily_json) as Record<string, number>;
        for (const [dateStr, secs] of Object.entries(daily)) {
          if (secs > 0) {
            const day = Math.floor((Date.parse(`${dateStr}T00:00:00Z`) - EPOCH_MS) / DAY_MS);
            if (Number.isInteger(day) && day >= 0 && day <= today) activeDays.add(day);
          }
        }
      } catch {
        // Ignore malformed JSON
      }
    }
  }

  const history = Buffer.alloc(HISTORY_BYTES);
  let longest = 0;
  let run = 0;
  let previous = -2;
  const sorted = [...activeDays].sort((a, b) => a - b);
  const activeDayKeys: string[] = [];
  for (const day of sorted) {
    activeDayKeys.push(new Date(EPOCH_MS + day * DAY_MS).toISOString().slice(0, 10));
    run = day === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
    const bit = today - day;
    if (bit >= 0 && bit < HISTORY_DAYS) {
      history[bit >> 3] |= 1 << (bit & 7);
    }
  }

  let currentStreak = 0;
  for (let bit = activeDays.has(today) ? 0 : 1; bit < HISTORY_DAYS; bit++) {
    if ((history[bit >> 3] & (1 << (bit & 7))) === 0) break;
    currentStreak++;
  }

  return {
    v: 1,
    anchor_day: Math.max(1, Math.min(36524, today)),
    streak: longest,
    current_streak: currentStreak,
    history_b64: history.toString('base64'),
    activeDayKeys,
  };
}

export function touchKosyncActivity(
  userId: string,
  documentMd5: string,
  deviceName: string,
  nowSec: number,
  percentage?: number
): {opened_at: number; last_sync_at: number; last_percentage: number | null} | undefined {
  const existing = db
    .prepare(
      'SELECT opened_at, last_sync_at, last_percentage FROM kosync_activity WHERE user_id = ? AND document_md5 = ?'
    )
    .get(userId, documentMd5) as
    | {opened_at: number; last_sync_at: number; last_percentage: number | null}
    | undefined;

  const ACTIVE_GAP_SEC = 2700;
  const openedAt =
    existing && nowSec - existing.last_sync_at <= ACTIVE_GAP_SEC ? existing.opened_at : nowSec;

  db.prepare(
    `INSERT INTO kosync_activity (user_id, document_md5, device_name, opened_at, last_sync_at, last_percentage)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, document_md5) DO UPDATE SET
       device_name = CASE WHEN excluded.device_name != '' THEN excluded.device_name ELSE kosync_activity.device_name END,
       opened_at = CASE WHEN excluded.last_sync_at - kosync_activity.last_sync_at <= ? THEN kosync_activity.opened_at ELSE excluded.opened_at END,
       last_sync_at = excluded.last_sync_at,
       last_percentage = COALESCE(excluded.last_percentage, kosync_activity.last_percentage)`
  ).run(
    userId,
    documentMd5,
    deviceName,
    openedAt,
    nowSec,
    percentage ?? existing?.last_percentage ?? null,
    ACTIVE_GAP_SEC
  );

  return existing;
}

export function reconcileInferredSessionsForMeasuredWindow(params: {
  userId: string;
  bookId: string | null;
  documentMd5s: string[];
  startedAt: number;
  endedAt: number;
  padBeforeSec?: number;
  padAfterSec?: number;
}): number {
  const {
    userId,
    bookId,
    documentMd5s,
    startedAt,
    endedAt,
    padBeforeSec = 900,
    padAfterSec = 900,
  } = params;

  const docs = new Set<string>();
  for (const d of documentMd5s) {
    const clean = String(d || '').trim().toLowerCase();
    if (clean) docs.add(clean);
  }

  if (bookId) {
    const aliasRows = db
      .prepare('SELECT lower(document_md5) as doc FROM book_document_aliases WHERE book_id = ?')
      .all(bookId) as Array<{doc: string}>;
    for (const r of aliasRows) {
      if (r.doc) docs.add(r.doc);
    }
    const syncDocRows = db
      .prepare('SELECT lower(document_md5) as doc FROM sync_documents WHERE user_id = ? AND book_id = ?')
      .all(userId, bookId) as Array<{doc: string}>;
    for (const r of syncDocRows) {
      if (r.doc) docs.add(r.doc);
    }
    const bookRow = db
      .prepare('SELECT lower(partial_md5) as p, lower(full_md5) as f FROM books WHERE id = ?')
      .get(bookId) as {p: string | null; f: string | null} | undefined;
    if (bookRow?.p) docs.add(bookRow.p);
    if (bookRow?.f) docs.add(bookRow.f);
  }

  const docList = Array.from(docs);
  if (docList.length === 0 && !bookId) return 0;

  const clauses: string[] = [];
  const queryParams: unknown[] = [userId, startedAt - padBeforeSec, endedAt + padAfterSec];

  if (docList.length > 0) {
    clauses.push(`lower(document_md5) IN (${docList.map(() => '?').join(',')})`);
    queryParams.push(...docList);
  }
  if (bookId) {
    clauses.push('book_id = ?');
    queryParams.push(bookId);
  }

  const res = db
    .prepare(
      `DELETE FROM reading_sessions
       WHERE user_id = ?
         AND source = 'kosync_inferred'
         AND ended_at >= ?
         AND started_at <= ?
         AND (${clauses.join(' OR ')})`
    )
    .run(...queryParams);

  return res.changes;
}

export function recordKosyncSessionInference(params: {
  userId: string;
  bookId: string | null;
  pageCount: number;
  documentMd5: string;
  deviceName: string;
  deviceType: 'koreader' | 'xteink' | 'web';
  prevPercentage: number | null;
  prevProgress: string | null;
  newPercentage: number;
  newProgress: string;
  explicitDurationSec?: number | null;
  explicitPagesRead?: number | null;
  nowSec: number;
}): void {
  const {
    userId,
    bookId,
    pageCount,
    documentMd5,
    deviceName,
    deviceType,
    prevPercentage,
    prevProgress,
    newPercentage,
    newProgress,
    explicitDurationSec,
    explicitPagesRead,
    nowSec,
  } = params;

  const hasExplicitDuration = Boolean(explicitDurationSec && explicitDurationSec > 0);
  if (!hasExplicitDuration && !isProgressInferenceEnabled()) {
    // Only record measured stats (CrossPoint 2.0 / KOReader sqlite / explicit webhooks) unless fallback estimation is enabled
    return;
  }

  const IDLE_WINDOW_SEC = 900;
  const MAX_WALL_CLOCK_SEC = 1800;

  const prevActivity = db
    .prepare(
      'SELECT opened_at, last_sync_at, last_percentage FROM kosync_activity WHERE user_id = ? AND document_md5 = ?'
    )
    .get(userId, documentMd5) as
    | {opened_at: number; last_sync_at: number; last_percentage: number | null}
    | undefined;

  touchKosyncActivity(userId, documentMd5, deviceName, nowSec, newPercentage);

  const recentExplicitCrosspoint = db
    .prepare(
      `SELECT 1 FROM reading_sessions
       WHERE user_id = ?
         AND source IN ('crosspoint_sessions', 'crosspoint_book_stats', 'crosspoint_koreader', 'sqlite_import')
         AND ended_at >= ?
         AND started_at <= ?
         AND (lower(document_md5) = lower(?) OR (? IS NOT NULL AND book_id = ?))
       LIMIT 1`
    )
    .get(userId, nowSec - 2700, nowSec + 300, documentMd5, bookId, bookId);
  if (recentExplicitCrosspoint && !hasExplicitDuration) {
    return;
  }

  const recentSession = db
    .prepare(
      `SELECT id, started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end, book_id
       FROM reading_sessions
       WHERE user_id = ? AND source = 'kosync_inferred'
         AND ended_at >= ?
         AND (device_name = ? OR ended_at >= ?)
         AND (lower(document_md5) = lower(?) OR (? IS NOT NULL AND book_id = ?))
       ORDER BY ended_at DESC LIMIT 1`
    )
    .get(
      userId,
      nowSec - IDLE_WINDOW_SEC,
      deviceName,
      nowSec - 120,
      documentMd5,
      bookId,
      bookId
    ) as
    | {
        id: string;
        started_at: number;
        ended_at: number;
        duration_seconds: number;
        pages_read: number;
        progress_start: number | null;
        progress_end: number | null;
        book_id: string | null;
      }
    | undefined;

  if (recentSession && !hasExplicitDuration) {
    const prevEnd = recentSession.progress_end ?? newPercentage;
    const deltaPct = Math.max(0, newPercentage - prevEnd);
    const progressChanged =
      Math.abs(newPercentage - prevEnd) >= 0.0005 ||
      (prevProgress !== null && prevProgress !== newProgress);

    // Ignore immediate write_alias echoes or rapid unchanged position re-pushes
    if (
      (nowSec - recentSession.ended_at <= 5 && Math.abs(newPercentage - prevEnd) < 0.0005) ||
      (!progressChanged && nowSec - recentSession.ended_at < 60)
    ) {
      if (bookId && !recentSession.book_id) {
        db.prepare('UPDATE reading_sessions SET book_id = ? WHERE id = ?').run(bookId, recentSession.id);
      }
      return;
    }

    const estPages =
      explicitPagesRead !== undefined && explicitPagesRead !== null
        ? Math.max(0, explicitPagesRead)
        : Math.max(0, Math.round(deltaPct * Math.max(100, pageCount)));
    const wallDelta = Math.max(15, Math.min(IDLE_WINDOW_SEC, nowSec - recentSession.ended_at));
    // Never let a cross-device sync jump or page jump add more than the actual wall clock window
    const pageEstSec = estPages > 0 ? Math.min(wallDelta + 60, estPages * 35) : 15;
    const deltaSec = Math.min(IDLE_WINDOW_SEC, Math.max(wallDelta, pageEstSec));

    db.prepare(
      `UPDATE reading_sessions
       SET ended_at = MAX(ended_at, ?), duration_seconds = duration_seconds + ?, pages_read = pages_read + ?, progress_end = ?, book_id = COALESCE(book_id, ?)
       WHERE id = ?`
    ).run(nowSec, deltaSec, estPages, newPercentage, bookId, recentSession.id);
    return;
  }

  const startPct = prevPercentage !== null ? prevPercentage : newPercentage;
  const deltaPct = Math.max(0, newPercentage - startPct);
  const progressChanged =
    prevPercentage !== null
      ? Math.abs(newPercentage - prevPercentage) >= 0.0005 ||
        (prevProgress !== null && prevProgress !== newProgress)
      : newPercentage > 0;

  if (!hasExplicitDuration && !progressChanged) {
    return;
  }

  const estPages =
    explicitPagesRead !== undefined && explicitPagesRead !== null
      ? Math.max(1, explicitPagesRead)
      : Math.max(deltaPct > 0 || progressChanged ? 1 : 0, Math.round(deltaPct * Math.max(100, pageCount)));

  let initialDuration: number;
  if (hasExplicitDuration) {
    initialDuration = Math.max(10, Math.min(10800, Math.round(explicitDurationSec!)));
  } else {
    const wallSinceOpen =
      prevActivity && nowSec > prevActivity.opened_at
        ? Math.min(MAX_WALL_CLOCK_SEC, nowSec - prevActivity.opened_at)
        : 0;
    const pageBasedDuration = estPages > 0 ? Math.min(MAX_WALL_CLOCK_SEC, estPages * 45) : 60;
    if (wallSinceOpen >= 15 && wallSinceOpen <= MAX_WALL_CLOCK_SEC) {
      initialDuration = Math.max(wallSinceOpen, Math.min(wallSinceOpen + 60, pageBasedDuration));
    } else {
      initialDuration = Math.max(60, Math.min(900, pageBasedDuration));
    }
  }

  const startedAt = nowSec - initialDuration;

  db.prepare(
    `INSERT INTO reading_sessions (
      id, book_id, document_md5, user_id, device_name, device_type,
      started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
      source, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `ses_${crypto.randomBytes(6).toString('hex')}`,
    bookId,
    documentMd5,
    userId,
    deviceName,
    deviceType,
    startedAt,
    nowSec,
    initialDuration,
    estPages,
    startPct,
    newPercentage,
    hasExplicitDuration ? 'crosspoint_sessions' : 'kosync_inferred',
    `kosync_${userId}_${documentMd5}_${nowSec}`
  );
}

export function upsertKosyncProgress(params: {
  userId: string;
  documentMd5: string;
  progress: string;
  percentage: number;
  positionJson?: string | null;
  device: string;
  deviceId: string;
  deviceType: 'koreader' | 'xteink' | 'web';
  metadata?: BookMatchMetadata;
  explicitDurationSec?: number | null;
  explicitPagesRead?: number | null;
  timestampSec: number;
}) {
  const {
    userId,
    documentMd5,
    progress,
    percentage,
    positionJson,
    device,
    deviceId,
    deviceType,
    metadata,
    explicitDurationSec,
    explicitPagesRead,
    timestampSec,
  } = params;

  const {canonicalDoc, matched: matchedBook} = resolveBookAndMetadataForSync(
    userId,
    documentMd5,
    metadata
  );

  const prev = db
    .prepare('SELECT percentage, progress FROM sync_progress WHERE user_id = ? AND document_md5 = ?')
    .get(userId, canonicalDoc) as {percentage: number; progress: string} | undefined;

  const nextSeqRow = db
    .prepare('SELECT COALESCE(MAX(change_seq), 0) + 1 as next_seq FROM sync_progress WHERE user_id = ?')
    .get(userId) as {next_seq: number};
  const nextSeq = nextSeqRow?.next_seq || 1;

  const effectiveProgress = progress || prev?.progress || `${Math.round(percentage * 100)}%`;

  db.prepare(
    `INSERT INTO sync_progress (id, user_id, document_md5, book_id, progress, percentage, position_json, change_seq, device, device_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, document_md5) DO UPDATE SET
       book_id = COALESCE(excluded.book_id, sync_progress.book_id),
       progress = excluded.progress,
       percentage = excluded.percentage,
       position_json = COALESCE(excluded.position_json, sync_progress.position_json),
       change_seq = excluded.change_seq,
       device = excluded.device,
       device_id = excluded.device_id,
       updated_at = excluded.updated_at`
  ).run(
    `prog_${crypto.randomBytes(6).toString('hex')}`,
    userId,
    canonicalDoc,
    matchedBook?.id || null,
    effectiveProgress,
    percentage,
    positionJson ?? null,
    nextSeq,
    device,
    deviceId,
    timestampSec
  );

  if (metadata || matchedBook) {
    upsertSyncDocumentRecord({
      userId,
      documentMd5: canonicalDoc,
      bookId: matchedBook?.id || null,
      title: metadata?.title || null,
      author: metadata?.authors || null,
      filename: metadata?.filename || null,
      pageCount: matchedBook?.page_count || null,
      nowSec: timestampSec,
    });
  }

  recordKosyncSessionInference({
    userId,
    bookId: matchedBook?.id || null,
    pageCount: matchedBook?.page_count || 200,
    documentMd5: canonicalDoc,
    deviceName: device,
    deviceType,
    prevPercentage: prev ? prev.percentage : null,
    prevProgress: prev ? prev.progress : null,
    newPercentage: percentage,
    newProgress: effectiveProgress,
    explicitDurationSec,
    explicitPagesRead,
    nowSec: timestampSec,
  });

  syncActiveCharacterForUser(userId);

  return {matchedBook, timestampSec};
}
