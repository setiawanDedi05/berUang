'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, PieChart, PlusCircle, BarChart3, User, MessageCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Wordmark } from './wordmark';

interface NavItem {
  label: string;
  href?: string;
  icon: typeof Home;
  matchPrefixes?: string[];
  upcoming?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: 'Beranda',
    href: '/',
    icon: Home,
    matchPrefixes: ['/','/onboarding'],
  },
  {
    label: 'Budget',
    href: '/budget/',
    icon: PieChart,
    matchPrefixes: ['/budget'],
  },
  {
    label: 'Catat',
    href: '/transactions/',
    icon: PlusCircle,
    matchPrefixes: ['/transactions'],
  },
  {
    label: 'Laporan',
    href: '/reports/',
    icon: BarChart3,
    matchPrefixes: ['/reports'],
  },
  {
    label: 'Akun',
    href: '/settings/',
    icon: User,
    matchPrefixes: ['/settings', '/accounts'],
  },
];

function isPathActive(pathname: string, prefixes?: string[]): boolean {
  if (!prefixes) {
    return false;
  }
  return prefixes.some((prefix) => prefix === '/' ? pathname === '/' : pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function AppShell({
  title,
  userLabel,
  children,
}: {
  title: string;
  userLabel?: string | null;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? '';

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--ink)] lg:flex">
      {/* Desktop sidebar (>= 960px / lg) */}
      <aside
        aria-label="Navigasi utama"
        className="hidden shrink-0 border-r border-[var(--line)] bg-[var(--paper)] lg:flex lg:w-[200px] lg:flex-col lg:justify-between xl:w-[232px]"
      >
        <div className="flex flex-col gap-6 p-4">
          <div className="flex h-[44px] items-center px-2">
            <Link href="/" className="inline-flex min-h-[44px] items-center">
              <Wordmark />
            </Link>
          </div>
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isPathActive(pathname, item.matchPrefixes);

              if (item.upcoming || !item.href) {
                return (
                  <span
                    key={item.label}
                    aria-disabled="true"
                    className="flex min-h-[44px] items-center justify-between rounded-lg px-3 py-2 text-[14px] text-[var(--sub)] opacity-60"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-[12px]">Segera</span>
                  </span>
                );
              }

              return (
                <Link
                  key={item.label}
                  href={item.href}
                  data-tour={item.label === 'Budget' || item.label === 'Catat' ? item.label.toLowerCase() : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-[14px] ${
                    active
                      ? 'bg-[var(--soft)] font-semibold text-[var(--ink)]'
                      : 'text-[var(--ink)] hover:bg-[var(--soft)]'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
        {userLabel ? (
          <div className="border-t border-[var(--line)] p-4">
            <p className="truncate text-[12px] text-[var(--sub)]">Masuk sebagai</p>
            <p className="truncate text-[14px] font-medium text-[var(--ink)]">{userLabel}</p>
          </div>
        ) : null}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[var(--line)] bg-[var(--paper)] px-4 md:px-6 lg:h-[76px] xl:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" className="inline-flex min-h-[44px] items-center lg:hidden">
              <Wordmark size="sm" />
            </Link>
            <h1 className="truncate text-base font-semibold lg:text-xl">{title}</h1>
          </div>
          {userLabel ? (
            <Link
              href="/settings/"
              className="ml-2 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-accent"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only max-w-[140px] truncate sm:not-sr-only sm:truncate">
                {userLabel}
              </span>
            </Link>
          ) : null}
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-24 pt-6 md:px-6 lg:pb-10 xl:px-10">
          {children}
        </main>
      </div>

      {!pathname.startsWith('/transactions/voice') ? (
        <Link
          href="/transactions/voice/"
          aria-label="Buka chat catat transaksi dengan suara"
          title="Chat catat transaksi dengan suara"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 lg:bottom-6 lg:right-6"
        >
          <MessageCircle className="size-6" aria-hidden="true" />
        </Link>
      ) : null}

      {/* Mobile bottom bar (< 960px / lg) */}
      <nav
        aria-label="Navigasi bawah"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--line)] bg-[var(--paper)] pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isPathActive(pathname, item.matchPrefixes);

          if (item.upcoming || !item.href) {
            return (
              <span
                key={item.label}
                aria-disabled="true"
                className="flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 text-[12px] text-[var(--sub)] opacity-55"
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
            );
          }

          return (
            <Link
              key={item.label}
              href={item.href}
              data-tour={item.label === 'Budget' || item.label === 'Catat' ? item.label.toLowerCase() : undefined}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 text-[12px] ${
                active ? 'font-semibold text-[var(--ink)]' : 'text-[var(--sub)]'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
