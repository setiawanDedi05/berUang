'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LogOut, Moon, Monitor, Sun, UserCheck } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { Card, Alert, AppShell, Button, Dialog, useTheme, type ThemePreference } from '@/shared';
import { useAuth } from './auth-context';
import { RequireAuth } from './auth-guard';
import { useWorkspace } from '@/features/workspace';
import { AppLockControls, createPushService, PwaControls, PushNotificationControls } from '@/features/pwa';
import { GuidedTour, type GuideTourKey } from '@/features/onboarding';

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'Sistem', icon: Monitor },
  { value: 'light', label: 'Terang', icon: Sun },
  { value: 'dark', label: 'Gelap', icon: Moon },
];

export function SettingsView() {
  const router = useRouter();
  const { profile, session, signOut, hasUnsavedDrafts } = useAuth();
  const { preference, setPreference } = useTheme();
  const { active, workspaces, select, loading: workspaceLoading } = useWorkspace();

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [hasDrafts, setHasDrafts] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';

  const openLogoutModal = () => {
    setHasDrafts(hasUnsavedDrafts());
    setLogoutOpen(true);
  };

  const confirmLogout = async () => {
    setSigningOut(true);
    setLogoutError(null);
    try {
      const registration = await navigator.serviceWorker?.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await createPushService(getSupabaseBrowserClient).revoke(subscription.endpoint);
        await subscription.unsubscribe();
      }
      await signOut();
      setLogoutOpen(false);
      router.replace('/login/');
    } catch {
      setLogoutError('Langganan push belum berhasil dicabut. Sambungkan internet dan coba keluar lagi.');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <RequireAuth>
      <AppShell title="Akun & pengaturan" userLabel={displayName}>
        <div className="mx-auto flex max-w-[800px] flex-col gap-6">
          {/* Profile card sourced from v_my_profile */}
          <Card data-tour="account-profile" aria-labelledby="profile-heading">
            <div className="mb-4 flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[var(--ink)]" aria-hidden="true" />
              <h2 id="profile-heading" className="text-[18px] font-semibold text-[var(--ink)]">
                Profil
              </h2>
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-[12px] text-[var(--sub)]">Nama tampilan</dt>
                <dd
                  className="text-[16px] font-medium text-[var(--ink)]"
                  data-testid="profile-name"
                >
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
          </Card>

          {workspaces.length > 0 ? (
            <Card data-tour="account-workspace" aria-labelledby="workspace-heading">
              <h2 id="workspace-heading" className="mb-3 text-[18px] font-semibold text-[var(--ink)]">
                Ruang keuangan
              </h2>
              <div className="flex flex-col gap-2">
                {workspaces.map((workspace) => (
                  <div key={workspace.id} className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{workspace.name}</p>
                      <p className="text-xs text-muted-foreground">{workspace.role}{workspace.archivedAt ? ' · Diarsipkan' : ''}</p>
                    </div>
                    {active?.id === workspace.id ? (
                      <span className="shrink-0 text-xs font-medium">Aktif</span>
                    ) : (
                      <Button type="button" size="sm" variant="secondary" onClick={() => void select(workspace.id)}>Pilih</Button>
                    )}
                  </div>
                ))}
              </div>
              {active ? <Button className="mt-3" variant="secondary" onClick={() => router.push('/settings/workspace/')}>Pengaturan workspace</Button> : null}
              {active ? <Button className="mt-3 ml-2" variant="secondary" onClick={() => router.push('/savings/')}>Tabungan</Button> : null}
              {active ? <Button className="mt-3 ml-2" variant="secondary" onClick={() => router.push('/reminders/')}>Tagihan</Button> : null}
              {active ? <Button className="mt-3 ml-2" variant="secondary" onClick={() => router.push('/inbox/')}>Inbox</Button> : null}
            </Card>
          ) : null}

          <Card aria-labelledby="guide-heading">
            <h2 id="guide-heading" className="text-[18px] font-semibold text-[var(--ink)]">
              Panduan penggunaan
            </h2>
            <p className="mt-1 text-sm text-[var(--sub)]">
              Buka panduan singkat untuk halaman utama berUang kapan saja.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {([
                ['home', 'Beranda', '/'],
                ['budget', 'Budget', '/budget/'],
                ['expense', 'Catat pengeluaran', '/transactions/'],
                ['income', 'Catat pemasukan', '/income/'],
                ['reports', 'Laporan', '/reports/'],
                ['account', 'Akun', '/settings/'],
              ] as const satisfies ReadonlyArray<readonly [GuideTourKey, string, string]>).map(([page, label, path]) => (
                <Button
                  key={page}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (page === 'account') {
                      window.dispatchEvent(new CustomEvent('beruang:open-page-guide', { detail: page }));
                    } else {
                      router.push(`${path}?panduan=${page}`);
                    }
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </Card>

          {/* Appearance card */}
          <Card data-tour="account-theme" aria-labelledby="appearance-heading">
            <h2
              id="appearance-heading"
              className="mb-4 text-[18px] font-semibold text-[var(--ink)]"
            >
              Tampilan
            </h2>
            <div role="radiogroup" aria-label="Pilih tema" className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = preference === option.value;
                return (
                  <Button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPreference(option.value)}
                    variant={active ? 'primary' : 'secondary'}
                    className="flex-col px-1 sm:flex-row"
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{option.label}</span>
                  </Button>
                );
              })}
            </div>
          </Card>

          <PwaControls />
          <PushNotificationControls workspaceId={active?.id ?? null} workspaceType={active?.type ?? null} />
          <AppLockControls />
          {session?.user.id ? (
            <GuidedTour
              page="account"
              userId={session.user.id}
              ready={!workspaceLoading && workspaces.length > 0}
            />
          ) : null}

          {/* Logout section */}
          <Card aria-labelledby="session-heading">
            <h2 id="session-heading" className="mb-2 text-[18px] font-semibold text-[var(--ink)]">
              Sesi perangkat
            </h2>
            <p className="mb-4 text-[14px] text-[var(--sub)]">
              Keluar akan menutup sesi aktif dan membersihkan seluruh cache pengguna di perangkat
              ini.
            </p>
            <Button type="button" variant="destructive" onClick={openLogoutModal}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Keluar dari akun</span>
            </Button>
          </Card>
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
                Anda masih memiliki draf lokal yang belum dikirim. Keluar akan menghapus draf
                tersebut dari perangkat ini.
              </Alert>
            ) : null}
            {logoutError ? <p className="text-sm text-destructive" role="alert">{logoutError}</p> : null}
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
