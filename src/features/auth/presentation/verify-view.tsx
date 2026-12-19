'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { getSiteOrigin } from '@/core';
import { Alert, Button } from '@/shared';
import { AuthDomainError } from '../domain/entities';
import { useAuth } from './auth-context';
import { AuthLayout } from './auth-layout';
import { PENDING_VERIFY_EMAIL_KEY } from './register-view';

export function VerifyView() {
  const router = useRouter();
  const { refreshSession, resendVerificationEmail } = useAuth();

  const [email, setEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = window.sessionStorage.getItem(PENDING_VERIFY_EMAIL_KEY);
      setEmail(stored);
    }
  }, []);

  const handleContinue = async () => {
    setFeedback(null);
    setChecking(true);
    try {
      const state = await refreshSession();
      if (state.status === 'authenticated') {
        if (typeof window !== 'undefined') {
          window.sessionStorage.removeItem(PENDING_VERIFY_EMAIL_KEY);
        }
        router.replace('/onboarding/');
        return;
      }
      setFeedback({
        tone: 'info',
        text: 'Email belum terverifikasi. Buka tautan verifikasi di kotak masuk Anda terlebih dahulu.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (!email) {
      setFeedback({
        tone: 'error',
        text: 'Alamat email tidak ditemukan pada sesi ini. Silakan daftar atau masuk ulang.',
      });
      return;
    }

    setFeedback(null);
    setResending(true);
    try {
      const origin = getSiteOrigin();
      await resendVerificationEmail({
        email,
        emailRedirectTo: `${origin}/auth/callback/`,
      });
      setFeedback({
        tone: 'success',
        text: 'Tautan verifikasi baru telah dikirim.',
      });
    } catch (error) {
      if (error instanceof AuthDomainError) {
        setFeedback({ tone: 'error', text: error.message });
      } else {
        setFeedback({ tone: 'error', text: 'Gagal mengirim ulang email verifikasi.' });
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout title="Periksa email">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--soft)]">
          <MailCheck className="h-7 w-7 text-[var(--ink)]" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-[18px] font-semibold text-[var(--ink)]">Verifikasi akun</h2>
          <p className="text-[14px] text-[var(--sub)]">
            {email
              ? `Buka tautan verifikasi yang kami kirim ke ${email}.`
              : 'Buka tautan verifikasi yang kami kirim ke email Anda.'}
          </p>
        </div>

        {feedback ? (
          <div className="w-full text-left">
            <Alert tone={feedback.tone}>{feedback.text}</Alert>
          </div>
        ) : null}

        <div className="flex w-full flex-col gap-3">
          <Button
            type="button"
            variant="primary"
            fullWidth
            disabled={checking || resending}
            onClick={handleContinue}
          >
            {checking ? 'Memeriksa...' : 'Lanjut setelah verifikasi'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            disabled={checking || resending}
            onClick={handleResend}
          >
            {resending ? 'Mengirim...' : 'Kirim ulang'}
          </Button>
          <Link
            href="/login/"
            className="inline-flex min-h-[44px] items-center justify-center text-[14px] font-medium text-[var(--ink)] underline-offset-4 hover:underline"
          >
            Kembali ke masuk
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
