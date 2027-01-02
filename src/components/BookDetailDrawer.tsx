import {
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  ImagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {
  Book,
  DeviceProgressRecord,
  KosyncUser,
  MetadataCandidate,
  ReadingSession,
} from '../../shared/types';
import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatDuration,
  parseLocalDateTimeToUnix,
  toDateInputValue,
} from '../utils/format';
import {BookCover} from './BookCover';

interface BookDetailDrawerProps {
  bookId: string | null;
  users: KosyncUser[];
  onClose: () => void;
  onBookUpdated: () => Promise<void>;
  onBookDeleted: () => Promise<void>;
}

export function BookDetailDrawer({
  bookId,
  users,
  onClose,
  onBookUpdated,
  onBookDeleted,
}: BookDetailDrawerProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [sessions, setSessions] = useState<ReadingSession[]>([]);
  const [deviceProgress, setDeviceProgress] = useState<DeviceProgressRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthors, setEditAuthors] = useState('');
  const [editSeries, setEditSeries] = useState('');
  const [editSeriesIndex, setEditSeriesIndex] = useState('');
  const [editPublisher, setEditPublisher] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [autoFillingEdit, setAutoFillingEdit] = useState(false);
  const [autoFillNotice, setAutoFillNotice] = useState<string | null>(null);
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null);
  const [pendingCoverPreviewUrl, setPendingCoverPreviewUrl] = useState<string | null>(null);
  const [pendingRemoveCover, setPendingRemoveCover] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = useState(false);

  const [togglingComplete, setTogglingComplete] = useState(false);
  const [completionDate, setCompletionDate] = useState(() => toDateInputValue());

  const [showLogSession, setShowLogSession] = useState(false);
  const [sessionDate, setSessionDate] = useState(() => toDateInputValue());
  const [sessionTime, setSessionTime] = useState('20:00');
  const [sessionDevice, setSessionDevice] = useState('Manual Log');
  const [sessionUserId, setSessionUserId] = useState('');
  const [sessionMinutes, setSessionMinutes] = useState('30');
  const [sessionPages, setSessionPages] = useState('0');
  const [sessionPct, setSessionPct] = useState('');
  const [sessionMarkComplete, setSessionMarkComplete] = useState(false);
  const [savingSession, setSavingSession] = useState(false);

  const [copiedMd5, setCopiedMd5] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [showFetchMetadata, setShowFetchMetadata] = useState(false);
  const [metaQuery, setMetaQuery] = useState('');
  const [metaMode, setMetaMode] = useState<'missing' | 'overwrite'>('missing');
  const [metaIncludeCover, setMetaIncludeCover] = useState(true);
  const [searchingMeta, setSearchingMeta] = useState(false);
  const [applyingCandidateId, setApplyingCandidateId] = useState<string | null>(null);
  const [metaCandidates, setMetaCandidates] = useState<MetadataCandidate[]>([]);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [hasSearchedMeta, setHasSearchedMeta] = useState(false);
  const [brokenThumbIds, setBrokenThumbIds] = useState<Record<string, boolean>>({});

  const loadDetail = async (id: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/books/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error('Failed to load book');
      const data = await res.json();
      setBook(data.book);
      setSessions(data.sessions || []);
      setDeviceProgress(data.deviceProgress || []);

      setEditTitle(data.book.title || '');
      setEditAuthors(data.book.authors || '');
      setEditSeries(data.book.series || '');
      setEditSeriesIndex(
        data.book.seriesIndex !== null && data.book.seriesIndex !== undefined
          ? String(data.book.seriesIndex)
          : ''
      );
      setEditPublisher(data.book.publisher || '');
      setEditTags((data.book.tags || []).join(', '));
      setEditDesc(data.book.description || '');
      setAutoFillNotice(null);
      setCompletionDate(toDateInputValue(data.book.completedAt));
      setSessionPct(
        data.book.progress ? String(Math.round(data.book.progress.percentage * 100)) : ''
      );
      setSessionPages(data.book.pageCount > 0 ? String(data.book.pageCount) : '0');
    } finally {
      setLoading(false);
    }
  };

  const clearPendingCover = () => {
    setPendingCoverFile(null);
    setPendingCoverPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPendingRemoveCover(false);
    setEditError(null);
    setAutoFillNotice(null);
    if (coverInputRef.current) {
      coverInputRef.current.value = '';
    }
  };

  useEffect(() => {
    return () => {
      if (pendingCoverPreviewUrl) {
        URL.revokeObjectURL(pendingCoverPreviewUrl);
      }
    };
  }, [pendingCoverPreviewUrl]);

  useEffect(() => {
    if (bookId) {
      setIsEditing(false);
      clearPendingCover();
      setConfirmDelete(false);
      setShowLogSession(false);
      setShowFetchMetadata(false);
      setMetaCandidates([]);
      setMetaError(null);
      setHasSearchedMeta(false);
      setBrokenThumbIds({});
      setSessionDate(toDateInputValue());
      setSessionTime('20:00');
      setSessionMarkComplete(false);
      setSessionUserId(users[0]?.id || '');
      loadDetail(bookId);
    } else {
      clearPendingCover();
      setBook(null);
    }
  }, [bookId]);

  if (!bookId) return null;

  const handleCoverFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setEditError('Cover image must be 15 MB or smaller.');
      if (coverInputRef.current) coverInputRef.current.value = '';
      return;
    }
    setEditError(null);
    setPendingRemoveCover(false);
    setPendingCoverFile(file);
    setPendingCoverPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleAutoFillEditMetadata = async () => {
    if (!book) return;
    setAutoFillingEdit(true);
    setEditError(null);
    setAutoFillNotice(null);
    try {
      const qTitle = editTitle.trim() || book.title;
      const qAuthors =
        editAuthors.trim() && editAuthors.trim().toLowerCase() !== 'unknown author'
          ? editAuthors.trim()
          : '';
      const query = qAuthors ? `${qTitle} ${qAuthors}` : qTitle;

      const res = await fetch(`/api/books/${encodeURIComponent(book.id)}/metadata/search`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({query}),
      });
      if (!res.ok) throw new Error('Failed to look up bibliographic metadata');
      const data = await res.json();
      const candidates = (data.candidates || []) as MetadataCandidate[];
      if (candidates.length === 0) {
        setAutoFillNotice('No matching online metadata found. Try adjusting title or author.');
        return;
      }

      const best =
        candidates.find((c) => c.series || c.seriesIndex !== null) && candidates[0]?.score
          ? candidates.find(
              (c) => (c.series || c.seriesIndex !== null) && c.score >= candidates[0].score - 12
            ) || candidates[0]
          : candidates[0];

      const filledFields: string[] = [];
      if ((!editTitle.trim() || editTitle.trim() === 'Untitled Volume') && best.title) {
        setEditTitle(best.title);
        filledFields.push('Title');
      }
      if (
        (!editAuthors.trim() || editAuthors.trim().toLowerCase() === 'unknown author') &&
        best.authors &&
        best.authors.toLowerCase() !== 'unknown author'
      ) {
        setEditAuthors(best.authors);
        filledFields.push('Authors');
      }
      if (!editSeries.trim() && best.series) {
        setEditSeries(best.series);
        filledFields.push('Series');
      }
      if (editSeriesIndex.trim() === '' && best.seriesIndex !== null && best.seriesIndex !== undefined) {
        setEditSeriesIndex(String(best.seriesIndex));
        filledFields.push('Book #');
      }
      if (!editPublisher.trim() && best.publisher) {
        setEditPublisher(best.publisher);
        filledFields.push('Publisher');
      }
      if (!editTags.trim() && best.tags.length > 0) {
        setEditTags(best.tags.join(', '));
        filledFields.push('Subjects');
      }
      if (!editDesc.trim() && best.description) {
        setEditDesc(best.description);
        filledFields.push('Synopsis');
      }

      if (filledFields.length === 0) {
        setAutoFillNotice(
          `Matched “${best.title}”, but all available fields are already filled. Clear a field or use Fetch Metadata to overwrite.`
        );
      } else {
        setAutoFillNotice(
          `Filled ${filledFields.join(', ')} from ${
            best.source === 'google_books' ? 'Google Books' : 'Open Library'
          }. Review and click Save Changes.`
        );
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Auto-fill lookup failed');
    } finally {
      setAutoFillingEdit(false);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!book) return;

    let parsedSeriesIndex: number | null = null;
    if (editSeriesIndex.trim() !== '') {
      const n = Number(editSeriesIndex.trim());
      if (!Number.isFinite(n) || n < 0) {
        setEditError('Book number in series must be a valid non-negative number.');
        return;
      }
      parsedSeriesIndex = n;
    }

    setSaving(true);
    setEditError(null);
    try {
      const tagsArray = editTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await fetch(`/api/books/${encodeURIComponent(book.id)}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          title: editTitle,
          authors: editAuthors,
          series: editSeries || null,
          seriesIndex: parsedSeriesIndex,
          publisher: editPublisher || null,
          description: editDesc || null,
          tags: tagsArray,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setEditError(errData.error || 'Failed to save metadata');
        return;
      }

      if (pendingCoverFile) {
        const formData = new FormData();
        formData.append('cover', pendingCoverFile);
        const coverRes = await fetch(`/api/books/${encodeURIComponent(book.id)}/cover`, {
          method: 'POST',
          body: formData,
        });
        if (!coverRes.ok) {
          const errData = await coverRes.json().catch(() => ({}));
          setEditError(errData.error || 'Metadata saved, but failed to upload cover image');
          await loadDetail(book.id);
          await onBookUpdated();
          return;
        }
      } else if (pendingRemoveCover && book.hasCover) {
        const delRes = await fetch(`/api/books/${encodeURIComponent(book.id)}/cover`, {
          method: 'DELETE',
        });
        if (!delRes.ok) {
          const errData = await delRes.json().catch(() => ({}));
          setEditError(errData.error || 'Metadata saved, but failed to remove cover image');
          await loadDetail(book.id);
          await onBookUpdated();
          return;
        }
      }

      clearPendingCover();
      setIsEditing(false);
      await loadDetail(book.id);
      await onBookUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCompleted = async (nextCompleted: boolean, dateValue?: string) => {
    if (!book) return;
    setTogglingComplete(true);
    try {
      const completedAt = nextCompleted
        ? parseLocalDateTimeToUnix(dateValue || completionDate || toDateInputValue(), '12:00')
        : null;
      const res = await fetch(`/api/books/${encodeURIComponent(book.id)}`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({isCompleted: nextCompleted, completedAt}),
      });
      if (res.ok) {
        await loadDetail(book.id);
        await onBookUpdated();
      }
    } finally {
      setTogglingComplete(false);
    }
  };

  const handleLogSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!book) return;
    setSavingSession(true);
    try {
      const mins = Math.max(0, Number(sessionMinutes) || 0);
      const pages = Math.max(0, Number(sessionPages) || 0);
      const startedAt = parseLocalDateTimeToUnix(sessionDate, sessionTime);
      const endedAt = startedAt + mins * 60;
      const pctNum = sessionPct !== '' ? Math.max(0, Math.min(100, Number(sessionPct))) : null;

      const res = await fetch(`/api/books/${encodeURIComponent(book.id)}/sessions`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          userId: sessionUserId || null,
          deviceName: sessionDevice.trim() || 'Manual Log',
          startedAt,
          endedAt,
          durationMinutes: mins,
          pagesRead: pages,
          progressEnd: sessionMarkComplete && pctNum === null ? 100 : pctNum,
          markComplete: sessionMarkComplete,
        }),
      });

      if (res.ok) {
        setShowLogSession(false);
        await loadDetail(book.id);
        await onBookUpdated();
      }
    } finally {
      setSavingSession(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!book) return;
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {method: 'DELETE'});
    if (res.ok) {
      await loadDetail(book.id);
      await onBookUpdated();
    }
  };

  const handleDelete = async () => {
    if (!book) return;
    await fetch(`/api/books/${encodeURIComponent(book.id)}`, {method: 'DELETE'});
    await onBookDeleted();
    onClose();
  };

  const runMetadataSearch = async (targetBook: Book, queryOverride?: string) => {
    setSearchingMeta(true);
    setMetaError(null);
    try {
      const res = await fetch(`/api/books/${encodeURIComponent(targetBook.id)}/metadata/search`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          query: queryOverride !== undefined ? queryOverride : metaQuery,
        }),
      });
      if (!res.ok) throw new Error('Failed to search bibliographic sources');
      const data = await res.json();
      setMetaCandidates(data.candidates || []);
      setHasSearchedMeta(true);
      setBrokenThumbIds({});
    } catch (err) {
      setMetaError((err as Error).message || 'Lookup failed');
    } finally {
      setSearchingMeta(false);
    }
  };

  const handleOpenFetchMetadata = () => {
    if (!book) return;
    if (showFetchMetadata) {
      setShowFetchMetadata(false);
      return;
    }
    setIsEditing(false);
    const defaultQuery =
      book.authors && book.authors.toLowerCase() !== 'unknown author'
        ? `${book.title} ${book.authors}`
        : book.title;
    setMetaQuery(defaultQuery);
    setShowFetchMetadata(true);
    if (!hasSearchedMeta) {
      void runMetadataSearch(book, defaultQuery);
    }
  };

  const handleApplyCandidate = async (candidate: MetadataCandidate) => {
    if (!book) return;
    setApplyingCandidateId(candidate.id);
    setMetaError(null);
    try {
      const res = await fetch(`/api/books/${encodeURIComponent(book.id)}/metadata/apply`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          candidate,
          mode: metaMode,
          includeCover: metaIncludeCover,
        }),
      });
      if (!res.ok) throw new Error('Failed to apply metadata');
      setShowFetchMetadata(false);
      await loadDetail(book.id);
      await onBookUpdated();
    } catch (err) {
      setMetaError((err as Error).message || 'Failed to save metadata');
    } finally {
      setApplyingCandidateId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[var(--backdrop)] backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Volume dossier"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-[var(--border)] bg-[var(--surface-elevated)] shadow-2xl overflow-y-auto">
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)]/95 px-6 py-4 backdrop-blur-sm">
          <span className="text-xs font-medium tracking-wider text-[var(--muted)]">
            Volume Dossier & Sync Telemetry
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close volume dossier"
            className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading || !book ? (
          <div className="p-8 space-y-4 animate-pulse">
            <div className="h-44 w-32 rounded bg-[var(--surface)]" />
            <div className="h-6 w-2/3 rounded bg-[var(--surface)]" />
            <div className="h-4 w-1/3 rounded bg-[var(--surface)]" />
          </div>
        ) : (
          <div className="p-6 space-y-8">
            {/* Top Specimen Header */}
            <div className="flex flex-col gap-6 sm:flex-row">
              <div className="shrink-0">
                <BookCover
                  title={book.title}
                  authors={book.authors}
                  format={book.format}
                  coverUrl={book.coverUrl}
                  size="lg"
                />
              </div>

              <div className="flex-1 min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--muted)] tabular-nums">
                  <span className="uppercase">{book.format}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(book.fileSize)}</span>
                  {book.pageCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{book.pageCount} pages</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{book.sourceType === 'watched' ? 'Watched folder' : 'Uploaded'}</span>
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-medium leading-tight text-[var(--foreground)] text-balance">
                  {book.title}
                </h2>
                <p className="text-sm font-medium text-[var(--muted)]">{book.authors}</p>

                {book.series && (
                  <p className="text-xs text-[var(--muted)]">
                    Series: <span className="text-[var(--foreground)]">{book.series}</span>
                    {book.seriesIndex !== null ? ` (Book ${book.seriesIndex})` : ''}
                  </p>
                )}

                {book.publisher && (
                  <p className="text-xs text-[var(--muted)]">
                    Publisher: <span className="text-[var(--foreground)]">{book.publisher}</span>
                  </p>
                )}

                {book.tags.length > 0 && (
                  <p className="text-xs text-[var(--muted)]">
                    Subjects: <span className="text-[var(--foreground)]">{book.tags.join(' · ')}</span>
                  </p>
                )}

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={togglingComplete}
                    onClick={() => handleToggleCompleted(!book.manualCompleted)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                      book.isCompleted
                        ? 'border-[var(--primary)] bg-[var(--primary-tint)] text-[var(--primary-text)] hover:opacity-90'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--surface)]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {togglingComplete
                        ? 'Saving...'
                        : book.manualCompleted
                        ? 'Completed (Unmark)'
                        : 'Mark Complete'}
                    </span>
                  </button>

                  <a
                    href={book.downloadUrl}
                    download={book.fileName}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download {book.format.toUpperCase()}</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleOpenFetchMetadata}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      showFetchMetadata
                        ? 'border-[var(--primary)] bg-[var(--primary-tint)] text-[var(--primary-text)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--surface)]'
                    }`}
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>{showFetchMetadata ? 'Close Lookup' : 'Fetch Metadata'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowFetchMetadata(false);
                      setIsEditing((v) => {
                        if (v) clearPendingCover();
                        return !v;
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{isEditing ? 'Cancel Edit' : 'Edit Metadata'}</span>
                  </button>

                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--danger-fill)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--danger-fill-hover)] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  )}
                </div>

                {book.isCompleted && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-[var(--muted)]">
                    <span>
                      Finished on{' '}
                      <strong className="font-medium text-[var(--foreground)]">
                        {formatDate(book.completedAt)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <label className="inline-flex items-center gap-1.5">
                      <span>Change date:</span>
                      <input
                        type="date"
                        value={completionDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCompletionDate(val);
                          if (val) handleToggleCompleted(true, val);
                        }}
                        className="rounded border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>

            {/* Online Metadata Lookup */}
            {showFetchMetadata && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-medium">
                      Fetch Bibliographic Metadata
                    </h3>
                    <p className="text-xs text-[var(--muted)]">
                      Queries Google Books and Open Library for author, series, book number, synopsis, publisher, subjects, and cover art.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (book) void runMetadataSearch(book);
                  }}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="text"
                    value={metaQuery}
                    onChange={(e) => setMetaQuery(e.target.value)}
                    placeholder="Title and author..."
                    className="flex-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={searchingMeta || !metaQuery.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${searchingMeta ? 'animate-spin' : ''}`} />
                    <span>{searchingMeta ? 'Searching...' : 'Search'}</span>
                  </button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border)] py-2.5 text-xs">
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--foreground)]">
                      <input
                        type="radio"
                        name="metaMode"
                        checked={metaMode === 'missing'}
                        onChange={() => setMetaMode('missing')}
                        className="accent-[var(--primary)]"
                      />
                      <span>Fill missing fields only</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--foreground)]">
                      <input
                        type="radio"
                        name="metaMode"
                        checked={metaMode === 'overwrite'}
                        onChange={() => setMetaMode('overwrite')}
                        className="accent-[var(--primary)]"
                      />
                      <span>Overwrite existing</span>
                    </label>
                  </div>

                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--foreground)]">
                    <input
                      type="checkbox"
                      checked={metaIncludeCover}
                      onChange={(e) => setMetaIncludeCover(e.target.checked)}
                      className="rounded border-[var(--border)] accent-[var(--primary)]"
                    />
                    <span>Fetch cover art</span>
                  </label>
                </div>

                {metaError && (
                  <p className="text-xs font-medium text-[var(--danger-text)]">{metaError}</p>
                )}

                {searchingMeta ? (
                  <div className="space-y-3 py-2">
                    {[0, 1, 2].map((idx) => (
                      <div
                        key={idx}
                        className="flex gap-3 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] p-3 animate-pulse"
                      >
                        <div className="h-16 w-12 shrink-0 rounded bg-[var(--surface)]" />
                        <div className="flex-1 space-y-2 py-1">
                          <div className="h-4 w-1/2 rounded bg-[var(--surface)]" />
                          <div className="h-3 w-1/3 rounded bg-[var(--surface)]" />
                          <div className="h-3 w-4/5 rounded bg-[var(--surface)]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : hasSearchedMeta && metaCandidates.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--muted)]">
                    No matching records found. Try simplifying the search query to just the book title or author.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface-elevated)]">
                    {metaCandidates.map((cand) => {
                      const showThumb = Boolean(cand.coverUrl) && !brokenThumbIds[cand.id];
                      const metaBits = [
                        cand.source === 'google_books' ? 'Google Books' : 'Open Library',
                        cand.publisher,
                        cand.publishedYear,
                        cand.pageCount ? `${cand.pageCount} pp` : null,
                      ].filter(Boolean);

                      return (
                        <div key={cand.id} className="flex items-start gap-3.5 p-3.5">
                          <div className="h-16 w-12 shrink-0 overflow-hidden rounded-[3px] border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center">
                            {showThumb ? (
                              <img
                                src={cand.coverUrl!}
                                alt=""
                                loading="lazy"
                                onError={() =>
                                  setBrokenThumbIds((prev) => ({...prev, [cand.id]: true}))
                                }
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <BookOpen className="h-4 w-4 text-[var(--muted)] opacity-60" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <p className="text-[11px] font-medium text-[var(--muted)] tabular-nums">
                              {metaBits.join(' · ')}
                            </p>
                            <h4 className="font-display text-sm font-medium text-[var(--foreground)] leading-snug">
                              {cand.title}
                            </h4>
                            <p className="text-xs text-[var(--muted)]">{cand.authors}</p>
                            {cand.series && (
                              <p className="text-xs text-[var(--primary-text)] font-medium">
                                Series: {cand.series}
                                {cand.seriesIndex !== null ? ` · Book ${cand.seriesIndex}` : ''}
                              </p>
                            )}
                            {cand.description && (
                              <p className="text-xs text-[var(--foreground)]/80 line-clamp-2 leading-relaxed">
                                {cand.description}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={applyingCandidateId !== null}
                            onClick={() => handleApplyCandidate(cand)}
                            className="rounded-md border border-[var(--primary)] bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {applyingCandidateId === cand.id ? 'Applying...' : 'Apply'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Metadata Editor */}
            {isEditing && (
              <form
                onSubmit={handleSaveMetadata}
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-medium">Edit Bibliographic Metadata</h3>
                  <button
                    type="button"
                    disabled={autoFillingEdit || saving}
                    onClick={handleAutoFillEditMetadata}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${autoFillingEdit ? 'animate-spin' : ''}`} />
                    <span>{autoFillingEdit ? 'Looking up...' : 'Auto-Fill Online'}</span>
                  </button>
                </div>

                {autoFillNotice && (
                  <p className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--foreground)]">
                    {autoFillNotice}
                  </p>
                )}

                {/* Cover Image Upload */}
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-[3px] border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center">
                      {pendingCoverPreviewUrl ? (
                        <img
                          src={pendingCoverPreviewUrl}
                          alt="Selected cover preview"
                          className="h-full w-full object-contain"
                        />
                      ) : !pendingRemoveCover && book.coverUrl ? (
                        <img
                          src={book.coverUrl}
                          alt={`Current cover of ${book.title}`}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <ImagePlus className="h-5 w-5 text-[var(--muted)] opacity-60" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 min-w-[180px] space-y-1.5">
                      <p className="text-xs font-medium text-[var(--foreground)]">Cover Image</p>
                      <p className="text-[11px] text-[var(--muted)]">
                        {pendingCoverFile
                          ? `Selected: ${pendingCoverFile.name}`
                          : pendingRemoveCover
                          ? 'Current cover will be removed when saved'
                          : book.hasCover
                          ? 'Upload a new JPG, PNG, WebP, GIF, or AVIF image to replace the cover.'
                          : 'Upload a JPG, PNG, WebP, GIF, or AVIF image (max 15 MB).'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <label className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer whitespace-nowrap">
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{pendingCoverFile || (book.hasCover && !pendingRemoveCover) ? 'Replace Cover' : 'Upload Cover'}</span>
                          <input
                            ref={coverInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.jpg,.jpeg,.png,.webp,.gif,.avif"
                            onChange={handleCoverFileSelect}
                            className="sr-only"
                          />
                        </label>

                        {pendingCoverFile ? (
                          <button
                            type="button"
                            onClick={clearPendingCover}
                            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                          >
                            Clear Selection
                          </button>
                        ) : book.hasCover && !pendingRemoveCover ? (
                          <button
                            type="button"
                            onClick={() => setPendingRemoveCover(true)}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)] cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Remove Cover</span>
                          </button>
                        ) : pendingRemoveCover ? (
                          <button
                            type="button"
                            onClick={() => setPendingRemoveCover(false)}
                            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                          >
                            Keep Existing Cover
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>

                {editError && (
                  <p className="text-xs font-medium text-[var(--danger-text)]">{editError}</p>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1">Title</label>
                    <input
                      type="text"
                      required
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1">Authors</label>
                    <input
                      type="text"
                      value={editAuthors}
                      onChange={(e) => setEditAuthors(e.target.value)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1">Series</label>
                    <input
                      type="text"
                      value={editSeries}
                      onChange={(e) => setEditSeries(e.target.value)}
                      placeholder="e.g. The Expanse"
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                      Book # in Series
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={editSeriesIndex}
                      onChange={(e) => setEditSeriesIndex(e.target.value)}
                      placeholder="e.g. 1"
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-xs font-medium text-[var(--muted)] mb-1">Publisher</label>
                    <input
                      type="text"
                      value={editPublisher}
                      onChange={(e) => setEditPublisher(e.target.value)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--muted)] mb-1">
                    Subjects / Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--muted)] mb-1">Synopsis</label>
                  <textarea
                    rows={3}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingCover();
                      setIsEditing(false);
                    }}
                    className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--muted)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-md bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] cursor-pointer"
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            {/* Description */}
            {book.description && !isEditing && (
              <div className="border-t border-[var(--border)] pt-5">
                <h3 className="text-xs font-medium tracking-wider text-[var(--muted)] mb-2">
                  Synopsis
                </h3>
                <p className="text-sm leading-relaxed text-[var(--foreground)]/90 whitespace-pre-line">
                  {book.description}
                </p>
              </div>
            )}

            {/* Kosync Identity & Cross-Device Progress */}
            <div className="border-t border-[var(--border)] pt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-medium tracking-wider text-[var(--muted)]">
                  Kosync Document Identity & Progress
                </h3>
                {book.partialMd5 && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(book.partialMd5 || '');
                      setCopiedMd5(true);
                      setTimeout(() => setCopiedMd5(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    {copiedMd5 ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>partial_md5: {book.partialMd5}</span>
                  </button>
                )}
              </div>

              {deviceProgress.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">
                  No Kosync progress pushed yet for this document hash.
                </p>
              ) : (
                <div className="rounded-md border border-[var(--border)] bg-[var(--background)] divide-y divide-[var(--border)]">
                  {deviceProgress.map((dp) => (
                    <div key={dp.id} className="flex items-center justify-between px-4 py-3 text-xs">
                      <div>
                        <p className="font-medium text-[var(--foreground)]">
                          {dp.device || 'KOReader'} · <span className="text-[var(--muted)]">{dp.username}</span>
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--muted)] truncate max-w-xs">
                          {dp.progress}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-semibold tabular-nums text-[var(--primary-text)]">
                          {Math.round(dp.percentage * 100)}%
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          {formatDateTime(dp.updated_at)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Per-Book Reading Sessions Timeline */}
            <div className="border-t border-[var(--border)] pt-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-medium tracking-wider text-[var(--muted)]">
                    Reading Sessions History
                  </h3>
                  <p className="mt-1 text-xs text-[var(--muted)] tabular-nums">
                    {book.stats.sessionCount} sessions · {formatDuration(book.stats.totalSeconds)} total ·{' '}
                    {book.stats.totalPagesRead} pages turned
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLogSession((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Log Session</span>
                </button>
              </div>

              {showLogSession && (
                <form
                  onSubmit={handleLogSession}
                  className="rounded-md border border-[var(--border)] bg-[var(--background)] p-4 space-y-3"
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                        Date Read
                      </label>
                      <input
                        type="date"
                        required
                        value={sessionDate}
                        onChange={(e) => setSessionDate(e.target.value)}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                        Start Time
                      </label>
                      <input
                        type="time"
                        value={sessionTime}
                        onChange={(e) => setSessionTime(e.target.value)}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                        Minutes
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={sessionMinutes}
                        onChange={(e) => setSessionMinutes(e.target.value)}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                        Pages Read
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={sessionPages}
                        onChange={(e) => setSessionPages(e.target.value)}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                        Device / Medium
                      </label>
                      <input
                        type="text"
                        list="jackdaw-session-devices"
                        value={sessionDevice}
                        onChange={(e) => setSessionDevice(e.target.value)}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs"
                      />
                      <datalist id="jackdaw-session-devices">
                        <option value="Manual Log" />
                        <option value="Paper / Print" />
                        <option value="Kindle" />
                        <option value="Boox" />
                        <option value="Kobo" />
                        <option value="Xteink X4 (CrossPoint)" />
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                        End Progress % (optional)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={sessionPct}
                        onChange={(e) => setSessionPct(e.target.value)}
                        placeholder="e.g. 100"
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    {users.length > 0 && (
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                          Reader Profile
                        </label>
                        <select
                          value={sessionUserId}
                          onChange={(e) => setSessionUserId(e.target.value)}
                          className="w-full rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs"
                        >
                          <option value="">Shared / Unassigned</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.username}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sessionMarkComplete}
                        onChange={(e) => setSessionMarkComplete(e.target.checked)}
                        className="rounded border-[var(--border)] accent-[var(--primary)]"
                      />
                      <span>Also mark book as completed on this date</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowLogSession(false)}
                        className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--muted)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingSession}
                        className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {savingSession ? 'Saving...' : 'Save Session'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {sessions.length === 0 ? (
                <div className="rounded-md border border-[var(--border)] bg-[var(--background)] p-6 text-center text-xs text-[var(--muted)]">
                  <Clock className="mx-auto mb-2 h-5 w-5 opacity-60" />
                  No reading sessions logged yet. Sync from your device or click Log Session to record a past or current read.
                </div>
              ) : (
                <div className="rounded-md border border-[var(--border)] bg-[var(--background)] divide-y divide-[var(--border)]">
                  {sessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--foreground)]">
                          {s.device_name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                          {formatDateTime(s.started_at)} · {s.source.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <p className="font-semibold text-[var(--foreground)]">
                            {s.duration_seconds > 0 ? formatDuration(s.duration_seconds) : 'Logged'}
                          </p>
                          <p className="text-[11px] text-[var(--muted)]">
                            {s.pages_read > 0 ? `${s.pages_read} pp` : '—'}
                            {s.progress_end !== null
                              ? ` · ${Math.round(s.progress_end * 100)}%`
                              : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSession(s.id)}
                          aria-label="Remove reading session"
                          title="Remove reading session"
                          className="rounded p-1 text-[var(--muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
