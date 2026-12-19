'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { z } from 'zod';
import { getSiteOrigin } from '@/core';
import { Alert, Button, Input } from '@/shared';
import { AuthDomainError } from '../domain/entities';
import { useAuth } from './auth-context';
import { AuthLayout } from './auth-layout';

const requestResetSchema = z.object({
  email: z.string().trim().email('Masukkan alamat email yang valid.'),
});

const newPasswordSchema = z
  .object({
    newPassword: z.string().min(8, 'Kata sandi minimal 8 karakter.'),
    confirmPassword: z.string().min(1, 'Ulangi kata sandi baru.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok.',
    path: ['confirmPassword'],
  });

type RequestResetValues = z.infer<typeof requestResetSchema>;
type NewPasswordValues = z.infer<typeof newPasswordSchema>;

export function ResetView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, requestPasswordReset, updatePassword, signOut } = useAuth();

  const isRecoveryModeParam = searchParams.get('mode') === 'recovery';
  const hasInvalidParam = searchParams.get('error') !== null;

  const [requestSent, setRequestSent] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const requestForm = useForm<RequestResetValues>({
    resolver: zodResolver(requestResetSchema),
    defaultValues: { email: '' },
  });

  const passwordForm = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const onRequestSubmit = async (values: RequestResetValues) => {
    setSubmitError(null);
    setRequestSent(false);
    try {
      const origin = getSiteOrigin();
      await requestPasswordReset({
        email: values.email,
        redirectTo: `${origin}/auth/callback/?type=recovery`,
      });
      setRequestSent(true);
    } catch (error) {
      if (error instanceof AuthDomainError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Gagal mengirim tautan pemulihan.');
      }
    }
  };

  const onPasswordSubmit = async (values: NewPasswordValues) => {
    setSubmitError(null);
    try {
      await updatePassword(values);
      await signOut();
      router.replace('/login/?reset=success');
    } catch (error) {
      if (error instanceof AuthDomainError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Gagal menyimpan kata sandi baru.');
      }
    }
  };

  // If user tries to open recovery mode without a valid recovery session
  if (isRecoveryModeParam && status !== 'loading' && status !== 'recovery') {
    return (
      <AuthLayout title="Tautan pemulihan tidak valid">
        <div className="flex flex-col gap-4">
          <Alert tone="error" title="Tidak dapat memulihkan kata sandi">
            Tautan pemulihan tidak valid, sudah digunakan, atau telah kedaluwarsa. Minta tautan pemulihan baru.
          </Alert>
          <Link
            href="/reset/"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-[var(--ink)] px-4 text-[14px] font-medium text-[var(--paper)] hover:opacity-90"
          >
            Minta tautan baru
          </Link>
          <Link
            href="/login/"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
          >
            Kembali ke masuk
          </Link>
        </div>
      </AuthLayout>
    );
  }

  if (status === 'recovery') {
    return (
      <AuthLayout title="Kata sandi baru">
        <div className="flex flex-col gap-4">
          {submitError ? (
            <Alert tone="error" title="Gagal memperbarui kata sandi">
              {submitError}
            </Alert>
          ) : null}

          <form
            onSubmit={passwordForm.handleSubmit(onPasswordSubmit)}
            noValidate
            className="flex flex-col gap-4"
          >
            <Input
              label="Kata sandi baru"
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="••••••••••"
              hint="Minimal 8 karakter."
              error={passwordForm.formState.errors.newPassword?.message}
              endAdornment={
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--sub)] hover:text-[var(--ink)]"
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
              {...passwordForm.register('newPassword')}
            />

            <Input
              label="Ulangi kata sandi"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="••••••••••"
              error={passwordForm.formState.errors.confirmPassword?.message}
              endAdornment={
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--sub)] hover:text-[var(--ink)]"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
              {...passwordForm.register('confirmPassword')}
            />

            <Button
              type="submit"
              variant="primary"
              fullWidth
              disabled={passwordForm.formState.isSubmitting}
            >
              {passwordForm.formState.isSubmitting ? 'Menyimpan...' : 'Simpan dan masuk'}
            </Button>
          </form>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Lupa kata sandi">
      <div className="flex flex-col gap-4">
        <p className="text-[14px] text-[var(--sub)]">
          Kami akan mengirim tautan pemulihan ke email Anda.
        </p>

        {hasInvalidParam ? (
          <Alert tone="error" title="Tautan tidak valid">
            Tautan pemulihan sebelumnya tidak valid atau sudah kedaluwarsa.
          </Alert>
        ) : null}

        {submitError ? (
          <Alert tone="error" title="Pengiriman gagal">
            {submitError}
          </Alert>
        ) : null}

        {requestSent ? (
          <Alert tone="success" title="Periksa kotak masuk">
            Jika email terdaftar, tautan pemulihan kata sandi telah dikirim.
          </Alert>
        ) : null}

        <form
          onSubmit={requestForm.handleSubmit(onRequestSubmit)}
          noValidate
          className="flex flex-col gap-4"
        >
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="nama@contoh.id"
            error={requestForm.formState.errors.email?.message}
            {...requestForm.register('email')}
          />

          <Button
            type="submit"
            variant="primary"
            fullWidth
            disabled={requestForm.formState.isSubmitting}
          >
            {requestForm.formState.isSubmitting ? 'Mengirim...' : 'Kirim tautan'}
          </Button>
        </form>

        <Link
          href="/login/"
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
        >
          Kembali ke masuk
        </Link>
      </div>
    </AuthLayout>
  );
}
