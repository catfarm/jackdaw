import {useEffect, useState} from 'react';
import type {KosyncUser, StatsOverview} from '../../shared/types';
import {formatDateTime, formatDuration} from '../utils/format';

interface StatsViewProps {
  users: KosyncUser[];
  onSelectBook: (bookId: string) => void;
  refreshTrigger: number;
}

export function StatsView({users, onSelectBook, refreshTrigger}: StatsViewProps) {
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredDay, setHoveredDay] = useState<{
    day: string;
    total_seconds: number;
    pages_read: number;
    sessions: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set('tz', String(new Date().getTimezoneOffset()));
        if (selectedUserId) params.set('userId', selectedUserId);
        const res = await fetch(`/api/stats/overview?${params.toString()}`);
        const data = await res.json();
        if (active) setStats(data);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [selectedUserId, refreshTrigger]);

  // Build continuous 14-day array
  const dailySeries = (() => {
    const map = new Map((stats?.dailyActivity || []).map((d) => [d.day, d]));
    const days: Array<{
      day: string;
      label: string;
      total_seconds: number;
      pages_read: number;
      sessions: number;
    }> = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400 * 1000);
      const yyyy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;
      const match = map.get(key);
      days.push({
        day: key,
        label: dt.toLocaleDateString(undefined, {month: 'short', day: 'numeric'}),
        total_seconds: match?.total_seconds || 0,
        pages_read: match?.pages_read || 0,
        sessions: match?.sessions || 0,
      });
    }
    return days;
  })();

  const maxDaySeconds = Math.max(60, ...dailySeries.map((d) => d.total_seconds));

  return (
    <section aria-label="Reading Statistics" className="mx-auto max-w-[1360px] px-6 py-8 space-y-8">
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-[var(--muted)]">
            KOReader & Xteink Session Telemetry
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[var(--foreground)]">
            Reading Statistics
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <label htmlFor="stats-user-filter" className="text-xs font-medium text-[var(--muted)]">
            Reader Profile:
          </label>
          <select
            id="stats-user-filter"
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
          >
            <option value="">All Readers</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.username}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Total Reading Time</p>
          <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--foreground)]">
            {loading || !stats ? '—' : formatDuration(stats.summary.totalReadingSeconds)}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Sessions Logged</p>
          <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--foreground)]">
            {loading || !stats ? '—' : stats.summary.totalSessions}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Pages Turned</p>
          <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--foreground)]">
            {loading || !stats ? '—' : stats.summary.totalPagesRead.toLocaleString()}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Active Streak</p>
          <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--foreground)]">
            {loading || !stats
              ? '—'
              : `${stats.summary.maxStreak} ${stats.summary.maxStreak === 1 ? 'day' : 'days'}`}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Completed</p>
          <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--foreground)]">
            {loading || !stats ? '—' : stats.summary.completedBooks}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
          <p className="text-xs font-medium text-[var(--muted)]">Catalog Volumes</p>
          <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[var(--foreground)]">
            {loading || !stats ? '—' : stats.summary.totalBooks}
          </p>
        </div>
      </div>

      {/* 14-Day Reading Cadence Chart + Device Breakdown */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
                14-Day Reading Cadence
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Daily active reading duration combined across KOReader and Xteink devices
              </p>
            </div>
            {hoveredDay && (
              <div className="font-mono text-xs tabular-nums text-[var(--foreground)]">
                {hoveredDay.day} · {formatDuration(hoveredDay.total_seconds)} · {hoveredDay.pages_read} pp
              </div>
            )}
          </div>

          <div className="flex h-48 items-end gap-2 border-b border-[var(--border)] pb-2">
            {dailySeries.map((day) => {
              const heightPct = day.total_seconds > 0 ? Math.max(6, (day.total_seconds / maxDaySeconds) * 100) : 0;
              return (
                <div
                  key={day.day}
                  onMouseEnter={() => setHoveredDay(day)}
                  onMouseLeave={() => setHoveredDay(null)}
                  className="group relative flex flex-1 flex-col items-center justify-end h-full"
                >
                  <div
                    className={`w-full max-w-[32px] rounded-t-[3px] transition-colors ${
                      day.total_seconds > 0
                        ? 'bg-[var(--primary)]/85 group-hover:bg-[var(--primary)]'
                        : 'bg-[var(--surface)] h-[2px]'
                    }`}
                    style={heightPct > 0 ? {height: `${heightPct}%`} : undefined}
                    title={`${day.label}: ${formatDuration(day.total_seconds)} (${day.pages_read} pages)`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-[10px] font-mono tabular-nums text-[var(--muted)]">
            <span>{dailySeries[0]?.label}</span>
            <span>{dailySeries[6]?.label}</span>
            <span>{dailySeries[13]?.label}</span>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
            Devices & Sync Sources
          </h2>
          <p className="text-xs text-[var(--muted)] mb-4">
            Cumulative duration grouped by reporting hardware
          </p>

          {!stats || stats.byDevice.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--muted)]">
              No device sessions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {stats.byDevice.map((dev) => (
                <div key={`${dev.device_name}-${dev.device_type}`} className="flex items-center justify-between py-3 text-xs">
                  <div className="min-w-0 pr-3">
                    <p className="font-medium text-[var(--foreground)] truncate">{dev.device_name}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                      {dev.device_type.toUpperCase()} · {dev.sessions} sessions · {dev.pages_read} pp
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <p className="font-semibold text-[var(--foreground)]">
                      {formatDuration(dev.total_seconds)}
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {formatDateTime(dev.last_active_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* CrossPoint 2.0 Time-of-Day & Day-of-Week Reading Rhythm */}
      {stats && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6">
            <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
              Time-of-Day Rhythm
            </h2>
            <p className="text-xs text-[var(--muted)] mb-5">
              Distribution across Morning, Afternoon, Evening, and Night reading windows
            </p>
            <div className="space-y-3">
              {['Morning (05–12)', 'Afternoon (12–17)', 'Evening (17–22)', 'Night (22–05)'].map(
                (label, idx) => {
                  const secs = stats.crosspointMetrics?.tod?.[idx] || 0;
                  const maxTod = Math.max(60, ...(stats.crosspointMetrics?.tod || [60]));
                  const widthPct = secs > 0 ? Math.max(4, Math.round((secs / maxTod) * 100)) : 0;
                  return (
                    <div key={label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--foreground)]">{label}</span>
                        <span className="font-mono tabular-nums text-[var(--muted)]">
                          {secs > 0 ? formatDuration(secs) : '—'}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-[3px] bg-[var(--surface)]">
                        <div
                          className="h-full bg-[var(--accent)] transition-all duration-300"
                          style={{width: `${widthPct}%`}}
                        />
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6">
            <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
              Day-of-Week Distribution
            </h2>
            <p className="text-xs text-[var(--muted)] mb-5">
              Cumulative active reading duration from Monday through Sunday
            </p>
            <div className="flex h-36 items-end gap-3 border-b border-[var(--border)] pb-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dayLabel, idx) => {
                const secs = stats.crosspointMetrics?.dow?.[idx] || 0;
                const maxDow = Math.max(60, ...(stats.crosspointMetrics?.dow || [60]));
                const heightPct = secs > 0 ? Math.max(6, (secs / maxDow) * 100) : 0;
                return (
                  <div
                    key={dayLabel}
                    className="flex flex-1 flex-col items-center justify-end h-full"
                    title={`${dayLabel}: ${formatDuration(secs)}`}
                  >
                    <div
                      className={`w-full max-w-[36px] rounded-t-[3px] ${
                        secs > 0 ? 'bg-[var(--primary)]/85' : 'bg-[var(--surface)] h-[2px]'
                      }`}
                      style={heightPct > 0 ? {height: `${heightPct}%`} : undefined}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 grid grid-cols-7 text-center font-mono text-[10px] tabular-nums text-[var(--muted)]">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Chronological Session Log */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] overflow-hidden">
        <div className="border-b border-[var(--border)] px-6 py-4">
          <h2 className="font-display text-lg font-medium text-[var(--foreground)]">
            Recent Reading Sessions
          </h2>
        </div>

        {!stats || stats.recentSessions.length === 0 ? (
          <div className="p-10 text-center text-sm text-[var(--muted)]">
            No sessions recorded yet. Sync from KOReader (crosssync.koplugin) or CrossPoint 2.0, import reading_sessions.jsonl, or send an Xteink session webhook.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface)]/60 font-medium text-[var(--muted)]">
                  <th className="py-3 pl-6 pr-3">Volume</th>
                  <th className="px-3 py-3">Device</th>
                  <th className="px-3 py-3">Source</th>
                  <th className="px-3 py-3">Started</th>
                  <th className="px-3 py-3 text-right">Pages</th>
                  <th className="py-3 pl-3 pr-6 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {stats.recentSessions.map((ses) => (
                  <tr key={ses.id} className="hover:bg-[var(--surface)]/40">
                    <td className="py-3 pl-6 pr-3">
                      {ses.book_id ? (
                        <button
                          type="button"
                          onClick={() => onSelectBook(ses.book_id!)}
                          className="font-display text-sm font-medium text-[var(--foreground)] hover:text-[var(--primary-text)] hover:underline text-left cursor-pointer"
                        >
                          {ses.book_title || ses.document_md5 || 'Unknown Book'}
                        </button>
                      ) : (
                        <span className="font-mono text-[11px] text-[var(--muted)]">
                          Unmatched MD5: {ses.document_md5 || '—'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[var(--foreground)]">{ses.device_name}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-[var(--muted)]">
                      {ses.source.replace(/_/g, ' ')}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-[var(--muted)]">
                      {formatDateTime(ses.started_at)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[var(--foreground)]">
                      {ses.pages_read > 0 ? ses.pages_read : '—'}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right font-mono font-semibold tabular-nums text-[var(--foreground)]">
                      {formatDuration(ses.duration_seconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
