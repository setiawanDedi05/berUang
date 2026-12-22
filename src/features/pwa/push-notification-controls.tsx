'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { Button, Card } from '@/shared';
import { createPushService, type NotificationPreference } from './push-service';

interface PushNotificationControlsProps {
  workspaceId: string | null;
  workspaceType: string | null;
}

function decodeApplicationServerKey(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const raw = window.atob(padded);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function PushNotificationControls({ workspaceId, workspaceType }: PushNotificationControlsProps) {
  const service = useMemo(() => createPushService(getSupabaseBrowserClient), []);
  const applicationServerKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
  const [supported, setSupported] = useState(false);
  const [requiresHomeScreen, setRequiresHomeScreen] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [online, setOnline] = useState(true);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [subscriptionIds, setSubscriptionIds] = useState<string[]>([]);
  const [currentSubscriptionId, setCurrentSubscriptionId] = useState<string | null>(null);
  const [preference, setPreference] = useState<NotificationPreference | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setSupported(canPush);
    setOnline(navigator.onLine);
    const isAppleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const installed = window.matchMedia('(display-mode: standalone)').matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setRequiresHomeScreen(isAppleMobile && !installed);
    if (canPush) {
      setPermission(Notification.permission);
      try {
        const registration = await navigator.serviceWorker.ready;
        const current = await registration.pushManager.getSubscription();
        setSubscription(current);
        const ids = await service.listSubscriptions();
        setSubscriptionIds(ids);
        setCurrentSubscriptionId(current ? await service.getSubscriptionId(current.endpoint) : null);
      } catch {
        setSubscriptionIds([]);
        setCurrentSubscriptionId(null);
      }
    }
    if (workspaceId && workspaceType === 'shared') {
      try {
        setPreference(await service.getPreference(workspaceId));
      } catch {
        setPreference(null);
      }
    } else {
      setPreference(null);
    }
  }, [service, workspaceId, workspaceType]);

  useEffect(() => {
    void loadState();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadState]);

  async function enablePush() {
    if (!supported || !applicationServerKey || !online || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const nextPermission = permission === 'granted' ? 'granted' : await Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission !== 'granted') {
        setError(nextPermission === 'denied'
          ? 'Izin notifikasi ditolak. Ubah izin situs dari pengaturan browser untuk mencoba lagi.'
          : 'Izin notifikasi belum diberikan.');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existingSubscription = await registration.pushManager.getSubscription();
      const nextSubscription = existingSubscription ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeApplicationServerKey(applicationServerKey) as unknown as BufferSource,
        });
      const serialized = nextSubscription.toJSON();
      if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
        await nextSubscription.unsubscribe();
        throw new Error('Browser tidak memberikan data langganan push yang lengkap.');
      }
      try {
        const id = await service.register(serialized.endpoint, {
          p256dh: serialized.keys.p256dh,
          auth: serialized.keys.auth,
        });
        setCurrentSubscriptionId(id);
        setSubscriptionIds((current) => current.includes(id) ? current : [...current, id]);
      } catch (cause) {
        if (!existingSubscription) await nextSubscription.unsubscribe();
        throw cause;
      }
      setSubscription(nextSubscription);
      setNotice('Notifikasi aktif di perangkat ini. Detail transaksi dapat tampil di notifikasi.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(message.includes('ENDPOINT_BOUND_TO_ANOTHER_USER')
        ? 'Langganan perangkat ini masih terikat ke akun lain. Keluar dari akun sebelumnya saat online, lalu coba lagi.'
        : 'Notifikasi belum dapat diaktifkan. Periksa koneksi lalu coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function disablePush() {
    if (!subscription || !currentSubscriptionId || !online || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await service.revokeById(currentSubscriptionId);
      await subscription.unsubscribe();
      setSubscription(null);
      setCurrentSubscriptionId(null);
      setSubscriptionIds((current) => current.filter((id) => id !== currentSubscriptionId));
      setNotice('Notifikasi sudah dimatikan di perangkat ini.');
    } catch {
      setError('Pencabutan belum terkonfirmasi. Perangkat tetap terdaftar sampai tersambung dan berhasil mencabutnya.');
    } finally {
      setBusy(false);
    }
  }

  async function updatePreference(enabled: boolean) {
    if (!workspaceId || workspaceType !== 'shared' || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setPreference(await service.setPreference(workspaceId, enabled));
    } catch {
      setError('Preferensi notifikasi belum tersimpan. Coba lagi saat online.');
    } finally {
      setBusy(false);
    }
  }

  async function revokeDevice(subscriptionId: string) {
    if (busy || !online) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await service.revokeById(subscriptionId);
      if (subscriptionId === currentSubscriptionId && subscription) {
        await subscription.unsubscribe();
        setSubscription(null);
        setCurrentSubscriptionId(null);
      }
      setSubscriptionIds((current) => current.filter((id) => id !== subscriptionId));
      setNotice('Langganan perangkat sudah dicabut.');
    } catch {
      setError('Pencabutan belum terkonfirmasi. Coba lagi saat perangkat tersambung.');
    } finally {
      setBusy(false);
    }
  }

  const permissionText = !supported
    ? 'Browser ini belum mendukung Web Push.'
    : requiresHomeScreen
      ? 'Tambahkan berUang ke Home Screen sebelum mengaktifkan push di iPhone atau iPad.'
    : permission === 'denied'
      ? 'Izin notifikasi diblokir di pengaturan browser.'
      : subscription && currentSubscriptionId
        ? 'Perangkat ini sudah terdaftar.'
        : subscription
          ? 'Perangkat ini memiliki langganan browser yang belum terhubung ke akun saat ini.'
        : 'Aktifkan notifikasi untuk menerima pemberitahuan di perangkat ini.';

  return (
    <Card aria-labelledby="push-heading">
      <div className="flex items-start gap-3">
        <Bell className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="push-heading" className="text-lg font-semibold">Notifikasi</h2>
          <p className="mt-1 text-sm text-muted-foreground">{permissionText} Notifikasi aktivitas anggota dapat menampilkan nominal, kategori, rekening, dan catatan transaksi di layar terkunci.</p>
          {!applicationServerKey ? <div className="mt-3"><div className="rounded-xl border p-3 text-sm text-muted-foreground" role="status">Push belum dikonfigurasi. Tambahkan kunci publik VAPID ke konfigurasi web sebelum mengaktifkan notifikasi.</div></div> : null}
          {applicationServerKey && supported ? (
            <Button className="mt-3" type="button" variant={currentSubscriptionId ? 'secondary' : 'primary'} disabled={busy || !online || requiresHomeScreen} onClick={() => void (currentSubscriptionId ? disablePush() : enablePush())}>
              {currentSubscriptionId ? <BellOff className="h-4 w-4" aria-hidden="true" /> : <Bell className="h-4 w-4" aria-hidden="true" />}
              {busy ? 'Menyimpan...' : currentSubscriptionId ? 'Matikan di perangkat ini' : subscription ? 'Daftarkan perangkat ini' : 'Aktifkan notifikasi'}
            </Button>
          ) : null}
          {subscriptionIds.length > 0 ? (
            <div className="mt-4 rounded-xl border p-3">
              <p className="font-medium">Perangkat terdaftar</p>
              <ul className="mt-2 divide-y">
                {subscriptionIds.map((id) => (
                  <li key={id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span>{id === currentSubscriptionId ? 'Perangkat ini' : `Perangkat · ${id.slice(-8)}`}</span>
                    <Button type="button" size="sm" variant="secondary" disabled={busy || !online} onClick={() => void revokeDevice(id)}>Cabut</Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {workspaceType === 'shared' && workspaceId ? (
            <div className="mt-4 rounded-xl border p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p id="activity-preference-label" className="font-medium">Aktivitas anggota</p>
                  <p id="activity-preference-description" className="mt-1 text-sm text-muted-foreground">Beri tahu saya saat anggota lain mencatat transaksi di workspace ini.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(preference?.enabled)}
                  aria-labelledby="activity-preference-label"
                  aria-describedby="activity-preference-description"
                  disabled={busy || !online || !preference}
                  onClick={() => void updatePreference(!preference?.enabled)}
                  className={`relative inline-flex h-11 w-14 shrink-0 items-center rounded-full border p-1 transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 ${preference?.enabled ? 'border-primary bg-primary' : 'border-input bg-muted'}`}
                >
                  <span
                    aria-hidden="true"
                    className={`size-6 rounded-full shadow-sm transition-transform ${preference?.enabled ? 'translate-x-6 bg-primary-foreground' : 'translate-x-0 bg-background'}`}
                  />
                </button>
              </div>
            </div>
          ) : null}
          {!online ? <p className="mt-2 text-sm text-muted-foreground">Sambungkan internet untuk mengubah langganan atau preferensi.</p> : null}
          {error ? <p className="mt-2 text-sm text-destructive" role="alert">{error}</p> : null}
          {notice ? <p className="mt-2 text-sm text-muted-foreground" role="status">{notice}</p> : null}
        </div>
      </div>
    </Card>
  );
}
