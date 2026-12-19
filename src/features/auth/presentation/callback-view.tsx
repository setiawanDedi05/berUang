'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/shared';
import { logAuthDebug } from '@/shared/auth-debug';
import { AuthDomainError } from '../domain/entities';
import { parseAuthCallbackUrl, sanitizeNextPath } from '../domain/rules';
import { useAuth } from './auth-context';
import { AuthLayout } from './auth-layout';

export function CallbackView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { handleCallback } = useAuth();
  const processedRef = useRef(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (processedRef.current) {
      return;
    }
    processedRef.current = true;

    const params = parseAuthCallbackUrl(window.location.search, window.location.hash);
    const nextPath = sanitizeNextPath(searchParams.get('next'));
    logAuthDebug('callback started', {
      code: params.code ? 'present' : 'missing',
      tokenHash: params.tokenHash ? 'present' : 'missing',
      type: params.type ?? 'missing',
      callbackError: params.error ?? 'none',
    });

    void handleCallback(params)
      .then((restored) => {
        if (restored.status === 'recovery') {
          router.replace('/reset/?mode=recovery');
          return;
        }
        if (restored.status === 'authenticated') {
          router.replace(nextPath);
          return;
        }
        setErrorMessage('Tautan tidak menghasilkan sesi yang sah.');
      })
      .catch((error) => {
        logAuthDebug('callback failed', error);
        if (error instanceof AuthDomainError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage('Tautan autentikasi tidak valid atau sudah kedaluwarsa.');
        }
      });
  }, [handleCallback, router, searchParams]);

  return (
    <AuthLayout title={errorMessage ? 'Tautan tidak dapat diproses' : 'Memverifikasi sesi'}>
      {errorMessage ? (
        <div className="flex flex-col gap-4">
          <Alert tone="error" title="Autentikasi gagal">
            {errorMessage}
          </Alert>
          <Link
            href="/login/"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-[var(--ink)] px-4 text-[14px] font-medium text-[var(--paper)] hover:opacity-90"
          >
            Kembali ke masuk
          </Link>
          <Link
            href="/reset/"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
          >
            Lupa kata sandi?
          </Link>
        </div>
      ) : (
        <div role="status" aria-live="polite" className="flex flex-col gap-3 py-2">
          <div className="h-4 w-3/4 animate-pulse rounded-[8px] bg-[var(--soft)]" />
          <div className="h-4 w-1/2 animate-pulse rounded-[8px] bg-[var(--soft)]" />
          <p className="text-[14px] text-[var(--sub)]">
            Memeriksa keabsahan tautan masuk Anda...
          </p>
        </div>
      )}
    </AuthLayout>
  );
}
