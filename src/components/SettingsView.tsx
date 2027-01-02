import {
  Check,
  Copy,
  Database,
  FolderSync,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {KosyncUser, SyncEndpointsInfo} from '../../shared/types';
import {formatDateTime} from '../utils/format';

type SettingsTab = 'devices' | 'library' | 'advanced';

interface SettingsViewProps {
  endpoints: SyncEndpointsInfo | null;
  users: KosyncUser[];
  missingMetadataCount: number;
  fetchingMetadata: boolean;
  onFetchMissingMetadata: () => Promise<void>;
  duplicateGroupCount: number;
  onOpenDuplicates: () => void;
  onRefreshAll: () => Promise<void>;
  onToast: (message: string) => void;
}

export function SettingsView({
  endpoints,
  users,
  missingMetadataCount,
  fetchingMetadata,
  onFetchMissingMetadata,
  duplicateGroupCount,
  onOpenDuplicates,
  onRefreshAll,
  onToast,
}: SettingsViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<SettingsTab>('devices');
  const jsonlInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // OPDS live feed inspector
  const [opdsPreview, setOpdsPreview] = useState<string | null>(null);
  const [loadingOpds, setLoadingOpds] = useState(false);

  // Kosync user form + inline delete confirmation
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // CrossPoint reading_sessions.jsonl import
  const [jsonlFile, setJsonlFile] = useState<File | null>(null);
  const [jsonlUserId, setJsonlUserId] = useState(users[0]?.id || '');
  const [jsonlDeviceName, setJsonlDeviceName] = useState('Xteink (CrossPoint)');
  const [importingJsonl, setImportingJsonl] = useState(false);
  const [importResult, setImportResult] = useState<{
    booksScanned: number;
    booksMatched: number;
    sessionsImported: number;
    sessionsSkipped: number;
    totalImportedMinutes: number;
  } | null>(null);

  // Watch folder & Sample cleanup
  const [watchDirInput, setWatchDirInput] = useState(endpoints?.watchFolder.watchDir || '');
  const [rescanning, setRescanning] = useState(false);
  const [removeDemoUser, setRemoveDemoUser] = useState(false);
  const [confirmClearSamples, setConfirmClearSamples] = useState(false);
  const [clearingSamples, setClearingSamples] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [togglingInference, setTogglingInference] = useState(false);
  const [clearingEstimated, setClearingEstimated] = useState(false);
  const syncedWatchDirRef = useRef<string>(endpoints?.watchFolder.watchDir || '');

  useEffect(() => {
    if (!jsonlUserId && users.length > 0) {
      setJsonlUserId(users[0].id);
    }
  }, [users, jsonlUserId]);

  useEffect(() => {
    const nextDir = endpoints?.watchFolder.watchDir || '';
    if (nextDir && (!watchDirInput || watchDirInput === syncedWatchDirRef.current)) {
      setWatchDirInput(nextDir);
      syncedWatchDirRef.current = nextDir;
    }
  }, [endpoints?.watchFolder.watchDir, watchDirInput]);

  const copyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleInspectOpds = async () => {
    if (opdsPreview) {
      setOpdsPreview(null);
      return;
    }
    setLoadingOpds(true);
    try {
      const res = await fetch('/opds/v2');
      const json = await res.json();
      setOpdsPreview(JSON.stringify(json, null, 2));
    } finally {
      setLoadingOpds(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword.trim()) return;
    setCreatingUser(true);
    try {
      const res = await fetch('/api/kosync/users', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          username: newUsername.trim(),
          password: newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create Kosync account');
      setNewUsername('');
      setNewPassword('');
      onToast(`Created account “${data.user.username}”. Open Guild to create your first character.`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Account creation failed');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleDeleteUser = async (id: string, username: string) => {
    await fetch(`/api/kosync/users/${encodeURIComponent(id)}`, {method: 'DELETE'});
    setConfirmDeleteUserId(null);
    onToast(`Removed reader account “${username}”`);
    await onRefreshAll();
  };

  const handleImportJsonl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jsonlFile) return;
    setImportingJsonl(true);
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append('file', jsonlFile);
      if (jsonlUserId) fd.append('userId', jsonlUserId);
      fd.append('deviceName', jsonlDeviceName);
      const res = await fetch('/api/sync/crosspoint-jsonl', {method: 'POST', body: fd});
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to import reading_sessions.jsonl');
      setImportResult(data.summary);
      setJsonlFile(null);
      onToast(`Imported ${data.summary.sessionsImported} sessions from reading_sessions.jsonl`);
      await onRefreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'JSONL import failed');
    } finally {
      setImportingJsonl(false);
    }
  };

  const handleRescanFolder = async () => {
    setRescanning(true);
    try {
      const res = await fetch('/api/settings/watch-folder/rescan', {method: 'POST'});
      const data = await res.json();
      onToast(
        `Watched folder scanned: ${data.result.added} added, ${data.result.updated} updated, ${data.result.removed} removed`
      );
      await onRefreshAll();
    } finally {
      setRescanning(false);
    }
  };

  const handleUpdateWatchDir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!watchDirInput.trim()) return;
    const res = await fetch('/api/settings/watch-folder', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({watchDir: watchDirInput.trim()}),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || 'Unable to update watch folder');
      return;
    }
    onToast('Watched folder updated and scanned');
    await onRefreshAll();
  };

  const libraryAttentionCount = duplicateGroupCount + missingMetadataCount;
  const syncServerUrl = endpoints?.kosyncServerUrl || window.location.origin;
  const opdsV2Url = endpoints?.opdsV2Url || `${window.location.origin}/opds/v2`;
  const opdsV1Url = endpoints?.opdsV1Url || `${window.location.origin}/opds/v1`;

  return (
    <section aria-label="Settings" className="mx-auto max-w-[1360px] px-6 py-8 space-y-8">
      {/* Header + 3-Tab Sub-Navigation */}
      <div className="flex flex-col gap-5 border-b border-[var(--border)] pb-0 sm:flex-row sm:items-end sm:justify-between">
        <div className="pb-5">
          <p className="text-xs font-medium tracking-wider text-[var(--muted)]">
            Devices · Library Tools · Maintenance
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium tracking-tight text-[var(--foreground)]">
            Settings
          </h1>
        </div>

        <nav
          role="tablist"
          aria-label="Settings sections"
          className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
        >
          {[
            {id: 'devices' as const, label: 'Devices & Sync'},
            {
              id: 'library' as const,
              label: 'Library & Imports',
              count: libraryAttentionCount > 0 ? libraryAttentionCount : undefined,
            },
            {id: 'advanced' as const, label: 'Advanced'},
          ].map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveSubTab(tab.id)}
                className={`relative pb-4 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-text)] ${
                  isActive
                    ? 'text-[var(--foreground)] font-semibold'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="ml-1.5 font-mono text-xs tabular-nums text-[var(--accent-text)]">
                    · {tab.count}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-[var(--primary-text)]"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: DEVICES & SYNC */}
      {activeSubTab === 'devices' && (
        <div role="tabpanel" aria-label="Devices and Sync" className="space-y-6">
          {/* Primary Endpoints */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-5">
            <div>
              <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                Network Endpoints
              </h2>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Point KOReader or Xteink (CrossPoint) to these addresses over your local Wi-Fi network.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {[
                {
                  key: 'kosync',
                  label: 'Sync Server URL',
                  value: syncServerUrl,
                  note: 'Use in KOReader crosssync.koplugin or CrossPoint firmware for progress and session sync.',
                },
                {
                  key: 'opds2',
                  label: 'OPDS v2 Catalog',
                  value: opdsV2Url,
                  note: 'Primary Readium OPDS 2.0 feed with search, series metadata, and book covers.',
                },
              ].map((item) => (
                <div key={item.key} className="space-y-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--foreground)]">{item.label}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)]">{item.note}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2">
                    <code className="truncate font-mono text-xs text-[var(--accent-text)]">
                      {item.value}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyValue(item.key, item.value)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] shrink-0 cursor-pointer"
                    >
                      {copiedKey === item.key ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--primary-text)]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-4 text-xs text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="shrink-0">OPDS 1.2 XML (older KOReader builds):</span>
                <code className="truncate font-mono text-[11px] text-[var(--foreground)]">
                  {opdsV1Url}
                </code>
                <button
                  type="button"
                  onClick={() => copyValue('opds1', opdsV1Url)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline shrink-0 cursor-pointer"
                >
                  {copiedKey === 'opds1' ? 'Copied' : 'Copy'}
                </button>
              </div>
              {endpoints && endpoints.lanUrls.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <span>LAN:</span>
                  <span className="font-mono text-[11px] text-[var(--foreground)]">
                    {endpoints.lanUrls.join(' · ')}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Reader Accounts */}
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-5">
              <div>
                <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                  Reader Accounts
                </h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Accounts used by KOReader and CrossPoint devices to sync reading progress.
                  {endpoints?.sampleData.hasDemoUser && (
                    <>
                      {' '}
                      Demo login: <code className="font-mono">reader</code> /{' '}
                      <code className="font-mono">koreader</code>.
                    </>
                  )}
                </p>
              </div>

              <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {users.length === 0 ? (
                  <p className="py-4 text-xs text-[var(--muted)]">No reader accounts yet.</p>
                ) : (
                  users.map((u) => (
                    <div key={u.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-[var(--foreground)] truncate">
                          {u.username}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)] tabular-nums">
                          {u.synced_books} synced volumes · {u.session_count} sessions
                        </p>
                      </div>
                      {confirmDeleteUserId === u.id ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUserId(null)}
                            className="text-[11px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id, u.username)}
                            className="rounded bg-[var(--danger-fill)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--danger-fill-hover)] cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUserId(u.id)}
                          aria-label={`Remove account ${u.username}`}
                          className="rounded p-1.5 text-[var(--muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] shrink-0 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleCreateUser} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="Username"
                    aria-label="Account username"
                    className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Password"
                    aria-label="Account password"
                    className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{creatingUser ? 'Creating Account...' : 'Create Reader Account'}</span>
                </button>
              </form>
            </div>

            {/* Session Tracking Mode */}
            {endpoints && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div>
                    <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                      Session Tracking Mode
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                      KOReader&apos;s <code className="font-mono">crosssync.koplugin</code> sends
                      progress updates while reading or sleeping and uploads measured stats when
                      closing a book or syncing. Live tracking records sessions during progress
                      syncs and reconciles them automatically with measured stats when they arrive.
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 pt-1 text-xs text-[var(--foreground)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={endpoints.progressInference.enabled}
                      disabled={togglingInference}
                      onChange={async (e) => {
                        const next = e.target.checked;
                        setTogglingInference(true);
                        try {
                          await fetch('/api/settings/progress-inference', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({enabled: next}),
                          });
                          onToast(
                            next
                              ? 'Enabled live session tracking on progress syncs'
                              : 'Using measured stats on book close / stats sync only'
                          );
                          await onRefreshAll();
                        } finally {
                          setTogglingInference(false);
                        }
                      }}
                      className="mt-0.5 rounded border-[var(--border)] accent-[var(--primary)]"
                    />
                    <span>
                      Log live sessions from progress syncs while reading (auto-reconciled with
                      measured stats)
                    </span>
                  </label>
                </div>

                {endpoints.progressInference.estimatedSessionsCount > 0 && (
                  <div className="border-t border-[var(--border)] pt-4 flex items-center justify-between gap-3">
                    <p className="text-xs text-[var(--muted)] tabular-nums">
                      {endpoints.progressInference.estimatedSessionsCount} estimated session(s) in
                      history
                    </p>
                    <button
                      type="button"
                      disabled={clearingEstimated}
                      onClick={async () => {
                        setClearingEstimated(true);
                        try {
                          const res = await fetch('/api/settings/clear-estimated-sessions', {
                            method: 'POST',
                          });
                          const data = await res.json();
                          onToast(`Cleared ${data.removed} estimated session(s)`);
                          await onRefreshAll();
                        } finally {
                          setClearingEstimated(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{clearingEstimated ? 'Clearing...' : 'Clear Estimated'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIBRARY & IMPORTS */}
      {activeSubTab === 'library' && (
        <div role="tabpanel" aria-label="Library and Imports" className="space-y-6">
          {/* Library Maintenance Tools */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                Library Tools
              </h2>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Review duplicate files and fill missing metadata and covers across your catalog.
              </p>
            </div>

            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-[var(--foreground)]">Duplicate Volumes</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
                    {duplicateGroupCount > 0
                      ? `${duplicateGroupCount} duplicate ${
                          duplicateGroupCount === 1 ? 'group' : 'groups'
                        } detected and ready to merge.`
                      : 'No duplicate files or titles detected.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenDuplicates}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Manage Duplicates</span>
                </button>
              </div>

              <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-[var(--foreground)]">Missing Metadata</p>
                  <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
                    {missingMetadataCount > 0
                      ? `${missingMetadataCount} ${
                          missingMetadataCount === 1 ? 'volume is' : 'volumes are'
                        } missing descriptions, covers, or details.`
                      : 'All volumes have complete core metadata.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={fetchingMetadata || missingMetadataCount === 0}
                  onClick={() => void onFetchMissingMetadata()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 disabled:opacity-45 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${fetchingMetadata ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {fetchingMetadata ? 'Fetching Metadata...' : 'Fetch Missing Metadata'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Watched Import Folder */}
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                    Watched Import Folder
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Drop EPUB, PDF, or CBZ files here to import, organize by author, and remove
                    originals automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRescanFolder}
                  disabled={rescanning}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderSync className="h-3.5 w-3.5" />
                  <span>{rescanning ? 'Scanning...' : 'Rescan Now'}</span>
                </button>
              </div>

              {endpoints && (
                <div className="space-y-1.5 border-y border-[var(--border)] py-3.5 text-xs">
                  <p>
                    Status:{' '}
                    <strong className="font-medium text-[var(--primary-text)] capitalize">
                      {endpoints.watchFolder.status}
                    </strong>{' '}
                    ·{' '}
                    <span className="font-mono tabular-nums">
                      {endpoints.watchFolder.watchedCount}
                    </span>{' '}
                    imported
                  </p>
                  <p className="text-[var(--muted)]">
                    Last scan: {formatDateTime(endpoints.watchFolder.lastScanAt)}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--foreground)] break-all">
                    {endpoints.watchFolder.watchDir}
                  </p>
                </div>
              )}

              <form onSubmit={handleUpdateWatchDir} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={watchDirInput}
                  onChange={(e) => setWatchDirInput(e.target.value)}
                  placeholder="data/watch"
                  className="flex-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-md border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Update Folder
                </button>
              </form>
            </div>

            {/* CrossPoint reading_sessions.jsonl Importer */}
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-5">
              <div>
                <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                  Import CrossPoint Sessions (.jsonl)
                </h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Upload <code className="font-mono">.crosspoint/reading_sessions.jsonl</code> to
                  merge historical sessions without duplicates.
                </p>
              </div>

              <form onSubmit={handleImportJsonl} className="space-y-4">
                <div
                  onClick={() => jsonlInputRef.current?.click()}
                  className="flex flex-col items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--background)] px-4 py-5 text-center hover:border-[var(--foreground)] cursor-pointer"
                >
                  <Database className="mb-2 h-5 w-5 text-[var(--primary-text)]" />
                  <p className="text-xs font-medium text-[var(--foreground)]">
                    {jsonlFile ? jsonlFile.name : 'Choose reading_sessions.jsonl'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                    Matched by document hash or title
                  </p>
                  <input
                    ref={jsonlInputRef}
                    type="file"
                    accept=".jsonl"
                    onChange={(e) => setJsonlFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                      Assign to Account
                    </label>
                    <select
                      value={jsonlUserId}
                      onChange={(e) => setJsonlUserId(e.target.value)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs"
                    >
                      <option value="">Shared / Unassigned</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.username}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                      Device Label
                    </label>
                    <input
                      type="text"
                      value={jsonlDeviceName}
                      onChange={(e) => setJsonlDeviceName(e.target.value)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!jsonlFile || importingJsonl}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-45 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{importingJsonl ? 'Importing Sessions...' : 'Import & Merge JSONL'}</span>
                </button>
              </form>

              {importResult && (
                <div className="border-t border-[var(--border)] pt-3 text-xs space-y-1 font-mono tabular-nums">
                  <p className="font-semibold text-[var(--primary-text)]">Import Complete</p>
                  <p className="text-[var(--muted)]">
                    Scanned {importResult.booksScanned} · Matched {importResult.booksMatched} ·
                    Imported {importResult.sessionsImported} ({importResult.totalImportedMinutes}{' '}
                    min) · Skipped {importResult.sessionsSkipped}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ADVANCED */}
      {activeSubTab === 'advanced' && (
        <div role="tabpanel" aria-label="Advanced settings" className="space-y-6">
          {/* Sample Library Data */}
          {endpoints && (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                  Sample Library Data
                </h2>
                {endpoints.sampleData.hasSampleData ? (
                  <>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      Remove the {endpoints.sampleData.sampleBooksCount} starter sample volumes and{' '}
                      {endpoints.sampleData.sampleSessionsCount} demo reading sessions. Your own
                      books and reading stats are never touched.
                    </p>
                    {endpoints.sampleData.hasDemoUser && (
                      <label className="mt-2.5 inline-flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={removeDemoUser}
                          onChange={(e) => setRemoveDemoUser(e.target.checked)}
                          className="rounded border-[var(--border)] accent-[var(--primary)]"
                        />
                        <span>
                          Also remove default <code className="font-mono">reader</code> account
                        </span>
                      </label>
                    )}
                  </>
                ) : (
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Restore the 4 sample EPUB volumes, demo <code className="font-mono">reader</code>{' '}
                    account, and sample reading sessions without affecting your existing books.
                  </p>
                )}
              </div>

              {endpoints.sampleData.hasSampleData ? (
                confirmClearSamples ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmClearSamples(false)}
                      className="rounded-md px-3 py-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={clearingSamples}
                      onClick={async () => {
                        setClearingSamples(true);
                        try {
                          const res = await fetch('/api/settings/clear-sample-data', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({removeDemoUser}),
                          });
                          const data = await res.json();
                          setConfirmClearSamples(false);
                          onToast(
                            `Removed ${data.result.booksRemoved} sample books and ${data.result.sessionsRemoved} demo sessions`
                          );
                          await onRefreshAll();
                        } finally {
                          setClearingSamples(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--danger-fill)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--danger-fill-hover)] shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <span>{clearingSamples ? 'Removing...' : 'Confirm Clear'}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearSamples(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2 text-xs font-semibold text-[var(--danger-text)] hover:opacity-90 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear Sample Data</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={loadingSamples}
                  onClick={async () => {
                    setLoadingSamples(true);
                    try {
                      const res = await fetch('/api/settings/seed-sample-data', {
                        method: 'POST',
                      });
                      const data = await res.json();
                      onToast(
                        `Added ${data.result.booksAdded} sample books and ${data.result.sessionsAdded} demo sessions`
                      );
                      await onRefreshAll();
                    } finally {
                      setLoadingSamples(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{loadingSamples ? 'Loading...' : 'Load Sample Data'}</span>
                </button>
              )}
            </div>
          )}

          {/* OPDS v2 Feed Inspector */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
                  OPDS v2 Feed Inspector
                </h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Preview the raw JSON catalog feed served to e-reader apps at{' '}
                  <code className="font-mono">/opds/v2</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={handleInspectOpds}
                className="rounded-md border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {loadingOpds
                  ? 'Loading Feed...'
                  : opdsPreview
                  ? 'Hide JSON Preview'
                  : 'Inspect Live Feed'}
              </button>
            </div>

            {opdsPreview && (
              <pre className="max-h-96 overflow-auto rounded-md border border-[var(--border)] bg-[var(--code-bg)] p-4 font-mono text-xs text-[var(--code-fg)]">
                {opdsPreview}
              </pre>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
