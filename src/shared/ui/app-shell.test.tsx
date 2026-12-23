import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { AppShell } from './app-shell';

const pathname = vi.hoisted(() => ({ value: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.value,
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

describe('AppShell receipt chat action', () => {
  it('shows an accessible floating chat action to open voice transaction entry', () => {
    pathname.value = '/';
    render(<AppShell title="Beranda">Isi halaman</AppShell>);

    expect(screen.getByRole('link', { name: 'Buka chat catat transaksi dengan suara' })).toHaveAttribute('href', '/transactions/voice/');
  });

  it('hides the floating action while the voice chat is open', () => {
    pathname.value = '/transactions/voice/';
    render(<AppShell title="Catat dari struk">Isi chat</AppShell>);

    expect(screen.queryByRole('link', { name: 'Buka chat catat transaksi dengan suara' })).not.toBeInTheDocument();
  });
});
