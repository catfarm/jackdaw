import {
  Award,
  Check,
  ChevronRight,
  Layers,
  X,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {
  Book,
  SeriesBountiesState,
  SeriesBountyMilestone,
  SeriesBountySummary,
} from '../../shared/types';
import {formatDate, formatDuration} from '../utils/format';
import {BookCover} from './BookCover';

interface SeriesViewProps {
  allBooks: Book[];
  filteredBooks: Book[];
  searchQuery: string;
  selectedStatus: string;
  bountiesState: SeriesBountiesState | null;
  loadingBounties: boolean;
  claimingKey: string | null;
  onSelectBook: (bookId: string) => void;
  onClaimBounty: (seriesName: string, milestone: SeriesBountyMilestone) => Promise<void>;
  onOpenGuild: () => void;
  onSwitchToGrid: () => void;
}

export interface SeriesGroupView {
  seriesKey: string;
  seriesName: string;
  books: Book[];
  authorsLabel: string;
  totalVolumes: number;
  completedVolumes: number;
  inProgressVolumes: number;
  completionPct: number;
  totalPages: number;
  totalSeconds: number;
  nextBook: Book | null;
  bounty: SeriesBountySummary | null;
}

type SeriesFilterMode = 'all' | 'in_progress' | 'completed' | 'claimable';

function sortBooksInSeries(books: Book[]): Book[] {
  return [...books].sort((a, b) => {
    const aHas = a.seriesIndex !== null && Number.isFinite(a.seriesIndex);
    const bHas = b.seriesIndex !== null && Number.isFinite(b.seriesIndex);
    if (aHas && bHas && a.seriesIndex !== b.seriesIndex) {
      return (a.seriesIndex as number) - (b.seriesIndex as number);
    }
    if (aHas !== bHas) return aHas ? -1 : 1;
    return a.title.localeCompare(b.title);
  });
}

function formatAuthorsSummary(books: Book[]): string {
  const unique = Array.from(
    new Set(
      books
        .map((b) => b.authors.trim())
        .filter((a) => a && a.toLowerCase() !== 'unknown author')
    )
  );
  if (unique.length === 0) return 'Unknown Author';
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} & ${unique[1]}`;
  return `${unique[0]} + ${unique.length - 1} others`;
}

function formatMilestoneReward(m: SeriesBountyMilestone): string {
  const parts = [`+${m.xpReward} XP`, `+${m.coinsReward} Coins`];
  if (m.petXpReward > 0) parts.push(`+${m.petXpReward} Pet XP`);
  return parts.join(' · ');
}

export function SeriesView({
  allBooks,
  filteredBooks,
  searchQuery,
  selectedStatus,
  bountiesState,
  loadingBounties,
  claimingKey,
  onSelectBook,
  onClaimBounty,
  onOpenGuild,
  onSwitchToGrid,
}: SeriesViewProps) {
  const [seriesFilter, setSeriesFilter] = useState<SeriesFilterMode>('all');
  const [activeSeriesKey, setActiveSeriesKey] = useState<string | null>(null);

  const bountyMap = useMemo(() => {
    const map = new Map<string, SeriesBountySummary>();
    for (const s of bountiesState?.series || []) {
      map.set(s.seriesKey, s);
    }
    return map;
  }, [bountiesState]);

  const {seriesGroups, standaloneCount} = useMemo(() => {
    const groupsMap = new Map<string, {seriesName: string; books: Book[]}>();
    let standalone = 0;

    // Build complete series groups from allBooks so completion % and bounties are always accurate
    for (const book of allBooks) {
      const trimmed = book.series?.trim() || '';
      if (!trimmed) {
        standalone++;
        continue;
      }
      const key = trimmed.toLowerCase();
      const existing = groupsMap.get(key);
      if (!existing) {
        groupsMap.set(key, {seriesName: trimmed, books: [book]});
      } else {
        existing.books.push(book);
      }
    }

    // If search or status filter is active, only keep series that contain at least one matching book
    const hasOuterFilter = Boolean(searchQuery.trim()) || selectedStatus !== 'all';
    const matchingSeriesKeys = new Set<string>();
    if (hasOuterFilter) {
      for (const b of filteredBooks) {
        const trimmed = b.series?.trim().toLowerCase();
        if (trimmed) matchingSeriesKeys.add(trimmed);
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const groups: SeriesGroupView[] = [];

    for (const [seriesKey, group] of groupsMap.entries()) {
      if (hasOuterFilter) {
        const matchesSeriesName = q && group.seriesName.toLowerCase().includes(q);
        if (!matchingSeriesKeys.has(seriesKey) && !matchesSeriesName) {
          continue;
        }
      }

      const ordered = sortBooksInSeries(group.books);
      const totalVolumes = ordered.length;
      const completedVolumes = ordered.filter((b) => b.isCompleted).length;
      const inProgressVolumes = ordered.filter(
        (b) => !b.isCompleted && b.progress && b.progress.percentage > 0
      ).length;
      const completionPct =
        totalVolumes > 0 ? Math.round((completedVolumes / totalVolumes) * 100) : 0;
      const totalPages = ordered.reduce((sum, b) => sum + Math.max(0, b.pageCount || 0), 0);
      const totalSeconds = ordered.reduce(
        (sum, b) => sum + Math.max(0, b.stats.totalSeconds || 0),
        0
      );
      const nextBook =
        ordered.find((b) => !b.isCompleted && b.progress && b.progress.percentage > 0) ||
        ordered.find((b) => !b.isCompleted) ||
        null;

      groups.push({
        seriesKey,
        seriesName: group.seriesName,
        books: ordered,
        authorsLabel: formatAuthorsSummary(ordered),
        totalVolumes,
        completedVolumes,
        inProgressVolumes,
        completionPct,
        totalPages,
        totalSeconds,
        nextBook,
        bounty: bountyMap.get(seriesKey) || null,
      });
    }

    // Sort claimable series first, then in-progress, then alphabetical
    groups.sort((a, b) => {
      const aClaimable = a.bounty?.claimableCount || 0;
      const bClaimable = b.bounty?.claimableCount || 0;
      if (aClaimable !== bClaimable) return bClaimable - aClaimable;
      if (a.inProgressVolumes > 0 && b.inProgressVolumes === 0) return -1;
      if (b.inProgressVolumes > 0 && a.inProgressVolumes === 0) return 1;
      return a.seriesName.localeCompare(b.seriesName);
    });

    return {seriesGroups: groups, standaloneCount: standalone};
  }, [allBooks, filteredBooks, searchQuery, selectedStatus, bountyMap]);

  const visibleSeries = useMemo(() => {
    if (seriesFilter === 'in_progress') {
      return seriesGroups.filter(
        (g) => g.completedVolumes < g.totalVolumes && (g.completedVolumes > 0 || g.inProgressVolumes > 0)
      );
    }
    if (seriesFilter === 'completed') {
      return seriesGroups.filter((g) => g.totalVolumes > 0 && g.completedVolumes === g.totalVolumes);
    }
    if (seriesFilter === 'claimable') {
      return seriesGroups.filter((g) => (g.bounty?.claimableCount || 0) > 0);
    }
    return seriesGroups;
  }, [seriesGroups, seriesFilter]);

  const activeSeries = useMemo(
    () =>
      activeSeriesKey
        ? seriesGroups.find((g) => g.seriesKey === activeSeriesKey) || null
        : null,
    [activeSeriesKey, seriesGroups]
  );

  const totalClaimable = useMemo(
    () => seriesGroups.reduce((sum, g) => sum + (g.bounty?.claimableCount || 0), 0),
    [seriesGroups]
  );

  const completedSeriesCount = useMemo(
    () => seriesGroups.filter((g) => g.totalVolumes > 0 && g.completedVolumes === g.totalVolumes).length,
    [seriesGroups]
  );

  const canClaimBounties = Boolean(bountiesState?.hasUser && bountiesState?.hasCharacter);

  const renderCoverFace = (book: Book) => {
    if (book.coverUrl) {
      return (
        <div className="aspect-[2/3] w-full overflow-hidden rounded-[4px] border border-[var(--border-strong)]/40 bg-[var(--surface)] shadow-md">
          <img
            src={book.coverUrl}
            alt={`Cover of ${book.title}`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        </div>
      );
    }
    return (
      <div className="aspect-[2/3] w-full overflow-hidden rounded-[4px] border border-[var(--border-strong)]/40 bg-[#EAE4D7] dark:bg-[#2A2520] text-[#1C1917] dark:text-[#EAE4D7] shadow-md flex flex-col justify-between p-3">
        <span className="font-mono text-[9px] uppercase tracking-widest opacity-65">
          {book.format}
        </span>
        <p className="font-display text-xs font-medium leading-snug line-clamp-3">
          {book.title}
        </p>
        <span className="truncate text-[10px] opacity-70">{book.authors}</span>
      </div>
    );
  };

  const renderStackedCovers = (books: Book[]) => {
    const stackBooks = books.slice(0, 3);
    const front = stackBooks[0];
    const second = stackBooks[1];
    const third = stackBooks[2];

    return (
      <div className="relative mx-auto flex h-[196px] w-full items-center justify-center py-2">
        <div className="relative aspect-[2/3] h-full">
          {third && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-transform duration-200 ease-out translate-x-7 -translate-y-1 rotate-[8deg] scale-[0.9] opacity-85 group-hover:translate-x-10 group-hover:-translate-y-1.5 group-hover:rotate-[12deg]"
            >
              {renderCoverFace(third)}
            </div>
          )}

          {second && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-transform duration-200 ease-out translate-x-3.5 -translate-y-0.5 rotate-[4deg] scale-[0.95] opacity-95 group-hover:translate-x-5 group-hover:-translate-y-1 group-hover:rotate-[6.5deg]"
            >
              {renderCoverFace(second)}
            </div>
          )}

          {front && (
            <div
              className={`relative z-10 h-full w-full transition-transform duration-200 ease-out ${
                stackBooks.length > 1
                  ? '-translate-x-3 group-hover:-translate-x-4 group-hover:-rotate-[2deg]'
                  : ''
              }`}
            >
              {renderCoverFace(front)}
            </div>
          )}
        </div>
      </div>
    );
  };

  const getCardBountySummary = (group: SeriesGroupView) => {
    const bounty = group.bounty;
    if (!bounty || !bounty.bountiesUnlocked || group.totalVolumes < 2) {
      return {
        type: 'locked' as const,
        label: 'Add a 2nd volume to unlock series bounties',
      };
    }

    const firstClaimable = bounty.milestones.find((m) => m.eligible && !m.claimed);
    if (firstClaimable) {
      return {
        type: 'claimable' as const,
        milestone: firstClaimable,
        extraCount: Math.max(0, bounty.claimableCount - 1),
      };
    }

    const nextVolumeMilestone = group.nextBook
      ? bounty.milestones.find((m) => m.kind === 'volume' && m.bookId === group.nextBook?.id && !m.claimed)
      : null;
    if (nextVolumeMilestone) {
      return {
        type: 'upcoming' as const,
        milestone: nextVolumeMilestone,
      };
    }

    const finisherMilestone = bounty.milestones.find((m) => m.kind === 'complete' && !m.claimed);
    if (finisherMilestone) {
      return {
        type: 'upcoming' as const,
        milestone: finisherMilestone,
      };
    }

    return {
      type: 'all_claimed' as const,
      label: `All ${bounty.claimedCount} bounties claimed`,
    };
  };

  return (
    <div className="mt-6 space-y-6">
      {/* Compact Series & Bounty Toolbar */}
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ['all', `All Series (${seriesGroups.length})`],
              ['in_progress', 'In Progress'],
              ['completed', `Completed (${completedSeriesCount})`],
              ['claimable', `Ready to Claim (${totalClaimable})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSeriesFilter(id)}
              className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                seriesFilter === id
                  ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                  : 'border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)] tabular-nums">
          {loadingBounties ? (
            <span>Checking series bounties...</span>
          ) : canClaimBounties && bountiesState?.character ? (
            <>
              <span>
                Bounties for{' '}
                <strong className="font-semibold text-[var(--foreground)]">
                  {bountiesState.character.characterName}
                </strong>{' '}
                · Lv.{bountiesState.character.level}
              </span>
              {totalClaimable > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-amber-700 dark:text-amber-400">
                    {totalClaimable} ready to claim
                  </span>
                </>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenGuild}
              className="inline-flex items-center gap-1 font-medium text-[var(--primary-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create a Guild hero to claim series bounties</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {visibleSeries.length === 0 ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-6 py-14 text-center">
          <Layers className="mx-auto h-7 w-7 text-[var(--muted)]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-medium text-[var(--foreground)]">
            {seriesGroups.length === 0
              ? 'No series grouped yet'
              : 'No series match this filter'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
            {seriesGroups.length === 0
              ? 'Add a series name and book number inside any volume detail drawer (or run metadata lookup) to see stacked series and unlock series bounties.'
              : 'Switch filters above to view more series in your archive.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {seriesGroups.length > 0 && seriesFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setSeriesFilter('all')}
                className="rounded-md border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer"
              >
                Show All Series
              </button>
            ) : (
              <button
                type="button"
                onClick={onSwitchToGrid}
                className="rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] cursor-pointer"
              >
                Browse All Books
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleSeries.map((group) => {
            const bountySummary = getCardBountySummary(group);
            const isComplete =
              group.totalVolumes > 0 && group.completedVolumes === group.totalVolumes;
            const claimId =
              bountySummary.type === 'claimable'
                ? `${group.seriesKey}:${bountySummary.milestone.key}`
                : '';

            return (
              <article
                key={group.seriesKey}
                className={`group flex flex-col rounded-lg border bg-[var(--surface-elevated)] transition-colors ${
                  bountySummary.type === 'claimable'
                    ? 'border-amber-600/45 dark:border-amber-400/45'
                    : isComplete
                    ? 'border-[var(--primary)]/50'
                    : 'border-[var(--border)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveSeriesKey(group.seriesKey)}
                  className="flex flex-1 flex-col p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded-t-lg cursor-pointer"
                >
                  {renderStackedCovers(group.books)}

                  <div className="mt-4 space-y-1.5 w-full">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="font-display text-xl font-medium leading-snug text-[var(--foreground)] group-hover:text-[var(--primary-text)] transition-colors text-balance">
                        {group.seriesName}
                      </h2>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--foreground)]"
                        aria-hidden="true"
                      />
                    </div>

                    <p className="truncate text-xs text-[var(--muted)]">
                      {group.authorsLabel}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)] tabular-nums">
                      <span>
                        {group.totalVolumes}{' '}
                        {group.totalVolumes === 1 ? 'volume' : 'volumes'}
                      </span>
                      {group.totalPages > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{group.totalPages.toLocaleString()} pp</span>
                        </>
                      )}
                      {group.totalSeconds > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatDuration(group.totalSeconds)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Completion Meter */}
                  <div className="mt-4 w-full space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span
                        className={
                          isComplete
                            ? 'font-medium text-[var(--primary-text)]'
                            : 'text-[var(--foreground)]'
                        }
                      >
                        {group.completedVolumes} / {group.totalVolumes} completed
                      </span>
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        {group.completionPct}%
                      </span>
                    </div>
                    <div className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--surface)]">
                      <div
                        className="h-full bg-[var(--primary)] transition-all duration-300"
                        style={{width: `${group.completionPct}%`}}
                      />
                    </div>
                    {group.nextBook ? (
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        Next:{' '}
                        <span className="text-[var(--foreground)]">
                          {group.nextBook.seriesIndex !== null
                            ? `Book ${group.nextBook.seriesIndex} — `
                            : ''}
                          {group.nextBook.title}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[11px] font-medium text-[var(--primary-text)]">
                        Series complete
                      </p>
                    )}
                  </div>
                </button>

                {/* Embedded Bounty Footer */}
                <div className="border-t border-[var(--border)] px-5 py-3.5">
                  {bountySummary.type === 'claimable' ? (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-amber-700 dark:text-amber-400">
                          {bountySummary.milestone.kind === 'complete'
                            ? 'Series bounty ready'
                            : bountySummary.milestone.kind === 'halfway'
                            ? 'Halfway bounty ready'
                            : 'Volume bounty ready'}
                          {bountySummary.extraCount > 0 && (
                            <span className="font-normal text-[var(--muted)]">
                              {' '}
                              (+{bountySummary.extraCount} more)
                            </span>
                          )}
                        </p>
                        <p className="truncate font-mono text-[11px] text-[var(--muted)] tabular-nums">
                          {formatMilestoneReward(bountySummary.milestone)}
                        </p>
                      </div>
                      {canClaimBounties ? (
                        <button
                          type="button"
                          disabled={claimingKey === claimId}
                          onClick={() =>
                            onClaimBounty(group.seriesName, bountySummary.milestone)
                          }
                          className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {claimingKey === claimId ? 'Claiming...' : 'Claim'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenGuild}
                          className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Open Guild
                        </button>
                      )}
                    </div>
                  ) : bountySummary.type === 'upcoming' ? (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs text-[var(--muted)]">
                          Bounty:{' '}
                          <span className="font-medium text-[var(--foreground)]">
                            {bountySummary.milestone.title}
                          </span>
                        </p>
                        <p className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                          {formatMilestoneReward(bountySummary.milestone)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSeriesKey(group.seriesKey)}
                        className="text-xs font-medium text-[var(--primary-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Details
                      </button>
                    </div>
                  ) : bountySummary.type === 'all_claimed' ? (
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--primary-text)]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {bountySummary.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveSeriesKey(group.seriesKey)}
                        className="font-medium text-[var(--muted)] hover:text-[var(--foreground)] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        View
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                      <span>{bountySummary.label}</span>
                      <button
                        type="button"
                        onClick={() => setActiveSeriesKey(group.seriesKey)}
                        className="font-medium text-[var(--foreground)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Standalone Footer Notice */}
      {standaloneCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4 text-xs text-[var(--muted)]">
          <span className="tabular-nums">
            {standaloneCount}{' '}
            {standaloneCount === 1 ? 'standalone volume is' : 'standalone volumes are'} not
            part of a series.
          </span>
          <button
            type="button"
            onClick={onSwitchToGrid}
            className="font-medium text-[var(--primary-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all books in Grid
          </button>
        </div>
      )}

      {/* Series Detail & Bounties Modal */}
      {activeSeries && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="series-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setActiveSeriesKey(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-5">
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-medium text-[var(--muted)]">
                  Series Overview · {activeSeries.authorsLabel}
                </p>
                <h2
                  id="series-modal-title"
                  className="font-display text-2xl font-medium tracking-tight text-[var(--foreground)] text-balance"
                >
                  {activeSeries.seriesName}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)] tabular-nums">
                  <span>
                    <strong className="font-semibold text-[var(--foreground)]">
                      {activeSeries.completedVolumes} / {activeSeries.totalVolumes}
                    </strong>{' '}
                    completed ({activeSeries.completionPct}%)
                  </span>
                  {activeSeries.totalPages > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeSeries.totalPages.toLocaleString()} pp total</span>
                    </>
                  )}
                  {activeSeries.totalSeconds > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(activeSeries.totalSeconds)} read</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSeriesKey(null)}
                aria-label="Close series details"
                className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* Completion Bar */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                <div
                  className="h-full bg-[var(--primary)] transition-all duration-300"
                  style={{width: `${activeSeries.completionPct}%`}}
                />
              </div>

              {/* Ordered Volumes List */}
              <div>
                <h3 className="text-xs font-medium text-[var(--muted)] mb-3">
                  Volumes in Order
                </h3>
                <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                  {activeSeries.books.map((book) => {
                    const pct = book.isCompleted
                      ? 100
                      : book.progress
                      ? Math.round(book.progress.percentage * 100)
                      : 0;
                    const volMilestone = activeSeries.bounty?.milestones.find(
                      (m) => m.kind === 'volume' && m.bookId === book.id
                    );
                    const claimId = volMilestone
                      ? `${activeSeries.seriesKey}:${volMilestone.key}`
                      : '';

                    return (
                      <div
                        key={book.id}
                        className="flex items-center justify-between gap-4 py-3.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSeriesKey(null);
                            onSelectBook(book.id);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3.5 text-left group cursor-pointer"
                        >
                          <BookCover
                            title={book.title}
                            authors={book.authors}
                            format={book.format}
                            coverUrl={book.coverUrl}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[11px] font-medium text-[var(--muted)] tabular-nums">
                              {book.seriesIndex !== null
                                ? `Book ${book.seriesIndex}`
                                : 'Unnumbered'}
                              {book.pageCount > 0 ? ` · ${book.pageCount} pp` : ''}
                              {book.stats.totalSeconds > 0
                                ? ` · ${formatDuration(book.stats.totalSeconds)}`
                                : ''}
                            </p>
                            <p className="truncate font-display text-base font-medium text-[var(--foreground)] group-hover:text-[var(--primary-text)] transition-colors">
                              {book.title}
                            </p>
                            <div className="flex items-center gap-2.5 text-[11px] text-[var(--muted)] tabular-nums">
                              <span
                                className={
                                  book.isCompleted
                                    ? 'font-medium text-[var(--primary-text)]'
                                    : undefined
                                }
                              >
                                {book.isCompleted
                                  ? `Completed${book.completedAt ? ` · ${formatDate(book.completedAt)}` : ''}`
                                  : pct > 0
                                  ? `${pct}% read`
                                  : 'Unread'}
                              </span>
                            </div>
                          </div>
                        </button>

                        {volMilestone && (
                          <div className="shrink-0 text-right">
                            {volMilestone.claimed ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary-text)] whitespace-nowrap">
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Claimed
                              </span>
                            ) : volMilestone.eligible ? (
                              canClaimBounties ? (
                                <button
                                  type="button"
                                  disabled={claimingKey === claimId}
                                  onClick={() =>
                                    onClaimBounty(activeSeries.seriesName, volMilestone)
                                  }
                                  className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  {claimingKey === claimId
                                    ? 'Claiming...'
                                    : `Claim +${volMilestone.xpReward} XP`}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={onOpenGuild}
                                  className="text-xs font-medium text-[var(--primary-text)] hover:underline whitespace-nowrap cursor-pointer"
                                >
                                  Hero required
                                </button>
                              )
                            ) : (
                              <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap">
                                {formatMilestoneReward(volMilestone)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Series Milestone Bounties */}
              {activeSeries.bounty && activeSeries.bounty.bountiesUnlocked ? (
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-xs font-medium text-[var(--muted)]">
                      Series Milestone Bounties
                    </h3>
                    {canClaimBounties && bountiesState?.character && (
                      <span className="text-[11px] text-[var(--muted)]">
                        Awarded to {bountiesState.character.characterName}
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                    {activeSeries.bounty.milestones
                      .filter((m) => m.kind !== 'volume')
                      .map((m) => {
                        const pct = Math.min(
                          100,
                          Math.round((m.current / Math.max(1, m.target)) * 100)
                        );
                        const claimId = `${activeSeries.seriesKey}:${m.key}`;
                        return (
                          <div key={m.key} className="py-3.5 space-y-2">
                            <div className="flex items-start justify-between gap-4">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[var(--foreground)]">
                                  {m.title}
                                </p>
                                <p className="text-xs text-[var(--muted)]">{m.description}</p>
                                <p className="mt-1 font-mono text-[11px] text-[var(--muted)] tabular-nums">
                                  Reward: {formatMilestoneReward(m)}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                {m.claimed ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary-text)] whitespace-nowrap">
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Claimed
                                  </span>
                                ) : m.eligible ? (
                                  canClaimBounties ? (
                                    <button
                                      type="button"
                                      disabled={claimingKey === claimId}
                                      onClick={() =>
                                        onClaimBounty(activeSeries.seriesName, m)
                                      }
                                      className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                    >
                                      {claimingKey === claimId ? 'Claiming...' : 'Claim Bounty'}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={onOpenGuild}
                                      className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap cursor-pointer"
                                    >
                                      Open Guild
                                    </button>
                                  )
                                ) : (
                                  <span className="font-mono text-xs text-[var(--muted)] tabular-nums whitespace-nowrap">
                                    {m.current} / {m.target}
                                  </span>
                                )}
                              </div>
                            </div>
                            {!m.claimed && (
                              <div className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--surface)]">
                                <div
                                  className="h-full bg-[var(--primary)] transition-all duration-300"
                                  style={{width: `${pct}%`}}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--muted)]">
                  Series bounties unlock automatically once this series has at least 2 volumes in
                  your library.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
