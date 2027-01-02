import {Suspense, lazy, useCallback, useEffect, useState} from 'react';
import {BookDetailDrawer} from './components/BookDetailDrawer';
import {DuplicatesModal} from './components/DuplicatesModal';
import {LibraryView} from './components/LibraryView';
import {TAB_PATHS, TopBar} from './components/TopBar';
import {UploadBooksModal} from './components/UploadBooksModal';

const GuildView = lazy(() =>
  import('./components/GuildView').then((m) => ({default: m.GuildView}))
);
const StatsView = lazy(() =>
  import('./components/StatsView').then((m) => ({default: m.StatsView}))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({default: m.SettingsView}))
);
import type {
  ActiveTab,
  Book,
  KosyncUser,
  SyncEndpointsInfo,
} from '../shared/types';

function getTabFromPathname(pathname: string): ActiveTab {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/stats' || clean.startsWith('/stats/')) return 'stats';
  if (clean === '/guild' || clean.startsWith('/guild/')) return 'guild';
  if (
    clean === '/settings' ||
    clean.startsWith('/settings/') ||
    clean === '/sync' ||
    clean.startsWith('/sync/')
  ) {
    return 'settings';
  }
  return 'library';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    getTabFromPathname(window.location.pathname)
  );
  const [books, setBooks] = useState<Book[]>([]);
  const [allBooksUnfiltered, setAllBooksUnfiltered] = useState<Book[]>([]);
  const [users, setUsers] = useState<KosyncUser[]>([]);
  const [endpoints, setEndpoints] = useState<SyncEndpointsInfo | null>(null);

  const [loadingBooks, setLoadingBooks] = useState(true);
  const [loadingSupport, setLoadingSupport] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedFormat, setSelectedFormat] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [sortBy, setSortBy] = useState('recent');

  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [duplicateGroupCount, setDuplicateGroupCount] = useState(0);
  const [fetchingMetadata, setFetchingMetadata] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [themePreference, setThemePreference] = useState<'system' | 'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('jackdaw-theme') || localStorage.getItem('folio-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'system';
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const resolvedTheme: 'light' | 'dark' =
    themePreference === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themePreference;

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  const handleToggleTheme = useCallback(() => {
    const next: 'light' | 'dark' = resolvedTheme === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
    try {
      localStorage.setItem('jackdaw-theme', next);
    } catch {
      // Ignore storage access errors
    }
  }, [resolvedTheme]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(getTabFromPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleTabChange = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    const nextPath = TAB_PATHS[tab];
    if (window.location.pathname !== nextPath) {
      window.history.pushState({tab}, '', nextPath);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 160);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchFilteredBooks = useCallback(async () => {
    setLoadingBooks(true);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (selectedFormat !== 'all') params.set('format', selectedFormat);
      if (selectedStatus !== 'all') params.set('status', selectedStatus);
      params.set('sort', sortBy);

      const res = await fetch(`/api/books?${params.toString()}`);
      const data = await res.json();
      setBooks(data.books || []);
    } finally {
      setLoadingBooks(false);
    }
  }, [debouncedQuery, selectedFormat, selectedStatus, sortBy]);

  const fetchMetadataAndSupport = useCallback(async () => {
    try {
      const [allRes, usrRes, epRes, dupRes] = await Promise.all([
        fetch('/api/books?sort=title'),
        fetch('/api/kosync/users'),
        fetch('/api/sync/endpoints'),
        fetch('/api/books/duplicates'),
      ]);
      const [allData, usrData, epData, dupData] = await Promise.all([
        allRes.json(),
        usrRes.json(),
        epRes.json(),
        dupRes.json(),
      ]);
      setAllBooksUnfiltered(allData.books || []);
      setUsers(usrData.users || []);
      setEndpoints(epData);
      setDuplicateGroupCount(Number(dupData?.totalGroups || 0));
    } finally {
      setLoadingSupport(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([fetchFilteredBooks(), fetchMetadataAndSupport()]);
    setRefreshTick((t) => t + 1);
  }, [fetchFilteredBooks, fetchMetadataAndSupport]);

  useEffect(() => {
    fetchFilteredBooks();
  }, [fetchFilteredBooks]);

  useEffect(() => {
    fetchMetadataAndSupport();
  }, [fetchMetadataAndSupport]);

  const handleRescanFolder = async () => {
    const res = await fetch('/api/settings/watch-folder/rescan', {method: 'POST'});
    const data = await res.json();
    showToast(
      `Folder scanned: ${data.result.added} added, ${data.result.updated} updated`
    );
    await refreshAll();
  };

  const handleBulkComplete = async (
    bookIds: string[],
    isCompleted: boolean,
    completedAt?: number | null
  ) => {
    const res = await fetch('/api/books/bulk-complete', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({bookIds, isCompleted, completedAt}),
    });
    if (!res.ok) return;
    const data = await res.json();
    showToast(
      isCompleted
        ? `Marked ${data.updated} ${data.updated === 1 ? 'book' : 'books'} as complete`
        : `Cleared completion on ${data.updated} ${data.updated === 1 ? 'book' : 'books'}`
    );
    await refreshAll();
  };

  const handleBulkDelete = async (bookIds: string[], deleteFiles: boolean) => {
    const res = await fetch('/api/books/bulk-delete', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({bookIds, deleteFiles}),
    });
    if (!res.ok) {
      showToast('Failed to delete selected volumes');
      return;
    }
    const data = await res.json();
    if (selectedBookId && bookIds.includes(selectedBookId)) {
      setSelectedBookId(null);
    }
    showToast(
      `Deleted ${data.deleted} ${data.deleted === 1 ? 'volume' : 'volumes'} from library`
    );
    await refreshAll();
  };

  const handleFetchMissingMetadata = async (bookIds?: string[]) => {
    setFetchingMetadata(true);
    try {
      const res = await fetch('/api/books/metadata/fetch-missing', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          bookIds: bookIds && bookIds.length > 0 ? bookIds : undefined,
          mode: 'missing',
          includeCovers: true,
        }),
      });
      if (!res.ok) {
        showToast('Metadata lookup failed');
        return;
      }
      const data = await res.json();
      const parts = [
        `Updated ${data.updated} of ${data.scanned} ${data.scanned === 1 ? 'volume' : 'volumes'}`,
      ];
      if (data.skipped > 0) parts.push(`${data.skipped} skipped`);
      if (data.remaining > 0) parts.push(`${data.remaining} remaining`);
      showToast(parts.join(' · '));
      await refreshAll();
    } finally {
      setFetchingMetadata(false);
    }
  };

  const missingMetadataCount = allBooksUnfiltered.filter((b) => b.missingMetadata).length;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <TopBar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onOpenUpload={() => setUploadOpen(true)}
        resolvedTheme={resolvedTheme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="flex-1">
        {activeTab === 'library' && (
          <LibraryView
            books={books}
            allBooks={allBooksUnfiltered}
            users={users}
            loading={loadingBooks}
            refreshTrigger={refreshTick}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedFormat={selectedFormat}
            onFormatChange={setSelectedFormat}
            selectedStatus={selectedStatus}
            onStatusChange={setSelectedStatus}
            sortBy={sortBy}
            onSortChange={setSortBy}
            onSelectBook={(id) => setSelectedBookId(id)}
            onOpenUpload={() => setUploadOpen(true)}
            onOpenGuild={() => handleTabChange('guild')}
            onToast={showToast}
            onBulkComplete={handleBulkComplete}
            onBulkDelete={handleBulkDelete}
            fetchingMetadata={fetchingMetadata}
            onFetchMissingMetadata={handleFetchMissingMetadata}
          />
        )}

        {activeTab === 'stats' && (
          <Suspense
            fallback={
              <div className="py-16 text-center text-sm text-[var(--muted)]">
                Loading reading stats…
              </div>
            }
          >
            <StatsView
              users={users}
              onSelectBook={(id) => setSelectedBookId(id)}
              refreshTrigger={refreshTick}
            />
          </Suspense>
        )}

        {activeTab === 'guild' && (
          <Suspense
            fallback={
              <div className="py-16 text-center text-sm text-[var(--muted)]">
                Loading Reader Guild…
              </div>
            }
          >
            <GuildView
              users={users}
              loadingUsers={loadingSupport}
              onToast={showToast}
              refreshTrigger={refreshTick}
            />
          </Suspense>
        )}

        {activeTab === 'settings' && (
          <Suspense
            fallback={
              <div className="py-16 text-center text-sm text-[var(--muted)]">
                Loading settings…
              </div>
            }
          >
            <SettingsView
              endpoints={endpoints}
              users={users}
              missingMetadataCount={missingMetadataCount}
              fetchingMetadata={fetchingMetadata}
              onFetchMissingMetadata={() => handleFetchMissingMetadata()}
              duplicateGroupCount={duplicateGroupCount}
              onOpenDuplicates={() => setDuplicatesOpen(true)}
              onRefreshAll={refreshAll}
              onToast={showToast}
            />
          </Suspense>
        )}
      </main>

      <footer className="mt-auto border-t border-[var(--border)] px-6 py-5">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 text-xs text-[var(--muted)]">
          <span>Jackdaw Local Archive · OPDS v2 & Kosync</span>
          <div className="flex items-center gap-4">
            <a
              href="/opds/v2"
              target="_blank"
              rel="noreferrer"
              className="font-mono hover:text-[var(--foreground)] hover:underline"
            >
              /opds/v2
            </a>
            <a
              href="/opds/v1"
              target="_blank"
              rel="noreferrer"
              className="font-mono hover:text-[var(--foreground)] hover:underline"
            >
              /opds/v1
            </a>
          </div>
        </div>
      </footer>

      <UploadBooksModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={async (uploaded) => {
          showToast(
            `Added ${uploaded.length} ${uploaded.length === 1 ? 'volume' : 'volumes'} to library`
          );
          await refreshAll();
        }}
        onRescanFolder={handleRescanFolder}
      />

      <BookDetailDrawer
        bookId={selectedBookId}
        users={users}
        onClose={() => setSelectedBookId(null)}
        onBookUpdated={refreshAll}
        onBookDeleted={async () => {
          showToast('Volume deleted from library');
          await refreshAll();
        }}
      />

      <DuplicatesModal
        open={duplicatesOpen}
        onClose={() => setDuplicatesOpen(false)}
        onSelectBook={(id) => {
          setDuplicatesOpen(false);
          setSelectedBookId(id);
        }}
        onResolved={async (msg) => {
          showToast(msg);
          await refreshAll();
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-md border border-[var(--border)] bg-[var(--toast-bg)] px-4 py-2.5 text-xs font-medium text-[var(--toast-fg)] shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
