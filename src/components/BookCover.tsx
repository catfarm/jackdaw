import {useEffect, useState} from 'react';

interface BookCoverProps {
  title: string;
  authors: string;
  format: string;
  coverUrl: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const ARCHIVAL_PLATES = [
  'bg-[#EAE4D7] text-[#1C1917] border-[#D2C9B8] dark:bg-[#2A2520] dark:text-[#EAE4D7] dark:border-[#3E3730]',
  'bg-[#E3E7E1] text-[#143321] border-[#C5CEC2] dark:bg-[#1E2922] dark:text-[#CBE0D2] dark:border-[#314237]',
  'bg-[#E4E7EE] text-[#172554] border-[#C6CDDD] dark:bg-[#1E2534] dark:text-[#D5DFF2] dark:border-[#313B52]',
  'bg-[#ECE4DA] text-[#451A03] border-[#D8CBB8] dark:bg-[#2C231D] dark:text-[#EBD8C8] dark:border-[#42352C]',
];

function pickPlateStyle(title: string): string {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return ARCHIVAL_PLATES[Math.abs(hash) % ARCHIVAL_PLATES.length];
}

export function BookCover({title, authors, format, coverUrl, size = 'md'}: BookCoverProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [coverUrl]);

  const sizeClasses =
    size === 'sm'
      ? 'w-11 h-15 rounded-[3px]'
      : size === 'lg'
      ? 'w-44 sm:w-48 rounded-[4px]'
      : 'w-full rounded-[4px]';

  if (coverUrl && !imgError) {
    return (
      <div
        className={`relative overflow-hidden border border-[var(--border)] bg-[var(--surface)] ${sizeClasses}`}
      >
        <img
          src={coverUrl}
          alt={`Cover of ${title}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-2"
        />
      </div>
    );
  }

  const plateClass = pickPlateStyle(title);

  if (size === 'sm') {
    return (
      <div
        className={`flex items-center justify-center border font-mono text-[9px] font-medium uppercase ${plateClass} ${sizeClasses}`}
      >
        {format}
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between border p-4 ${plateClass} ${sizeClasses}`}
    >
      
      <div className="border-b border-current/15 pb-2">
        <p className="font-mono text-[10px] uppercase tracking-widest opacity-70">{format}</p>
      </div>
      <div className="my-auto py-2">
        <p
          className={`font-display font-medium leading-snug text-balance line-clamp-4 ${
            size === 'lg' ? 'text-lg' : 'text-base'
          }`}
        >
          {title}
        </p>
      </div>
      <div className="border-t border-current/15 pt-2">
        <p className="truncate text-xs opacity-75">{authors}</p>
      </div>
    </div>
  );
}
