import {FolderSync, Upload, X} from 'lucide-react';
import {useRef, useState} from 'react';
import type {Book} from '../../shared/types';

interface UploadBooksModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (books: Book[]) => void;
  onRescanFolder: () => Promise<void>;
}

export function UploadBooksModal({
  open,
  onClose,
  onUploaded,
  onRescanFolder,
}: UploadBooksModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isRescanning, setIsRescanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleFilesAdded = (list: FileList | null) => {
    if (!list) return;
    const files = Array.from(list);
    setSelectedFiles((prev) => [...prev, ...files]);
    setErrorMsg(null);
  };

  const handleSubmit = async () => {
    if (selectedFiles.length === 0) return;
    setIsUploading(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      for (const file of selectedFiles) {
        formData.append('files', file);
      }
      const res = await fetch('/api/books/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || (data.errors && data.errors[0]) || 'Upload failed');
      }
      setSelectedFiles([]);
      onUploaded(data.books || []);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload ebooks');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRescan = async () => {
    setIsRescanning(true);
    setErrorMsg(null);
    try {
      await onRescanFolder();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Folder rescan failed');
    } finally {
      setIsRescanning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-xl rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <h2 id="upload-modal-title" className="font-display text-xl font-medium text-[var(--foreground)]">
            Add Volumes to Library
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="rounded-md p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesAdded(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex flex-col items-center justify-center rounded-md border border-dashed px-6 py-9 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                : 'border-[var(--border-strong)] bg-[var(--background)] hover:border-[var(--foreground)]'
            }`}
          >
            <Upload className="mb-3 h-6 w-6 text-[var(--primary-text)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--foreground)]">
              Drop EPUB, PDF, CBZ, MOBI, or AZW3 files here
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Metadata, cover artwork, and KOReader partial MD5 hashes are extracted automatically.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".epub,.pdf,.cbz,.mobi,.azw3,.fb2,.txt"
              onChange={(e) => handleFilesAdded(e.target.files)}
              className="hidden"
            />
          </div>

          {selectedFiles.length > 0 && (
            <div className="max-h-36 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--background)] divide-y divide-[var(--border)]">
              {selectedFiles.map((f, idx) => (
                <div key={`${f.name}-${idx}`} className="flex items-center justify-between px-3 py-2 text-xs">
                  <span className="truncate font-medium text-[var(--foreground)]">{f.name}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-[var(--muted)]">
                      {(f.size / (1024 * 1024)).toFixed(2)} MB
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[var(--muted)] hover:text-[var(--danger-text)] cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={handleRescan}
              disabled={isRescanning}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface)] disabled:opacity-50 cursor-pointer"
            >
              <FolderSync className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isRescanning ? 'Scanning Folder...' : 'Rescan Watched Folder'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-4 py-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={selectedFiles.length === 0 || isUploading}
                className="rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)] disabled:opacity-45 cursor-pointer"
              >
                {isUploading
                  ? 'Ingesting...'
                  : `Upload ${selectedFiles.length > 0 ? `(${selectedFiles.length})` : ''}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
