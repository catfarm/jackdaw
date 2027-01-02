import {
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  Layers,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {Book, KosyncUser, SeriesBountiesState, SeriesBountyMilestone} from '../../shared/types';
import {
  formatBytes,
  formatDate,
  formatDuration,
  parseLocalDateTimeToUnix,
  toDateInputValue,
} from '../utils/format';
import {BookCover} from './BookCover';
import {SeriesView} from './SeriesView';

interface LibraryViewProps {
  books: Book[];
  allBooks: Book[];
  users: KosyncUser[];
  loading: boolean;
  refreshTrigger: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedFormat: string;
  onFormatChange: (fmt: string) => void;
  selectedStatus: string;
  onStatusChange: (status: string) => void;
  sortBy: string;
  onSortChange: (sort: string) => void;
  onSelectBook: (bookId: string) => void;
  onOpenUpload: () => void;
  onOpenGuild: () => void;
  onToast: (msg: string) => void;
  onBulkComplete: (bookIds: string[], isCompleted: boolean, completedAt?: number | null) => Promise<void>;
  onBulkDelete: (bookIds: string[], deleteFiles: boolean) => Promise<void>;
  fetchingMetadata: boolean;
  onFetchMissingMetadata: (bookIds?: string[]) => Promise<void>;
}

export function LibraryView({
  books,
  allBooks,
  users,
  loading,
  refreshTrigger,
  searchQuery,
  onSearchChange,
  selectedFormat,
  onFormatChange,
  selectedStatus,
  onStatusChange,
  sortBy,
  onSortChange,
  onSelectBook,
  onOpenUpload,
  onOpenGuild,
  onToast,
  onBulkComplete,
  onBulkDelete,
  fetchingMetadata,
  onFetchMissingMetadata,
}: LibraryViewProps) {
  const [viewMode, setViewMode] = useState<'grid' | 'table' | 'series'>('grid');
  const [bountiesState, setBountiesState] = useState<SeriesBountiesState | null>(null);
  const [loadingBounties, setLoadingBounties] = useState(false);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [bulkDate, setBulkDate] = useState(() => toDateInputValue());
  const [applyingBulk, setApplyingBulk] = useState(false);

  const [activePopover, setActivePopover] = useState<'complete' | 'delete' | null>(null);
  const [deleteFilesFromDisk, setDeleteFilesFromDisk] = useState(true);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const resultsTopRef = useRef<HTMLDivElement | null>(null);
  const floatingBarRef = useRef<HTMLDivElement | null>(null);
  const lastSelectedIndexRef = useRef<number | null>(null);

  const scrollToResultsStart = useCallback(() => {
    const anchor = resultsTopRef.current;
    if (!anchor) return;
    const headerEl = document.querySelector('header');
    const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 64;
    const toolbarEl = toolbarRef.current;
    const isToolbarSticky =
      toolbarEl && window.getComputedStyle(toolbarEl).position === 'sticky';
    const stickyOffset =
      headerHeight + (isToolbarSticky && toolbarEl ? toolbarEl.getBoundingClientRect().height : 0);
    const targetY = Math.max(
      0,
      anchor.getBoundingClientRect().top + window.scrollY - stickyOffset
    );
    if (window.scrollY > targetY + 4) {
      window.scrollTo({top: targetY, behavior: 'smooth'});
    }
  }, []);

  // Prune selections that are no longer in the visible book list
  useEffect(() => {
    const visibleSet = new Set(books.map((b) => b.id));
    setSelectedBookIds((prev) => {
      const next = prev.filter((id) => visibleSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [books]);

  // Reset open popovers when selection is cleared
  useEffect(() => {
    if (selectedBookIds.length === 0) {
      setActivePopover(null);
      lastSelectedIndexRef.current = null;
    }
  }, [selectedBookIds.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (activePopover) setActivePopover(null);
        else if (selectedBookIds.length > 0) setSelectedBookIds([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePopover, selectedBookIds.length]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (activePopover && floatingBarRef.current && !floatingBarRef.current.contains(target)) {
        setActivePopover(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [activePopover]);

  const toggleBookSelected = (id: string, index: number, shiftKey = false) => {
    setSelectedBookIds((prev) => {
      if (shiftKey && lastSelectedIndexRef.current !== null) {
        const start = Math.min(lastSelectedIndexRef.current, index);
        const end = Math.max(lastSelectedIndexRef.current, index);
        const rangeIds = books.slice(start, end + 1).map((b) => b.id);
        const nextSet = new Set(prev);
        for (const rId of rangeIds) nextSet.add(rId);
        return Array.from(nextSet);
      }
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
    lastSelectedIndexRef.current = index;
  };

  const primaryUserId = users[0]?.id || '';

  const fetchSeriesBounties = useCallback(async () => {
    setLoadingBounties(true);
    try {
      const params = new URLSearchParams();
      if (primaryUserId) params.set('userId', primaryUserId);
      const res = await fetch(`/api/guild/series-bounties?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as SeriesBountiesState;
        setBountiesState(data);
      }
    } catch {
      // Keep UI resilient if bounties fetch fails transiently
    } finally {
      setLoadingBounties(false);
    }
  }, [primaryUserId]);

  useEffect(() => {
    fetchSeriesBounties();
  }, [fetchSeriesBounties, refreshTrigger]);

  const handleClaimBounty = useCallback(
    async (seriesName: string, milestone: SeriesBountyMilestone) => {
      const targetUserId = bountiesState?.userId || primaryUserId;
      if (!targetUserId || !bountiesState?.hasCharacter) {
        onOpenGuild();
        return;
      }
      const key = `${seriesName.trim().toLowerCase()}:${milestone.key}`;
      setClaimingKey(key);
      try {
        const res = await fetch('/api/guild/series-bounties/claim', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            userId: targetUserId,
            characterId: bountiesState.character?.id,
            seriesName,
            milestoneKey: milestone.key,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          onToast(data?.error || 'Could not claim bounty');
          return;
        }
        setBountiesState(data.bounties);
        const claimed = data.claimed;
        const parts = [`+${claimed.xpAwarded} XP`, `+${claimed.coinsAwarded} Coins`];
        if (claimed.petXpAwarded > 0) parts.push(`+${claimed.petXpAwarded} Pet XP`);
        if (claimed.leveledUp) parts.push(`Level ${claimed.newLevel}!`);
        onToast(`Claimed ${claimed.seriesName} bounty: ${parts.join(' · ')}`);
      } finally {
        setClaimingKey(null);
      }
    },
    [bountiesState, primaryUserId, onOpenGuild, onToast]
  );

  const uniqueSeriesCount = useMemo(() => {
    const set = new Set<string>();
    for (const b of books) {
      if (b.series) set.add(b.series.toLowerCase());
    }
    return set.size;
  }, [books]);

  const handleBulkCompleteAction = async (isCompleted: boolean) => {
    if (selectedBookIds.length === 0) return;
    setApplyingBulk(true);
    try {
      const completedAt = isCompleted
        ? parseLocalDateTimeToUnix(bulkDate || toDateInputValue(), '12:00')
        : null;
      await onBulkComplete(selectedBookIds, isCompleted, completedAt);
      setActivePopover(null);
      setSelectedBookIds([]);
    } finally {
      setApplyingBulk(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedBookIds.length === 0) return;
    setApplyingBulk(true);
    try {
      await onBulkDelete(selectedBookIds, deleteFilesFromDisk);
      setActivePopover(null);
      setSelectedBookIds([]);
    } finally {
      setApplyingBulk(false);
    }
  };

  const totalHours = books.reduce((sum, b) => sum + b.stats.totalSeconds, 0);
  const hasSelection = selectedBookIds.length > 0;
  const allVisibleSelected = books.length > 0 && selectedBookIds.length === books.length;
  const showInitialSkeleton = loading && books.length === 0;
  const isRefetching = loading && books.length > 0;

  return (
    <section
      aria-label="Library Catalog"
      className={`mx-auto max-w-[1360px] px-6 py-8 ${hasSelection ? 'pb-28' : ''}`}
    >
      {/* Editorial Header */}
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-[var(--muted)]">
            Local Network Archive
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[var(--foreground)] text-balance">
            Library
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)] tabular-nums">
          <span>
            <strong className="font-semibold text-[var(--foreground)]">{books.length}</strong>{' '}
            {books.length === 1 ? 'volume' : 'volumes'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-semibold text-[var(--foreground)]">
              {uniqueSeriesCount}
            </strong>{' '}
            series
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-semibold text-[var(--foreground)]">
              {formatDuration(totalHours)}
            </strong>{' '}
            recorded reading time
          </span>
        </div>
      </div>

      {/* Streamlined Search & Filter Toolbar (sticky below top nav on desktop) */}
      <div
        ref={toolbarRef}
        className="mt-6 flex flex-col gap-3 lg:sticky lg:top-16 lg:z-20 lg:-mx-6 lg:mt-3 lg:flex-row lg:items-center lg:justify-between lg:border-b lg:border-[var(--border)] lg:bg-[var(--background)]/95 lg:px-6 lg:py-3 lg:backdrop-blur-sm"
      >
        <div className="relative flex-1 max-w-xl">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                scrollToResultsStart();
              }
            }}
            placeholder="Search title, author, series, tag, or KOReader MD5... (Press /)"
            aria-label="Search library"
            className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] py-2 pl-10 pr-9 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)]/75 focus:border-[var(--primary)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status segmented control */}
          <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
            {[
              {id: 'all', label: 'All'},
              {id: 'reading', label: 'Reading'},
              {id: 'finished', label: 'Finished'},
              {id: 'unread', label: 'Unread'},
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onStatusChange(item.id)}
                className={`rounded-[4px] px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedStatus === item.id
                    ? 'bg-[var(--surface-elevated)] text-[var(--foreground)] shadow-xs'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {viewMode !== 'series' && (
            <select
              aria-label="Sort books"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value)}
              className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="recent">Sort: Recently Added</option>
              <option value="lastRead">Sort: Recently Read</option>
              <option value="series">Sort: Series & Book #</option>
              <option value="title">Sort: Title (A–Z)</option>
              <option value="author">Sort: Author (Last Name)</option>
            </select>
          )}

          <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              title="Grid view"
              className={`rounded-[4px] p-1.5 transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedBookIds([]);
                setViewMode('series');
              }}
              aria-label="Stacked series view"
              title="Series & bounties"
              className={`relative rounded-[4px] p-1.5 transition-colors cursor-pointer ${
                viewMode === 'series'
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Index table view"
              title="Table view"
              className={`rounded-[4px] p-1.5 transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Anchor for scrolling to the start of the results below sticky chrome */}
      <div ref={resultsTopRef} aria-hidden="true" />

      {/* Loading Skeleton (initial load only so refetches never collapse scroll height) */}
      {showInitialSkeleton && (
        <div className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({length: 5}).map((_, i) => (
            <div key={i} className="animate-pulse space-y-3">
              <div className="aspect-[3/4] w-full rounded-[4px] bg-[var(--surface)]" />
              <div className="h-4 w-3/4 rounded bg-[var(--surface)]" />
              <div className="h-3 w-1/2 rounded bg-[var(--surface)]" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!showInitialSkeleton && viewMode !== 'series' && books.length === 0 && (
        <div className="mt-10 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-6 py-16 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-[var(--muted)]" aria-hidden="true" />
          <h2 className="mt-4 font-display text-xl font-medium text-[var(--foreground)]">
            No matching volumes found
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
            {searchQuery || selectedStatus !== 'all' || selectedFormat !== 'all'
              ? 'Adjust your search terms or active filters to inspect more titles in your archive.'
              : 'Upload EPUB, PDF, or CBZ files or drop them into your watched import folder to move them into your library.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            {(searchQuery || selectedStatus !== 'all' || selectedFormat !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onStatusChange('all');
                  onFormatChange('all');
                }}
                className="rounded-md border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={onOpenUpload}
              className="rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] cursor-pointer"
            >
              Add Books
            </button>
          </div>
        </div>
      )}

      {/* Stacked Series View with Bounties */}
      {!showInitialSkeleton && viewMode === 'series' && (
        <div className={isRefetching ? 'opacity-60 transition-opacity duration-150' : 'transition-opacity duration-150'}>
        <SeriesView
          allBooks={allBooks.length > 0 ? allBooks : books}
          filteredBooks={books}
          searchQuery={searchQuery}
          selectedStatus={selectedStatus}
          bountiesState={bountiesState}
          loadingBounties={loadingBounties}
          claimingKey={claimingKey}
          onSelectBook={onSelectBook}
          onClaimBounty={handleClaimBounty}
          onOpenGuild={onOpenGuild}
          onSwitchToGrid={() => setViewMode('grid')}
        />
        </div>
      )}

      {/* Grid View */}
      {!showInitialSkeleton && books.length > 0 && viewMode === 'grid' && (
        <div className={`mt-8 grid grid-cols-2 gap-x-6 gap-y-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 transition-opacity duration-150 ${isRefetching ? 'opacity-60' : ''}`}>
          {books.map((book, index) => {
            const pct = book.isCompleted
              ? 100
              : book.progress
              ? Math.round(book.progress.percentage * 100)
              : 0;
            const seriesLabel = book.series
              ? `${book.series}${book.seriesIndex !== null ? ` · Book ${book.seriesIndex}` : ''}`
              : null;
            const isSelected = selectedBookIds.includes(book.id);

            return (
              <article
                key={book.id}
                className="group row-span-3 grid grid-rows-subgrid gap-y-0"
              >
                <div className="self-end w-full relative">
                  <button
                    type="button"
                    onClick={() => onSelectBook(book.id)}
                    className={`w-full text-left block rounded-[4px] transition-shadow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-text)] cursor-pointer ${
                      isSelected
                        ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--background)]'
                        : ''
                    }`}
                  >
                    <BookCover
                      title={book.title}
                      authors={book.authors}
                      format={book.format}
                      coverUrl={book.coverUrl}
                    />
                  </button>

                  {/* Hover / Active Selection Checkbox */}
                  <button
                    type="button"
                    aria-label={isSelected ? `Deselect ${book.title}` : `Select ${book.title}`}
                    aria-pressed={isSelected}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleBookSelected(book.id, index, e.shiftKey);
                    }}
                    className={`absolute top-2.5 right-2.5 z-10 flex h-6 w-6 items-center justify-center rounded border shadow-sm transition-all duration-150 cursor-pointer focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)] ${
                      isSelected
                        ? 'opacity-100 border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
                        : hasSelection
                        ? 'opacity-80 border-[var(--border-strong)] bg-[var(--surface-elevated)]/95 text-transparent hover:opacity-100 hover:border-[var(--primary)]'
                        : 'opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-85 border-[var(--border-strong)] bg-[var(--surface-elevated)]/95 text-transparent hover:border-[var(--primary)]'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectBook(book.id)}
                  className="self-start w-full pt-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-text)] cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)] tabular-nums">
                      <span className="uppercase">{book.format}</span>
                      {book.pageCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{book.pageCount} pp</span>
                        </>
                      )}
                      {book.stats.totalSeconds > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatDuration(book.stats.totalSeconds)}</span>
                        </>
                      )}
                    </div>

                    <h2 className="font-display text-[17px] font-medium leading-snug text-[var(--foreground)] group-hover:text-[var(--primary-text)] transition-colors line-clamp-2">
                      {book.title}
                    </h2>

                    <p className="truncate text-xs text-[var(--muted)]">{book.authors}</p>

                    {seriesLabel && (
                      <p className="truncate text-[11px] text-[var(--muted)]/85">
                        {seriesLabel}
                      </p>
                    )}
                  </div>
                </button>

                {/* Hairline Progress Indicator */}
                <div className="self-end w-full pt-3 pb-10">
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted)] tabular-nums mb-1">
                    <span className={book.isCompleted ? 'font-medium text-[var(--primary-text)]' : undefined}>
                      {book.isCompleted
                        ? 'Completed'
                        : pct > 0
                        ? `${pct}% read`
                        : 'Unread'}
                    </span>
                    {book.isCompleted && book.completedAt ? (
                      <span className="truncate max-w-[115px]">{formatDate(book.completedAt)}</span>
                    ) : (
                      book.progress?.device && (
                        <span className="truncate max-w-[115px]">{book.progress.device}</span>
                      )
                    )}
                  </div>
                  <div className="h-[3px] w-full overflow-hidden rounded-full bg-[var(--surface)]">
                    <div
                      className="h-full bg-[var(--primary)] transition-all duration-300"
                      style={{width: `${pct}%`}}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* High-Density Index Table View */}
      {!showInitialSkeleton && books.length > 0 && viewMode === 'table' && (
        <div className={`mt-6 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] transition-opacity duration-150 ${isRefetching ? 'opacity-60' : ''}`}>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface)]/60 text-xs font-medium text-[var(--muted)]">
                <th className="w-10 py-3 pl-4 pr-1">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() =>
                      allVisibleSelected
                        ? setSelectedBookIds([])
                        : setSelectedBookIds(books.map((b) => b.id))
                    }
                    aria-label={allVisibleSelected ? 'Deselect all visible books' : 'Select all visible books'}
                    className="rounded border-[var(--border)] accent-[var(--primary)] cursor-pointer"
                  />
                </th>
                <th className="py-3 pl-2 pr-3">Volume</th>
                <th className="px-3 py-3">Author</th>
                <th className="px-3 py-3">Series</th>
                <th className="px-3 py-3">Format</th>
                <th className="px-3 py-3 text-right">Status / Progress</th>
                <th className="px-3 py-3 text-right">Reading Time</th>
                <th className="py-3 pl-3 pr-4 text-right">File</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {books.map((book, index) => {
                const pct = book.isCompleted
                  ? 100
                  : book.progress
                  ? Math.round(book.progress.percentage * 100)
                  : 0;
                const isSelected = selectedBookIds.includes(book.id);
                return (
                  <tr
                    key={book.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-[var(--primary-tint)]' : 'hover:bg-[var(--surface)]/45'
                    }`}
                  >
                    <td className="py-3 pl-4 pr-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) =>
                          toggleBookSelected(
                            book.id,
                            index,
                            (e.nativeEvent as MouseEvent).shiftKey
                          )
                        }
                        aria-label={`Select ${book.title}`}
                        className="rounded border-[var(--border)] accent-[var(--primary)] cursor-pointer"
                      />
                    </td>
                    <td className="py-3 pl-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onSelectBook(book.id)}
                        className="flex items-center gap-3 text-left cursor-pointer group"
                      >
                        <BookCover
                          title={book.title}
                          authors={book.authors}
                          format={book.format}
                          coverUrl={book.coverUrl}
                          size="sm"
                        />
                        <div>
                          <div className="font-display font-medium text-[var(--foreground)] group-hover:text-[var(--primary-text)]">
                            {book.title}
                          </div>
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--foreground)]">{book.authors}</td>
                    <td className="px-3 py-3 text-xs text-[var(--muted)]">
                      {book.series ? (
                        <span>
                          {book.series}
                          {book.seriesIndex !== null ? ` · #${book.seriesIndex}` : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs uppercase text-[var(--muted)]">
                      {book.format}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {book.isCompleted ? (
                        <span className="font-medium text-[var(--primary-text)]">
                          Completed{book.completedAt ? ` · ${formatDate(book.completedAt)}` : ''}
                        </span>
                      ) : (
                        <span className="text-[var(--foreground)]">{pct}%</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-[var(--foreground)]">
                      {book.stats.totalSeconds > 0 ? formatDuration(book.stats.totalSeconds) : '—'}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <a
                        href={book.downloadUrl}
                        download={book.fileName}
                        title={`Download ${book.fileName} (${formatBytes(book.fileSize)})`}
                        className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)]"
                      >
                        <Download className="h-3 w-3" />
                        <span className="font-mono tabular-nums">{formatBytes(book.fileSize)}</span>
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Floating Bottom Bulk-Action Bar */}
      {hasSelection && viewMode !== 'series' && (
        <div
          ref={floatingBarRef}
          role="region"
          aria-label="Bulk actions for selected books"
          className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-3xl -translate-x-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)]/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            {/* Count + Quick Select */}
            <div className="flex items-center gap-2.5">
              <span className="font-mono font-semibold tabular-nums text-[var(--foreground)] whitespace-nowrap">
                {selectedBookIds.length} selected
              </span>
              {!allVisibleSelected && (
                <button
                  type="button"
                  onClick={() => setSelectedBookIds(books.map((b) => b.id))}
                  className="font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Select All ({books.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedBookIds([])}
                className="font-medium text-[var(--muted)] hover:text-[var(--foreground)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </div>

            {/* Action Triggers with Upward Popovers */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Mark Complete / Incomplete Popover Trigger */}
              <div className="relative">
                <button
                  type="button"
                  disabled={applyingBulk || fetchingMetadata}
                  onClick={() =>
                    setActivePopover((prev) => (prev === 'complete' ? null : 'complete'))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                    activePopover === 'complete'
                      ? 'border-[var(--primary)] bg-[var(--primary-tint)] text-[var(--primary-text)]'
                      : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--surface)]'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Status</span>
                </button>

                {activePopover === 'complete' && (
                  <div className="absolute bottom-full right-0 mb-2 w-64 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-3 shadow-xl space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                        Completion Date
                      </label>
                      <input
                        type="date"
                        value={bulkDate}
                        onChange={(e) => setBulkDate(e.target.value)}
                        className="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={applyingBulk}
                        onClick={() => handleBulkCompleteAction(true)}
                        className="w-full rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        {applyingBulk ? 'Updating...' : 'Mark Complete'}
                      </button>
                      <button
                        type="button"
                        disabled={applyingBulk}
                        onClick={() => handleBulkCompleteAction(false)}
                        className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] disabled:opacity-50 cursor-pointer"
                      >
                        Mark Incomplete
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Fetch Metadata */}
              <button
                type="button"
                disabled={applyingBulk || fetchingMetadata}
                onClick={async () => {
                  setActivePopover(null);
                  await onFetchMissingMetadata(selectedBookIds);
                  setSelectedBookIds([]);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${fetchingMetadata ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{fetchingMetadata ? 'Fetching...' : 'Fetch Metadata'}</span>
              </button>

              {/* Delete Popover Trigger */}
              <div className="relative">
                <button
                  type="button"
                  disabled={applyingBulk || fetchingMetadata}
                  onClick={() =>
                    setActivePopover((prev) => (prev === 'delete' ? null : 'delete'))
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--danger-text)] hover:opacity-90 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>

                {activePopover === 'delete' && (
                  <div className="absolute bottom-full right-0 mb-2 w-72 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5 shadow-xl space-y-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--foreground)]">
                        Delete {selectedBookIds.length}{' '}
                        {selectedBookIds.length === 1 ? 'selected volume' : 'selected volumes'}?
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--muted)]">
                        Removes catalog records, sync progress, and reading sessions for these volumes.
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deleteFilesFromDisk}
                        onChange={(e) => setDeleteFilesFromDisk(e.target.checked)}
                        className="rounded border-[var(--border)] accent-[var(--primary)]"
                      />
                      <span>Also delete ebook files from disk</span>
                    </label>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setActivePopover(null)}
                        className="rounded px-2.5 py-1 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={applyingBulk}
                        onClick={handleBulkDeleteConfirm}
                        className="rounded-md bg-[var(--danger-fill)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--danger-fill-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        {applyingBulk ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
