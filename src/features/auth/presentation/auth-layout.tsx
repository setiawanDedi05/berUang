'use client';

import { Moon, Sun, Monitor } from 'lucide-react';
import type { ReactNode } from 'react';
import { Wordmark, useTheme, type ThemePreference } from '@/shared';

const NEXT_THEME: Record<ThemePreference, ThemePreference> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
};

const THEME_LABEL: Record<ThemePreference, string> = {
  system: 'Tema: Sistem',
  light: 'Tema: Terang',
  dark: 'Tema: Gelap',
};

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { preference, setPreference } = useTheme();
  const ThemeIcon =
    preference === 'light' ? Sun : preference === 'dark' ? Moon : Monitor;

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] text-[var(--ink)]">
      <header className="flex h-16 items-center justify-between px-4 sm:px-6">
        <Wordmark size="md" />
        <button
          type="button"
          onClick={() => setPreference(NEXT_THEME[preference])}
          aria-label={THEME_LABEL[preference]}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-3 text-[12px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
        >
          <ThemeIcon className="h-4 w-4" aria-hidden="true" />
          <span>{preference === 'system' ? 'Sistem' : preference === 'light' ? 'Terang' : 'Gelap'}</span>
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-10 pt-2">
        <section
          aria-labelledby="auth-heading"
          className="w-full max-w-[416px] rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-6"
        >
          <div className="mb-5 flex flex-col gap-1">
            <h1 id="auth-heading" className="text-[24px] font-semibold leading-tight text-[var(--ink)]">
              {title}
            </h1>
            {subtitle ? (
              <p className="text-[14px] text-[var(--sub)]">{subtitle}</p>
            ) : (
              <p className="text-[12px] text-[var(--sub)]">Atur uang, lebih tenang.</p>
            )}
          </div>
          {children}
        </section>
      </main>
    </div>
  );
}
