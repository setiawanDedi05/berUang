'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, Check } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth } from '@/features/auth';
import { useWorkspace } from '@/features/workspace';
import { AppShell, Button, Card, Input, LoadingState } from '@/shared';
import { createInboxService, type InboxItem, type InboxPreference } from '../inbox-service';

const labels: Record<InboxItem['kind'], string> = {
  partner_transaction: 'Aktivitas anggota',
  budget_threshold: 'Sisa budget mendekati batas',
  bill_due: 'Tagihan bulanan jatuh tempo',
};

export function InboxView() {
  const { active, loading: workspaceLoading } = useWorkspace();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [preferences, setPreferences] = useState<InboxPreference[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [threshold, setThreshold] = useState('');
  const requestSequence = useRef(0);
  const loadedWorkspace = useRef<string | null>(null);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (!active) {
      loadedWorkspace.current = null; setItems([]); setPreferences([]); setLoading(false); return;
    }
    if (loadedWorkspace.current !== active.id) {
      loadedWorkspace.current = active.id;
      setItems([]); setPreferences([]); setThreshold(''); setError(null);
    }
    setLoading(true);
    try {
      const service = createInboxService(getSupabaseBrowserClient);
      const [nextItems, nextPreferences] = await Promise.all([service.list(active.id), service.preferences(active.id)]);
      if (requestId !== requestSequence.current) return;
      setItems(nextItems); setPreferences(nextPreferences);
      setThreshold(nextPreferences.find((item) => item.kind === 'budget_threshold')?.threshold ?? '');
      setError(null);
    } catch {
      if (requestId === requestSequence.current) setError('Inbox gagal dimuat. Periksa koneksi dan akses workspace.');
    } finally { if (requestId === requestSequence.current) setLoading(false); }
  }, [active]);

  useEffect(() => { void load(); }, [load]);

  async function toggle(kind: InboxItem['kind'], enabled: boolean) {
    if (!active) return;
    if (kind === 'budget_threshold' && enabled && (!threshold || BigInt(threshold) <= 0n)) {
      setError('Isi batas nominal sisa budget sebelum mengaktifkan pengingat.'); return;
    }
    setBusy(kind); setError(null);
    try {
      await createInboxService(getSupabaseBrowserClient).setPreference(active.id, kind, enabled, kind === 'budget_threshold' ? threshold : undefined);
      await load();
    } catch {
      setError('Preferensi gagal disimpan. Pastikan masih menjadi anggota aktif.');
    } finally { setBusy(null); }
  }

  async function markRead(item: InboxItem) {
    if (!active || item.readAt) return;
    setBusy(item.id); setError(null);
    try {
      const readAt = await createInboxService(getSupabaseBrowserClient).markRead(active.id, item.id);
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, readAt } : row));
    } catch { setError('Notifikasi gagal ditandai dibaca. Muat ulang lalu coba lagi.'); }
    finally { setBusy(null); }
  }

  const budgetPreference = preferences.find((item) => item.kind === 'budget_threshold');

  return (
    <RequireAuth>
      <AppShell title="Inbox">
        <div className="mx-auto flex max-w-[800px] flex-col gap-4">
          <Card>
            <div className="flex items-center gap-3"><Bell className="h-5 w-5" aria-hidden="true" /><div><h2 className="font-semibold">Notifikasi workspace</h2><p className="mt-1 text-sm text-muted-foreground">Inbox ini hanya terlihat oleh akun Anda. Tidak menampilkan nominal transaksi.</p></div></div>
          </Card>
          <Card>
            <h2 className="font-semibold">Preferensi</h2>
            <div className="mt-3 divide-y">
              {preferences.map((preference) => <div key={preference.kind} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-medium">{labels[preference.kind]}</p><p className="text-xs text-muted-foreground">{preference.kind === 'budget_threshold' ? 'Beri tahu saat saldo envelope berada di bawah batas.' : preference.kind === 'bill_due' ? 'Tampilkan pengingat bulanan yang jatuh tempo.' : 'Push aktivitas saat anggota lain mencatat transaksi.'}</p></div>
                {preference.kind === 'budget_threshold' ? <Input aria-label="Batas sisa budget" className="w-36" inputMode="numeric" value={threshold} onChange={(event) => setThreshold(event.target.value.replace(/[^0-9]/g, ''))} placeholder="Rp" /> : null}
                <button type="button" role="switch" aria-label={`Preferensi ${labels[preference.kind]}`} aria-checked={preference.enabled} disabled={busy !== null || Boolean(active?.archivedAt)} onClick={() => void toggle(preference.kind, !preference.enabled)} className={`relative inline-flex h-11 w-14 shrink-0 items-center rounded-full border p-1 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:opacity-50 ${preference.enabled ? 'border-primary bg-primary' : 'border-input bg-muted'}`}><span aria-hidden="true" className={`size-6 rounded-full shadow-sm transition-transform ${preference.enabled ? 'translate-x-6 bg-primary-foreground' : 'translate-x-0 bg-background'}`} /></button>
              </div>)}
            </div>
            {budgetPreference?.enabled ? <Button className="mt-2" size="sm" variant="secondary" disabled={busy !== null} onClick={() => void toggle('budget_threshold', true)}>Simpan batas budget</Button> : null}
          </Card>
          {error ? <Card><p role="alert" className="text-sm text-destructive">{error}</p></Card> : null}
          {workspaceLoading || (active && loading) ? <LoadingState label="Memuat inbox..." /> : null}
          {!workspaceLoading && !active ? <Card><h3 className="font-semibold">Pilih workspace terlebih dahulu</h3><p className="mt-1 text-sm text-muted-foreground">Pilih workspace untuk membuka inbox.</p></Card> : null}
          {!loading && !items.length ? <Card><h3 className="font-semibold">Inbox kosong</h3><p className="mt-1 text-sm text-muted-foreground">Notifikasi workspace akan muncul di sini.</p></Card> : null}
          {!loading ? items.map((item) => <Card key={item.id} className={item.readAt ? 'opacity-75' : 'border-primary/40'}>
            <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{labels[item.kind]}</p><p className="mt-1 text-sm text-muted-foreground">{new Date(item.occurredAt).toLocaleString('id-ID')}</p>{item.kind === 'bill_due' ? <Link className="mt-2 inline-flex min-h-10 items-center underline" href="/reminders/">Buka daftar tagihan</Link> : null}</div>{item.readAt ? <span className="text-xs text-muted-foreground">Sudah dibaca</span> : <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void markRead(item)}><Check className="mr-2 h-4 w-4" aria-hidden="true" />Tandai dibaca</Button>}</div>
          </Card>) : null}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
