import crypto from 'crypto';
import fs from 'fs';
import {db, findBookByDocumentMd5, md5Hex} from './db.ts';
import {syncActiveCharacterForUser} from './gamification.ts';

export interface CrosspointImportSummary {
  booksScanned: number;
  booksMatched: number;
  sessionsImported: number;
  sessionsSkipped: number;
  totalImportedMinutes: number;
}

/**
 * Imports a CrossPoint `reading_sessions.jsonl` log file (`/.crosspoint/reading_sessions.jsonl`),
 * matching books via document hash or title and deduplicating across repeated imports.
 */
export function importCrosspointSessionsJsonl(
  jsonlFilePath: string,
  userId?: string | null,
  deviceName = 'Xteink (CrossPoint)',
  options: {deleteAfterImport?: boolean} = {}
): CrosspointImportSummary {
  const deleteOriginal = options.deleteAfterImport !== false;
  try {
    const content = fs.readFileSync(jsonlFilePath, 'utf8');
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const insertSession = db.prepare(`
      INSERT INTO reading_sessions (
        id, book_id, document_md5, user_id, device_name, device_type,
        started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
        source, dedupe_key
      ) VALUES (?, ?, ?, ?, ?, 'xteink', ?, ?, ?, ?, ?, ?, 'crosspoint_jsonl', ?)
      ON CONFLICT(dedupe_key) DO UPDATE SET
        ended_at = MAX(reading_sessions.ended_at, excluded.ended_at),
        duration_seconds = MAX(reading_sessions.duration_seconds, excluded.duration_seconds),
        progress_end = COALESCE(excluded.progress_end, reading_sessions.progress_end),
        book_id = COALESCE(reading_sessions.book_id, excluded.book_id),
        user_id = COALESCE(reading_sessions.user_id, excluded.user_id)
    `);

    const matchedDocs = new Set<string>();
    const uniqueDocs = new Set<string>();
    let sessionsImported = 0;
    let sessionsClaimed = 0;
    let sessionsSkipped = 0;
    let totalSecondsImported = 0;

    const tx = db.transaction(() => {
      for (const line of lines) {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(line) as Record<string, unknown>;
        } catch {
          continue;
        }

        const doc = String(parsed.doc || parsed.document || '').trim();
        const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
        const startedAt = Math.round(Number(parsed.start ?? parsed.started_at ?? 0));
        const secs = Math.round(Number(parsed.secs ?? parsed.seconds ?? parsed.active_seconds ?? 0));
        if (!Number.isFinite(startedAt) || startedAt <= 0 || !Number.isFinite(secs) || secs <= 0) {
          continue;
        }

        const docKey = doc || title || `ts_${startedAt}`;
        uniqueDocs.add(docKey);

        const matched = findBookByDocumentMd5(doc, title ? {title} : undefined);
        if (matched) matchedDocs.add(docKey);

        const fromRaw = parsed.from !== undefined ? Number(parsed.from) : null;
        const toRaw = parsed.to !== undefined ? Number(parsed.to) : null;
        const pStart =
          fromRaw !== null && Number.isFinite(fromRaw)
            ? Math.max(0, Math.min(1, fromRaw > 1 && fromRaw <= 100 ? fromRaw / 100 : fromRaw))
            : null;
        const pEnd =
          toRaw !== null && Number.isFinite(toRaw)
            ? Math.max(0, Math.min(1, toRaw > 1 && toRaw <= 100 ? toRaw / 100 : toRaw))
            : null;

        const endedAt = Math.round(Number(parsed.ended_at ?? startedAt + secs));
        const pagesRead = Math.max(0, Math.round(Number(parsed.pages ?? 0) || 0));
        const dedupeKey = `cp_jsonl:${deviceName}:${docKey}:${startedAt}`;

        const existing = db
          .prepare('SELECT id, user_id, duration_seconds FROM reading_sessions WHERE dedupe_key = ?')
          .get(dedupeKey) as
          | {id: string; user_id: string | null; duration_seconds: number}
          | undefined;

        if (existing && existing.duration_seconds >= secs) {
          if (userId && !existing.user_id) {
            db.prepare(
              'UPDATE reading_sessions SET user_id = ? WHERE id = ? AND user_id IS NULL'
            ).run(userId, existing.id);
            sessionsClaimed++;
          } else {
            sessionsSkipped++;
          }
          continue;
        }

        insertSession.run(
          `ses_${crypto.randomBytes(6).toString('hex')}`,
          matched?.id || null,
          doc || null,
          userId || null,
          deviceName,
          startedAt,
          endedAt,
          secs,
          pagesRead,
          pStart,
          pEnd,
          dedupeKey
        );

        sessionsImported++;
        totalSecondsImported += secs;
      }
    });

    tx();

    if (userId && (sessionsImported > 0 || sessionsClaimed > 0)) {
      syncActiveCharacterForUser(userId);
    }

    return {
      booksScanned: uniqueDocs.size,
      booksMatched: matchedDocs.size,
      sessionsImported,
      sessionsSkipped,
      totalImportedMinutes: Math.round(totalSecondsImported / 60),
    };
  } finally {
    if (deleteOriginal && fs.existsSync(jsonlFilePath)) {
      try {
        fs.unlinkSync(jsonlFilePath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

export interface XteinkSessionPayload {
  username?: string;
  auth_key?: string;
  device_name?: string;
  device_id?: string;
  document_md5?: string;
  book_id?: string;
  title?: string;
  started_at?: number;
  ended_at?: number;
  duration_seconds: number;
  pages_read?: number;
  progress_start?: number;
  progress_end?: number;
  current_progress?: string;
}

export function ingestXteinkSession(
  payload: XteinkSessionPayload,
  headerUser?: string,
  headerAuthKey?: string
) {
  const username = (headerUser || payload.username || '').trim();
  const authKey = (headerAuthKey || payload.auth_key || '').trim();

  let userId: string | null = null;
  if (username) {
    const userRow = db
      .prepare('SELECT id, password_md5 FROM kosync_users WHERE username = ?')
      .get(username) as {id: string; password_md5: string} | undefined;

    if (!userRow) {
      return {error: 'Unknown Kosync user', status: 401 as const};
    }

    if (authKey) {
      const candidateMd5 = /^[a-f0-9]{32}$/i.test(authKey)
        ? authKey.toLowerCase()
        : md5Hex(authKey);
      const bufA = Buffer.from(candidateMd5, 'utf8');
      const bufB = Buffer.from(userRow.password_md5.toLowerCase(), 'utf8');
      if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
        return {error: 'Invalid auth key', status: 401 as const};
      }
    }
    userId = userRow.id;
  }

  const durationSeconds = Math.max(1, Math.round(Number(payload.duration_seconds) || 0));
  if (!durationSeconds || Number.isNaN(durationSeconds)) {
    return {error: 'duration_seconds must be a positive number', status: 400 as const};
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const endedAt = payload.ended_at ? Math.round(Number(payload.ended_at)) : nowSec;
  const startedAt = payload.started_at
    ? Math.round(Number(payload.started_at))
    : endedAt - durationSeconds;

  let book = payload.book_id
    ? (db.prepare('SELECT id, title, partial_md5 FROM books WHERE id = ?').get(payload.book_id) as
        | {id: string; title: string; partial_md5: string | null}
        | undefined)
    : undefined;

  if (!book && payload.document_md5) {
    const found = findBookByDocumentMd5(payload.document_md5.trim());
    if (found) {
      book = {id: found.id, title: found.title, partial_md5: payload.document_md5.trim()};
    }
  }

  if (!book && payload.title) {
    book = db
      .prepare('SELECT id, title, partial_md5 FROM books WHERE lower(title) = lower(?) LIMIT 1')
      .get(payload.title.trim()) as
      | {id: string; title: string; partial_md5: string | null}
      | undefined;
  }

  const deviceName = (payload.device_name || 'Xteink X4 (CrossPoint)').trim().slice(0, 100);
  const documentMd5 = payload.document_md5?.trim() || book?.partial_md5 || null;
  const pagesRead = Math.max(0, Math.round(Number(payload.pages_read) || 0));
  const pStart =
    payload.progress_start !== undefined ? Math.max(0, Math.min(1, Number(payload.progress_start))) : null;
  const pEnd =
    payload.progress_end !== undefined ? Math.max(0, Math.min(1, Number(payload.progress_end))) : null;

  const sessionId = `ses_${crypto.randomBytes(6).toString('hex')}`;
  const dedupeKey = `xteink:${deviceName}:${documentMd5 || book?.id || 'unknown'}:${startedAt}`;

  db.prepare(
    `INSERT INTO reading_sessions (
      id, book_id, document_md5, user_id, device_name, device_type,
      started_at, ended_at, duration_seconds, pages_read, progress_start, progress_end,
      source, dedupe_key
    ) VALUES (?, ?, ?, ?, ?, 'xteink', ?, ?, ?, ?, ?, ?, 'xteink_webhook', ?)
    ON CONFLICT(dedupe_key) DO UPDATE SET
      ended_at = excluded.ended_at,
      duration_seconds = excluded.duration_seconds,
      pages_read = excluded.pages_read,
      progress_end = excluded.progress_end`
  ).run(
    sessionId,
    book?.id || null,
    documentMd5,
    userId,
    deviceName,
    startedAt,
    endedAt,
    durationSeconds,
    pagesRead,
    pStart,
    pEnd,
    dedupeKey
  );

  // If progress_end and userId are available, also keep sync_progress up to date
  if (userId && documentMd5 && pEnd !== null) {
    db.prepare(
      `INSERT INTO sync_progress (id, user_id, document_md5, book_id, progress, percentage, device, device_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, document_md5) DO UPDATE SET
         book_id = COALESCE(excluded.book_id, sync_progress.book_id),
         progress = excluded.progress,
         percentage = excluded.percentage,
         device = excluded.device,
         device_id = excluded.device_id,
         updated_at = excluded.updated_at`
    ).run(
      `prog_${crypto.randomBytes(6).toString('hex')}`,
      userId,
      documentMd5,
      book?.id || null,
      payload.current_progress || `${Math.round(pEnd * 100)}%`,
      pEnd,
      deviceName,
      payload.device_id || 'xteink',
      endedAt
    );
  }

  syncActiveCharacterForUser(userId);

  return {
    status: 201 as const,
    sessionId,
    matchedBookId: book?.id || null,
    matchedBookTitle: book?.title || null,
  };
}
