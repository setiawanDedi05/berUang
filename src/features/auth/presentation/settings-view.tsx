'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LogOut, Moon, Monitor, Sun, UserCheck } from 'lucide-react';
import { Alert, AppShell, Button, Dialog, useTheme, type ThemePreference } from '@/shared';
import { useAuth } from './auth-context';
import { RequireAuth } from './auth-guard';

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'Sistem', icon: Monitor },
  { value: 'light', label: 'Terang', icon: Sun },
  { value: 'dark', label: 'Gelap', icon: Moon },
];

export function SettingsView() {
  const router = useRouter();
  const { profile, session, signOut, hasUnsavedDrafts } = useAuth();
  const { preference, setPreference } = useTheme();

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [hasDrafts, setHasDrafts] = useState(false);

  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';

  const openLogoutModal = () => {
    setHasDrafts(hasUnsavedDrafts());
    setLogoutOpen(true);
  };

  const confirmLogout = async () => {
    setSigningOut(true);
    try {
      await signOut();
      setLogoutOpen(false);
      router.replace('/login/');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <RequireAuth>
      <AppShell title="Akun & pengaturan" userLabel={displayName}>
        <div className="mx-auto flex max-w-[800px] flex-col gap-6">
          {/* Profile card sourced from v_my_profile */}
          <section
            aria-labelledby="profile-heading"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-6"
          >
            <div className="mb-4 flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[var(--ink)]" aria-hidden="true" />
              <h2 id="profile-heading" className="text-[18px] font-semibold text-[var(--ink)]">
                Profil
              </h2>
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-[12px] text-[var(--sub)]">Nama tampilan</dt>
                <dd className="text-[16px] font-medium text-[var(--ink)]" data-testid="profile-name">
                  {profile?.displayName ?? 'Memuat profil...'}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--sub)]">Email</dt>
                <dd className="text-[16px] text-[var(--ink)]" data-testid="profile-email">
                  {session?.user.email ?? '—'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Appearance card */}
          <section
            aria-labelledby="appearance-heading"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-6"
          >
            <h2 id="appearance-heading" className="mb-4 text-[18px] font-semibold text-[var(--ink)]">
              Tampilan
            </h2>
            <div role="radiogroup" aria-label="Pilih tema" className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = preference === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPreference(option.value)}
                    className={`flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] border px-3 text-[14px] font-medium ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]'
                        : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--soft)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Logout section */}
          <section
            aria-labelledby="session-heading"
            className="rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-6"
          >
            <h2 id="session-heading" className="mb-2 text-[18px] font-semibold text-[var(--ink)]">
              Sesi perangkat
            </h2>
            <p className="mb-4 text-[14px] text-[var(--sub)]">
              Keluar akan menutup sesi aktif dan membersihkan seluruh cache pengguna di perangkat ini.
            </p>
            <Button type="button" variant="destructive" onClick={openLogoutModal}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Keluar dari akun</span>
            </Button>
          </section>
        </div>

        <Dialog
          open={logoutOpen}
          onClose={() => {
            if (!signingOut) {
              setLogoutOpen(false);
            }
          }}
          title="Keluar dari akun"
        >
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-[var(--sub)]">
              Cache lokal akan dibersihkan. Periksa draf yang belum tersimpan sebelum keluar.
            </p>
            {hasDrafts ? (
              <Alert tone="error" title="Draf belum tersimpan">
                Anda masih memiliki draf lokal yang belum dikirim. Keluar akan menghapus draf tersebut dari perangkat ini.
              </Alert>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={signingOut}
                onClick={() => setLogoutOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={signingOut}
                onClick={confirmLogout}
              >
                {signingOut ? 'Keluar...' : 'Keluar'}
              </Button>
            </div>
          </div>
        </Dialog>
      </AppShell>
    </RequireAuth>
  );
}
