'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { sanitizeNextPath } from '../domain/rules';
import { useAuth } from './auth-context';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') {
      const destination = `${window.location.pathname}${window.location.search}`;
      router.replace(`/login/?next=${encodeURIComponent(destination)}`);
    } else if (status === 'expired') {
      const destination = `${window.location.pathname}${window.location.search}`;
      router.replace(`/login/?reason=expired&next=${encodeURIComponent(destination)}`);
    } else if (status === 'recovery') {
      router.replace('/reset/?mode=recovery');
    }
  }, [router, status]);

  if (status === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Memuat sesi pengguna"
        className="flex min-h-dvh flex-col gap-4 bg-[var(--bg)] p-6"
      >
        <div className="h-10 w-36 animate-pulse rounded-[12px] bg-[var(--soft)]" />
        <div className="h-32 w-full max-w-[800px] animate-pulse rounded-[16px] bg-[var(--soft)]" />
        <div className="h-24 w-full max-w-[800px] animate-pulse rounded-[16px] bg-[var(--soft)]" />
        <span className="sr-only">Memeriksa sesi...</span>
      </div>
    );
  }

  if (status !== 'authenticated') {
    return null;
  }

  return <>{children}</>;
}

export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'authenticated') {
      const nextPath = sanitizeNextPath(new URLSearchParams(window.location.search).get('next'));
      router.replace(nextPath);
    }
  }, [router, status]);

  if (status === 'authenticated') {
    return null;
  }

  return <>{children}</>;
}
