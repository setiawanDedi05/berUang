'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { z } from 'zod';
import { getSiteOrigin } from '@/core';
import { Alert, Button, Input } from '@/shared';
import { AuthDomainError } from '../domain/entities';
import { sanitizeNextPath } from '../domain/rules';
import { useAuth } from './auth-context';
import { AuthLayout } from './auth-layout';

const loginSchema = z.object({
  email: z.string().trim().email('Masukkan alamat email yang valid.'),
  password: z.string().min(1, 'Masukkan kata sandi.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signInWithEmail, signInWithGoogle, status } = useAuth();

  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const reason = searchParams.get('reason');
  const resetDone = searchParams.get('reset') === 'success';
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const showExpiredNotice = reason === 'expired' || status === 'expired';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitError(null);
    try {
      await signInWithEmail(values);
      router.replace(nextPath);
    } catch (error) {
      if (error instanceof AuthDomainError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Gagal masuk. Periksa data masuk Anda lalu coba lagi.');
      }
    }
  };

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

  const busy = isSubmitting || googleLoading;

  return (
    <AuthLayout title="Selamat datang">
      <div className="flex flex-col gap-4">
        {showExpiredNotice ? (
          <Alert tone="error" title="Sesi berakhir">
            Sesi Anda telah kedaluwarsa. Masuk kembali untuk melanjutkan.
          </Alert>
        ) : null}

        {resetDone ? (
          <Alert tone="success" title="Kata sandi diperbarui">
            Silakan masuk menggunakan kata sandi baru Anda.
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

        <div className="flex items-center gap-3 text-[12px] text-[var(--sub)]">
          <span className="h-px flex-1 bg-[var(--line)]" aria-hidden="true" />
          <span>atau masuk dengan email</span>
          <span className="h-px flex-1 bg-[var(--line)]" aria-hidden="true" />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="nama@contoh.id"
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Kata sandi"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="••••••••••"
            error={errors.password?.message}
            endAdornment={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--sub)] hover:text-[var(--ink)]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            }
            {...register('password')}
          />

          <div className="flex justify-end">
            <Link
              href="/reset/"
              className="inline-flex min-h-[44px] items-center px-1 text-[14px] font-medium text-[var(--ink)] underline-offset-4 hover:underline"
            >
              Lupa kata sandi?
            </Link>
          </div>

          <Button type="submit" variant="primary" fullWidth disabled={busy}>
            {isSubmitting ? 'Memeriksa...' : 'Masuk'}
          </Button>
        </form>

        <Link
          href="/register/"
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
        >
          Buat akun
        </Link>
      </div>
    </AuthLayout>
  );
}
