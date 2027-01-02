import {useState} from 'react';
import {Moon, Plus, Sun} from 'lucide-react';
import type {ActiveTab} from '../../shared/types';

const JACKDAW_LOGO_SRC = '/src/assets/images/jackdaw_stealing_bookmark_clean_1798393702697.jpg';

interface TopBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenUpload: () => void;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const TAB_PATHS: Record<ActiveTab, string> = {
  library: '/',
  stats: '/stats',
  guild: '/guild',
  settings: '/settings',
};

const NAV_ITEMS: Array<{id: ActiveTab; label: string; href: string}> = [
  {id: 'library', label: 'Library', href: TAB_PATHS.library},
  {id: 'guild', label: 'Guild', href: TAB_PATHS.guild},
  {id: 'stats', label: 'Stats', href: TAB_PATHS.stats},
  {id: 'settings', label: 'Settings', href: TAB_PATHS.settings},
];

export function TopBar({
  activeTab,
  onTabChange,
  onOpenUpload,
  resolvedTheme,
  onToggleTheme,
}: TopBarProps) {
  const [logoError, setLogoError] = useState(false);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, tab: ActiveTab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onTabChange(tab);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--background)]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-6 py-0">
        {/* Zone 1: Brand Mark & Wordmark */}
        <a
          href={TAB_PATHS.library}
          onClick={(e) => handleNavClick(e, 'library')}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-text)]"
        >
          {!logoError && (
            <span className="inline-flex h-16 w-16 items-center justify-center overflow-hidden border border-[var(--border)] border-b-0 bg-[#F7F4EE] shrink-0">
              <img
                src={JACKDAW_LOGO_SRC}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-full w-full object-cover scale-[1.35]"
              />
            </span>
          )}
          <span className="font-display text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            Jackdaw
          </span>
        </a>

        {/* Zone 2: 4 single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex self-stretch items-stretch gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => handleNavClick(e, item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative inline-flex items-center whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-text)] ${
                  isActive
                    ? 'text-[var(--foreground)] font-semibold'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[1px] h-[2px] bg-[var(--primary-text)]"
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Theme switch + Primary action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)] transition-colors duration-150 hover:bg-[var(--surface)] hover:text-[var(--foreground)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition-colors duration-150 hover:bg-[var(--primary-hover)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Books</span>
          </button>
        </div>
      </div>

      {/* Compact Mobile Nav Strip */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-between border-t border-[var(--border)] px-4 py-2 text-xs font-medium overflow-x-auto gap-4"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <a
              key={item.id}
              href={item.href}
              onClick={(e) => handleNavClick(e, item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-1 whitespace-nowrap shrink-0 ${
                isActive ? 'text-[var(--primary-text)] font-semibold underline underline-offset-4' : 'text-[var(--muted)]'
              }`}
            >
              {item.label}
            </a>
          );
        })}
      </nav>
    </header>
  );
}
