'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Plus, Ticket, Settings } from 'lucide-react';
import { AppShell, useTheme } from '@/shared';
import { useAuth } from './auth-context';
import { RequireAuth } from './auth-guard';

export function OnboardingView() {
  const { profile, session } = useAuth();
  const { resolvedTheme } = useTheme();
  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';

  const mascotSrc =
    resolvedTheme === 'dark'
      ? '/mascot/onboarding-dark.svg'
      : '/mascot/onboarding-light.svg';

  return (
    <RequireAuth>
      <AppShell title="Mulai bersama berUang" userLabel={displayName}>
        <div className="mx-auto flex max-w-[520px] flex-col gap-6">
          <section className="flex flex-col items-center gap-4 rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-6 text-center">
            <Image
              src={mascotSrc}
              alt="Maskot beruang berUang menyambut onboarding"
              width={96}
              height={96}
              className="h-24 w-24"
            />
            <div className="flex flex-col gap-1">
              <h2 className="text-[20px] font-semibold text-[var(--ink)]">
                Halo, {displayName}
              </h2>
              <p className="text-[14px] text-[var(--sub)]">
                Pisahkan uang pribadi dan keluarga. Pilih tempat untuk mulai mencatat.
              </p>
            </div>

            <div className="flex w-full flex-col gap-3 pt-2">
              <button
                type="button"
                disabled
                aria-describedby="bu02-hint"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--ink)] px-4 text-[14px] font-medium text-[var(--paper)] opacity-55"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Buat workspace (hadir di BU-02)</span>
              </button>
              <button
                type="button"
                disabled
                aria-describedby="bu02-hint"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] opacity-55"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                <span>Pakai kode undangan (hadir di BU-03)</span>
              </button>
              <p id="bu02-hint" className="text-[12px] text-[var(--sub)]">
                Sesi dan profil Anda aktif. Pembuatan workspace disiapkan pada tahap berikutnya.
              </p>
            </div>
          </section>

          <div className="flex justify-center">
            <Link
              href="/settings/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>Kelola akun & keluar</span>
            </Link>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
