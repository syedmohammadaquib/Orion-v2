'use client';

import { Sun } from 'lucide-react';
import { useTheme } from '@/components/theme-provider';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const nextTheme = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="group inline-flex h-10 items-center gap-2 rounded-full border border-orion-hairline bg-orion-elevated/80 py-1 pl-1 pr-3 text-xs font-medium text-muted-foreground shadow-sm transition-all duration-200 hover:border-orion-ink/35 hover:text-foreground hover:shadow-md"
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
      aria-pressed={theme === 'dark'}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orion-ink/10 text-orion-ink transition-colors group-hover:bg-orion-ink/15">
        {theme === 'dark' ? (
          <Sun className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
        ) : (
          <i className="fa-solid fa-moon orion-theme-moon" aria-hidden="true" />
        )}
      </span>
      <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
    </button>
  );
}
