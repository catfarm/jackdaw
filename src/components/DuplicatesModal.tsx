import {CheckCircle2, Layers, RefreshCw, Trash2, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {DuplicateBookItem, DuplicateReason, DuplicatesScanResult} from '../../shared/types';
import {formatBytes, formatDate, formatDuration} from '../utils/format';
import {BookCover} from './BookCover';

interface DuplicatesModalProps {
  open: boolean;
  onClose: () => void;
  onSelectBook: (bookId: string) => void;
  onResolved: (message: string) => Promise<void>;
}

const REASON_LABELS: Record<DuplicateReason, string> = {
  exact_file: 'Exact file match (identical MD5)',
  same_hash: 'Same KOReader content hash',
  same_title_author: 'Same title & author',
  same_title: 'Matching title (unattributed copy)',
};

export function DuplicatesModal({
  open,
  onClose,
  onSelectBook,
  onResolved,
}: DuplicatesModalProps) {
  const [scan, setScan] = useState<DuplicatesScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'exact' | 'metadata'>('all');
  const [selectedKeepByGroup, setSelectedKeepByGroup] = useState<Record<string, string>>({});
  const [mergeMetadata, setMergeMetadata] = useState(true);
  const [deleteFiles, setDeleteFiles] = useState(true);
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  const [busyBookId, setBusyBookId] = useState<string | null>(null);
  const [autoResolving, setAutoResolving] = useState(false);

  const syncSelections = (data: DuplicatesScanResult) => {
    setSelectedKeepByGroup((prev) => {
      const next: Record<string, string> = {};
      for (const g of data.groups) {
        const prevChoice = prev[g.groupId];
        const stillExists = prevChoice && g.books.some((b) => b.id === prevChoice);
        next[g.groupId] = stillExists ? prevChoice : g.recommendedKeepId;
      }
      return next;
    });
  };

  const loadDuplicates = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/books/duplicates');
      if (!res.ok) throw new Error('Failed to scan library for duplicates');
      const data = (await res.json()) as DuplicatesScanResult;
      setScan(data);
      syncSelections(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadDuplicates();
    }
  }, [open]);

  if (!open) return null;

  const groups = scan?.groups || [];
  const exactGroups = groups.filter(
    (g) => g.reason === 'exact_file' || g.reason === 'same_hash'
  );
  const metadataGroups = groups.filter(
    (g) => g.reason === 'same_title_author' || g.reason === 'same_title'
  );

  const visibleGroups =
    filterMode === 'exact'
      ? exactGroups
      : filterMode === 'metadata'
      ? metadataGroups
      : groups;

  const handleMergeGroup = async (groupId: string) => {
    const group = groups.find((g) => g.groupId === groupId);
    if (!group) return;
    const keepBookId = selectedKeepByGroup[groupId] || group.recommendedKeepId;
    const removeBookIds = group.books.filter((b) => b.id !== keepBookId).map((b) => b.id);
    if (removeBookIds.length === 0) return;

    setBusyGroupId(groupId);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/books/duplicates/merge', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          keepBookId,
          removeBookIds,
          mergeMetadata,
          deleteFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to merge duplicate group');
      setScan(data.scan);
      syncSelections(data.scan);
      await onResolved(
        `Merged ${data.result.removedCount} duplicate ${
          data.result.removedCount === 1 ? 'copy' : 'copies'
        } · ${formatBytes(data.result.reclaimedBytes)} reclaimed`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to merge duplicates');
    } finally {
      setBusyGroupId(null);
    }
  };

  const handleAutoResolveExact = async () => {
    setAutoResolving(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/books/duplicates/auto-resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({reasons: ['exact_file', 'same_hash']}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auto-resolve failed');
      setScan(data.scan);
      syncSelections(data.scan);
      await onResolved(
        `Resolved ${data.resolvedGroups} exact ${
          data.resolvedGroups === 1 ? 'group' : 'groups'
        } · removed ${data.removedCount} ${
          data.removedCount === 1 ? 'copy' : 'copies'
        } (${formatBytes(data.reclaimedBytes)})`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Auto-resolve failed');
    } finally {
      setAutoResolving(false);
    }
  };

  const handleDeleteSingleCopy = async (book: DuplicateBookItem) => {
    setBusyBookId(book.id);
    setErrorMsg(null);
    try {
      const qs = deleteFiles && book.sourceType === 'watched' ? '?deleteWatchedFile=1' : '';
      const res = await fetch(`/api/books/${encodeURIComponent(book.id)}${qs}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to remove duplicate copy');
      await loadDuplicates();
      await onResolved(`Removed duplicate copy “${book.title}”`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove copy');
    } finally {
      setBusyBookId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicates-modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-4xl flex-col rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2
              id="duplicates-modal-title"
              className="font-display text-xl font-medium text-[var(--foreground)] text-balance"
            >
              Duplicate Volumes
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
              {scan
                ? scan.totalGroups === 0
                  ? 'No duplicate volumes found across file hashes or title/author pairs.'
                  : `${scan.totalGroups} ${
                      scan.totalGroups === 1 ? 'group' : 'groups'
                    } · ${scan.totalExtraCopies} extra ${
                      scan.totalExtraCopies === 1 ? 'copy' : 'copies'
                    } · ${formatBytes(scan.totalReclaimableBytes)} reclaimable`
                : 'Scanning library catalog...'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadDuplicates}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Rescan</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close duplicate manager"
              className="rounded-md p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        {groups.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--background)] px-6 py-3 text-xs">
            <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
              {[
                {id: 'all' as const, label: `All (${groups.length})`},
                {id: 'exact' as const, label: `Exact Hash (${exactGroups.length})`},
                {id: 'metadata' as const, label: `Title & Edition (${metadataGroups.length})`},
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`rounded-[4px] px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums transition-colors cursor-pointer ${
                    filterMode === tab.id
                      ? 'bg-[var(--surface-elevated)] text-[var(--foreground)] shadow-xs'
                      : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-[var(--foreground)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeMetadata}
                  onChange={(e) => setMergeMetadata(e.target.checked)}
                  className="rounded border-[var(--border)] accent-[var(--primary)]"
                />
                <span>Carry over missing metadata & completion</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-[var(--foreground)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteFiles}
                  onChange={(e) => setDeleteFiles(e.target.checked)}
                  className="rounded border-[var(--border)] accent-[var(--primary)]"
                />
                <span>Delete extra files on disk</span>
              </label>

              {exactGroups.length > 0 && (
                <button
                  type="button"
                  disabled={autoResolving || busyGroupId !== null}
                  onClick={handleAutoResolveExact}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>
                    {autoResolving
                      ? 'Merging...'
                      : `Auto-Merge Exact (${exactGroups.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {errorMsg && (
            <div className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2.5 text-xs text-[var(--danger-text)]">
              {errorMsg}
            </div>
          )}

          {loading && !scan ? (
            <div className="space-y-4">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-36 animate-pulse rounded-md border border-[var(--border)] bg-[var(--background)]"
                />
              ))}
            </div>
          ) : visibleGroups.length === 0 ? (
            <div className="rounded-md border border-[var(--border)] bg-[var(--background)] px-6 py-14 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--primary-text)]" aria-hidden="true" />
              <h3 className="mt-3 font-display text-lg font-medium text-[var(--foreground)]">
                {groups.length === 0 ? 'Library has no duplicates' : 'No duplicates in this filter'}
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--muted)]">
                Jackdaw checks identical file MD5 hashes, KOReader partial content hashes, and matching title/author pairs across formats.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {visibleGroups.map((group) => {
                const selectedKeepId =
                  selectedKeepByGroup[group.groupId] || group.recommendedKeepId;
                const reclaimableForSelection = group.books
                  .filter((b) => b.id !== selectedKeepId)
                  .reduce((sum, b) => sum + b.fileSize, 0);
                const isBusy = busyGroupId === group.groupId;

                return (
                  <div
                    key={group.groupId}
                    className="rounded-md border border-[var(--border)] bg-[var(--background)]"
                  >
                    {/* Group Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)] tabular-nums">
                        <span className="font-semibold text-[var(--foreground)]">
                          {REASON_LABELS[group.reason]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{group.books.length} copies</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(reclaimableForSelection)} reclaimable</span>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy || autoResolving || busyBookId !== null}
                        onClick={() => handleMergeGroup(group.groupId)}
                        className="rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isBusy ? 'Merging...' : 'Keep Selected & Merge'}
                      </button>
                    </div>

                    {/* Copy Rows */}
                    <div className="divide-y divide-[var(--border)]">
                      {group.books.map((book) => {
                        const isKeep = book.id === selectedKeepId;
                        const activityParts: string[] = [];
                        if (book.sessionCount > 0) {
                          activityParts.push(
                            `${book.sessionCount} ${
                              book.sessionCount === 1 ? 'session' : 'sessions'
                            } (${formatDuration(book.totalSeconds)})`
                          );
                        }
                        if (book.isCompleted) {
                          activityParts.push('Completed');
                        } else if (book.progressPct > 0) {
                          activityParts.push(`${book.progressPct}% read`);
                        }

                        return (
                          <div
                            key={book.id}
                            className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors ${
                              isKeep ? 'bg-[var(--surface-elevated)]' : ''
                            }`}
                          >
                            <div className="flex items-start gap-3.5 min-w-0 flex-1">
                              <input
                                type="radio"
                                name={group.groupId}
                                checked={isKeep}
                                onChange={() =>
                                  setSelectedKeepByGroup((prev) => ({
                                    ...prev,
                                    [group.groupId]: book.id,
                                  }))
                                }
                                aria-label={`Keep ${book.fileName}`}
                                className="mt-2 accent-[var(--primary)] cursor-pointer shrink-0"
                              />

                              <BookCover
                                title={book.title}
                                authors={book.authors}
                                format={book.format}
                                coverUrl={book.coverUrl}
                                size="sm"
                              />

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)] tabular-nums">
                                  <span className="uppercase font-medium text-[var(--foreground)]">
                                    {book.format}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatBytes(book.fileSize)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {book.sourceType === 'watched' ? 'Watched folder' : 'Uploaded'}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>Added {formatDate(book.createdAt)}</span>
                                  {book.isRecommendedKeep && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-medium text-[var(--primary-text)]">
                                        Recommended primary
                                      </span>
                                    </>
                                  )}
                                </div>

                                <p className="font-display text-sm font-medium text-[var(--foreground)] truncate">
                                  {book.title}{' '}
                                  <span className="font-sans text-xs font-normal text-[var(--muted)]">
                                    by {book.authors}
                                  </span>
                                </p>

                                <p className="font-mono text-[11px] text-[var(--muted)] truncate">
                                  {book.fileName}
                                </p>

                                <p className="text-[11px] text-[var(--muted)] tabular-nums">
                                  {activityParts.length > 0
                                    ? activityParts.join(' · ')
                                    : 'No reading activity'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onSelectBook(book.id)}
                                className="rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Inspect
                              </button>
                              {!isKeep && (
                                <button
                                  type="button"
                                  disabled={busyBookId !== null || isBusy || autoResolving}
                                  onClick={() => handleDeleteSingleCopy(book)}
                                  title="Delete this copy without merging"
                                  className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>
                                    {busyBookId === book.id ? 'Removing...' : 'Delete'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Note */}
        <div className="border-t border-[var(--border)] px-6 py-3 text-[11px] text-[var(--muted)]">
          Merging transfers reading sessions, Kosync progress, and document MD5 aliases onto the selected primary copy so no reading history is lost.
        </div>
      </div>
    </div>
  );
}
