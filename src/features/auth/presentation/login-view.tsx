'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { getSiteOrigin } from '@/core';
import { buttonVariants, Alert, Button } from '@/shared';
import { AuthDomainError } from '../domain/entities';
import { sanitizeNextPath } from '../domain/rules';
import { useAuth } from './auth-context';
import { AuthLayout } from './auth-layout';

export function LoginView() {
  const searchParams = useSearchParams();
  const { signInWithGoogle, status } = useAuth();

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const reason = searchParams.get('reason');
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const showExpiredNotice = reason === 'expired' || status === 'expired';

  const handleGoogleLogin = async () => {
    setSubmitError(null);
    setGoogleLoading(true);
    try {
      const origin = getSiteOrigin();
      const callbackUrl = `${origin}/auth/callback/?next=${encodeURIComponent(nextPath)}`;
      await signInWithGoogle({ redirectTo: callbackUrl });
    } catch (error) {
      setGoogleLoading(false);
      if (error instanceof AuthDomainError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Gagal memulai masuk dengan Google.');
      }
    }
  };

  const busy = googleLoading;

  return (
    <AuthLayout title="Selamat datang">
      <div className="flex flex-col gap-4">
        {showExpiredNotice ? (
          <Alert tone="error" title="Sesi berakhir">
            Sesi Anda telah kedaluwarsa. Masuk kembali untuk melanjutkan.
          </Alert>
        ) : null}

        {submitError ? (
          <Alert tone="error" title="Periksa data masuk">
            {submitError}
          </Alert>
        ) : null}

        <Button
          type="button"
          variant="secondary"
          fullWidth
          disabled={busy}
          onClick={handleGoogleLogin}
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>{googleLoading ? 'Menghubungkan...' : 'Lanjutkan dengan Google'}</span>
        </Button>

        <Link
          href="/register/"
          className={buttonVariants({ variant: 'secondary', size: 'default', className: 'w-full' })}
        >
          Buat akun
        </Link>
      </div>
    </AuthLayout>
  );
}
