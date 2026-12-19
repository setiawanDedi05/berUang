'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { z } from 'zod';
import { getSiteOrigin } from '@/core';
import { Alert, Button, Input } from '@/shared';
import { AuthDomainError } from '../domain/entities';
import { useAuth } from './auth-context';
import { AuthLayout } from './auth-layout';

const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Nama wajib diisi.')
    .max(120, 'Nama maksimal 120 karakter.'),
  email: z.string().trim().email('Masukkan alamat email yang valid.'),
  password: z.string().min(8, 'Kata sandi minimal 8 karakter.'),
});

type RegisterFormValues = z.infer<typeof registerSchema>;

export const PENDING_VERIFY_EMAIL_KEY = 'beruang:auth:pending-verify-email';

export function RegisterView() {
  const router = useRouter();
  const { signUpWithEmail, signInWithGoogle } = useAuth();

  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setSubmitError(null);
    try {
      const origin = getSiteOrigin();
      const emailRedirectTo = `${origin}/auth/callback/`;
      const result = await signUpWithEmail({
        displayName: values.displayName,
        email: values.email,
        password: values.password,
        emailRedirectTo,
      });

      if (result.needsEmailVerification) {
        if (typeof window !== 'undefined') {
          window.sessionStorage.setItem(PENDING_VERIFY_EMAIL_KEY, values.email.trim().toLowerCase());
        }
        router.replace('/verify/');
      } else {
        router.replace('/onboarding/');
      }
    } catch (error) {
      if (error instanceof AuthDomainError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Pendaftaran gagal. Silakan coba lagi.');
      }
    }
  };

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

  const busy = isSubmitting || googleLoading;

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
          <span>{googleLoading ? 'Menghubungkan...' : 'Daftar dengan Google'}</span>
        </Button>

        <div className="flex items-center gap-3 text-[12px] text-[var(--sub)]">
          <span className="h-px flex-1 bg-[var(--line)]" aria-hidden="true" />
          <span>atau daftar dengan email</span>
          <span className="h-px flex-1 bg-[var(--line)]" aria-hidden="true" />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <Input
            label="Nama"
            type="text"
            autoComplete="name"
            placeholder="Raka"
            error={errors.displayName?.message}
            {...register('displayName')}
          />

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
            autoComplete="new-password"
            placeholder="••••••••••"
            hint="Minimal 8 karakter."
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

          <Button type="submit" variant="primary" fullWidth disabled={busy}>
            {isSubmitting ? 'Mendaftarkan...' : 'Daftar dengan email'}
          </Button>
        </form>

        <Link
          href="/login/"
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
        >
          Sudah punya akun? Masuk
        </Link>
      </div>
    </AuthLayout>
  );
}
