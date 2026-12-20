'use client';

import Link from 'next/link';
import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { getSiteOrigin } from '@/core';
import { buttonVariants, Alert, Button } from '@/shared';
import { AuthDomainError } from '../domain/entities';
import { useAuth } from './auth-context';
import { AuthLayout } from './auth-layout';

export const PENDING_VERIFY_EMAIL_KEY = 'beruang:auth:pending-verify-email';

export function RegisterView() {
  const { signInWithGoogle } = useAuth();

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleGoogleRegister = async () => {
    setSubmitError(null);
    setGoogleLoading(true);
    try {
      const origin = getSiteOrigin();
      await signInWithGoogle({ redirectTo: `${origin}/auth/callback/` });
    } catch (error) {
      setGoogleLoading(false);
      if (error instanceof AuthDomainError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Gagal memulai daftar dengan Google.');
      }
    }
  };

  const busy = googleLoading;

  return (
    <AuthLayout title="Buat akun">
      <div className="flex flex-col gap-4">
        {submitError ? (
          <Alert tone="error" title="Pendaftaran gagal">
            {submitError}
          </Alert>
        ) : null}

        <Button
          type="button"
          variant="secondary"
          fullWidth
          disabled={busy}
          onClick={handleGoogleRegister}
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>{googleLoading ? 'Menghubungkan...' : 'Lanjutkan dengan Google'}</span>
        </Button>

        <Link
          href="/login/"
          className={buttonVariants({ variant: 'secondary', size: 'default', className: 'w-full' })}
        >
          Sudah punya akun? Masuk
        </Link>
      </div>
    </AuthLayout>
  );
}
