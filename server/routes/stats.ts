import express from 'express';
import {type Request, type Response} from 'express';
import {db} from '../db.ts';
import {inferDeviceType} from '../kosync/utils.ts';
import {COMPLETION_THRESHOLD} from '../../shared/constants.ts';

const router = express.Router();

router.get('/api/stats/overview', (req: Request, res: Response) => {
  const userId = req.query.userId ? String(req.query.userId) : null;
  const rawTz = req.query.tz !== undefined ? Number(req.query.tz) : Number.NaN;
  const tzOffsetMinutes =
    Number.isFinite(rawTz) && Math.abs(rawTz) <= 14 * 60 ? Math.round(rawTz) : null;
  const userFilter = userId ? 'WHERE rs.user_id = ?' : '';
  const userParams = userId ? [userId] : [];

  const totals = db
    .prepare(
      `SELECT COUNT(*) as session_count,
              COALESCE(SUM(duration_seconds), 0) as total_seconds,
              COALESCE(SUM(pages_read), 0) as total_pages_read
       FROM reading_sessions rs ${userFilter}`
    )
    .get(...userParams) as {session_count: number; total_seconds: number; total_pages_read: number};

  const bookCount = (db.prepare('SELECT COUNT(*) as cnt FROM books').get() as {cnt: number}).cnt;

  const byDevice = db
    .prepare(
      `SELECT rs.device_name, rs.device_type,
              COUNT(*) as sessions,
              COALESCE(SUM(rs.duration_seconds), 0) as total_seconds,
              COALESCE(SUM(rs.pages_read), 0) as pages_read,
              MAX(rs.ended_at) as last_active_at
       FROM reading_sessions rs
       ${userFilter}
       GROUP BY rs.device_name, rs.device_type
       ORDER BY total_seconds DESC`
    )
    .all(...userParams) as Array<{
    device_name: string;
    device_type: string;
    sessions: number;
    total_seconds: number;
    pages_read: number;
    last_active_at: number;
  }>;

  const recentSessions = db
    .prepare(
      `SELECT rs.*, b.title as book_title, b.authors as book_authors, ku.username
       FROM reading_sessions rs
       LEFT JOIN books b ON rs.book_id = b.id
       LEFT JOIN kosync_users ku ON rs.user_id = ku.id
       ${userFilter}
       ORDER BY rs.started_at DESC
       LIMIT 40`
    )
    .all(...userParams);

  // Daily reading minutes over the last 14 days (aligned to client timezone when provided)
  const fifteenDaysAgo = Math.floor(Date.now() / 1000) - 15 * 86400;
  const dayExpr =
    tzOffsetMinutes !== null
      ? "date(rs.started_at - (? * 60), 'unixepoch')"
      : "date(rs.started_at, 'unixepoch', 'localtime')";
  const dailyCondition = userId
    ? 'WHERE rs.started_at >= ? AND rs.user_id = ?'
    : 'WHERE rs.started_at >= ?';
  const dailyParams: unknown[] =
    tzOffsetMinutes !== null
      ? [tzOffsetMinutes, fifteenDaysAgo, ...(userId ? [userId] : [])]
      : [fifteenDaysAgo, ...(userId ? [userId] : [])];

  const dailyRows = db
    .prepare(
      `SELECT ${dayExpr} as day,
              COALESCE(SUM(rs.duration_seconds), 0) as total_seconds,
              COALESCE(SUM(rs.pages_read), 0) as pages_read,
              COUNT(*) as sessions
       FROM reading_sessions rs
       ${dailyCondition}
       GROUP BY day
       ORDER BY day ASC`
    )
    .all(...dailyParams) as Array<{
    day: string;
    total_seconds: number;
    pages_read: number;
    sessions: number;
  }>;

  // Per-device daily breakdown from reading_sessions so uncovered CrossPoint daily_json doesn't double-count
  const dailyByDeviceRows = db
    .prepare(
      `SELECT ${dayExpr} as day,
              rs.device_name,
              COALESCE(SUM(rs.duration_seconds), 0) as total_seconds
       FROM reading_sessions rs
       ${dailyCondition}
       GROUP BY day, rs.device_name`
    )
    .all(...dailyParams) as Array<{day: string; device_name: string; total_seconds: number}>;

  const deviceDayMap = new Map<string, Map<string, number>>();
  for (const row of dailyByDeviceRows) {
    const devKey = row.device_name.toLowerCase();
    const map = deviceDayMap.get(devKey) || new Map<string, number>();
    map.set(row.day, (map.get(row.day) || 0) + row.total_seconds);
    deviceDayMap.set(devKey, map);
  }

  // Compute Time-of-Day & Day-of-Week from reading_sessions first
  const tod = [0, 0, 0, 0];
  const dow = [0, 0, 0, 0, 0, 0, 0];
  const allSes = db
    .prepare(`SELECT started_at, duration_seconds FROM reading_sessions rs ${userFilter}`)
    .all(...userParams) as Array<{started_at: number; duration_seconds: number}>;
  for (const s of allSes) {
    let hr: number;
    let dowIdx: number;
    if (tzOffsetMinutes !== null) {
      const shifted = new Date((s.started_at - tzOffsetMinutes * 60) * 1000);
      hr = shifted.getUTCHours();
      dowIdx = (shifted.getUTCDay() + 6) % 7;
    } else {
      const dt = new Date(s.started_at * 1000);
      hr = dt.getHours();
      dowIdx = (dt.getDay() + 6) % 7;
    }
    const todIdx = hr >= 5 && hr < 12 ? 0 : hr >= 12 && hr < 17 ? 1 : hr >= 17 && hr < 22 ? 2 : 3;
    tod[todIdx] += s.duration_seconds;
    dow[dowIdx] += s.duration_seconds;
  }

  // Aggregate CrossPoint 2.0 global stats (deduplicated per user+device_id; take highest counter if multiple)
  const rawCpRows = db
    .prepare(
      `SELECT user_id, device_id, device_name, sessions, seconds, pages, completed, tod_json, dow_json, streak, daily_json, updated_at
       FROM crosspoint_global_stats
       ${userId ? 'WHERE user_id = ?' : ''}
       ORDER BY seconds DESC, updated_at DESC`
    )
    .all(...userParams) as Array<{
    user_id: string;
    device_id: string;
    device_name: string;
    sessions: number;
    seconds: number;
    pages: number;
    completed: number;
    tod_json: string;
    dow_json: string;
    streak: number;
    daily_json: string;
    updated_at: number;
  }>;

  const cpByDeviceKey = new Map<string, (typeof rawCpRows)[number]>();
  for (const row of rawCpRows) {
    const key = `${row.user_id}:${(row.device_id || row.device_name).toLowerCase()}`;
    if (!cpByDeviceKey.has(key)) {
      cpByDeviceKey.set(key, row);
    }
  }
  const cpRows = Array.from(cpByDeviceKey.values());

  let maxStreak = 0;
  let completedBooks = 0;
  let cpGlobalExtraSessions = 0;
  let cpGlobalExtraPages = 0;
  let cpUncoveredSeconds = 0;
  const dailyMap = new Map(dailyRows.map((d) => [d.day, d]));

  for (const cp of cpRows) {
    maxStreak = Math.max(maxStreak, cp.streak);
    completedBooks += cp.completed;
    cpGlobalExtraSessions += cp.sessions;
    cpGlobalExtraPages += cp.pages;

    const cpType = inferDeviceType(cp.device_name, cp.device_id);
    const cpNameLower = cp.device_name.toLowerCase();
    const cpIdLower = cp.device_id.toLowerCase();

    let matchingDevices = byDevice.filter(
      (d) =>
        d.device_name.toLowerCase() === cpNameLower ||
        (cpIdLower && cpIdLower !== 'crosspoint' && d.device_name.toLowerCase().includes(cpIdLower))
    );
    if (matchingDevices.length === 0) {
      const sameTypeDevices = byDevice.filter((d) => d.device_type === cpType);
      if (sameTypeDevices.length === 1) {
        matchingDevices = sameTypeDevices;
      }
    }

    const matchingDeviceSeconds = matchingDevices.reduce((sum, d) => sum + d.total_seconds, 0);
    const uncovered = Math.max(0, cp.seconds - matchingDeviceSeconds);

    if (uncovered > 0) {
      cpUncoveredSeconds += uncovered;

      if (matchingDevices.length === 0) {
        byDevice.push({
          device_name: cp.device_name,
          device_type: cpType,
          sessions: cp.sessions,
          total_seconds: uncovered,
          pages_read: cp.pages,
          last_active_at: cp.updated_at,
        });
      }

      if (matchingDeviceSeconds === 0) {
        try {
          const t = JSON.parse(cp.tod_json) as number[];
          for (let i = 0; i < 4; i++) tod[i] += Number(t[i] || 0);
        } catch {
          // Ignore
        }
        try {
          const w = JSON.parse(cp.dow_json) as number[];
          for (let i = 0; i < 7; i++) dow[i] += Number(w[i] || 0);
        } catch {
          // Ignore
        }
      }

      try {
        const dObj = JSON.parse(cp.daily_json) as Record<string, number>;
        for (const [dayKey, secs] of Object.entries(dObj)) {
          if (secs <= 0) continue;
          const coveredForDeviceOnDay = matchingDevices.reduce(
            (sum, d) => sum + (deviceDayMap.get(d.device_name.toLowerCase())?.get(dayKey) || 0),
            0
          );
          const extraOnDay = Math.max(0, secs - coveredForDeviceOnDay);
          if (extraOnDay <= 0) continue;
          const existing = dailyMap.get(dayKey);
          if (existing) {
            existing.total_seconds += extraOnDay;
          } else {
            const row = {day: dayKey, total_seconds: extraOnDay, pages_read: 0, sessions: 1};
            dailyMap.set(dayKey, row);
            dailyRows.push(row);
          }
        }
      } catch {
        // Ignore
      }
    }
  }
  dailyRows.sort((a, b) => a.day.localeCompare(b.day));

  const finishedCount = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT book_key) as cnt FROM (
           SELECT id as book_key FROM books WHERE is_completed = 1
           UNION
           SELECT COALESCE(book_id, document_md5) as book_key
           FROM sync_progress
           WHERE percentage >= ${COMPLETION_THRESHOLD} ${userId ? 'AND user_id = ?' : ''}
         )`
      )
      .get(...(userId ? [userId] : [])) as {cnt: number}
  ).cnt;

  const totalReadingSeconds = totals.total_seconds + cpUncoveredSeconds;
  const totalSessions = Math.max(totals.session_count, cpGlobalExtraSessions);
  const totalPagesRead = Math.max(totals.total_pages_read, cpGlobalExtraPages);

  res.json({
    summary: {
      totalBooks: bookCount,
      totalSessions,
      totalReadingSeconds,
      totalPagesRead,
      maxStreak,
      completedBooks: Math.max(completedBooks, finishedCount),
    },
    crosspointMetrics: {
      hasCrosspointStats: cpRows.length > 0,
      tod,
      dow,
      streak: maxStreak,
      completed: Math.max(completedBooks, finishedCount),
    },
    byDevice,
    recentSessions,
    dailyActivity: dailyRows,
  });
});

export const statsRouter = router;
