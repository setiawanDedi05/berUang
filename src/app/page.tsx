'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth';
import { Wordmark } from '@/shared';

export default function HomePage() {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace('/onboarding/');
    } else if (status === 'recovery') {
      router.replace('/reset/?mode=recovery');
    } else if (status === 'expired') {
      router.replace('/login/?reason=expired');
    } else if (status === 'unauthenticated') {
      router.replace('/login/');
    }
  }, [router, status]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[var(--bg)] p-6 text-[var(--ink)]">
      <Wordmark size="lg" />
      <p role="status" aria-live="polite" className="text-[14px] text-[var(--sub)]">
        Memeriksa sesi...
      </p>
    </main>
  );
}
