'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Archive, Pencil, Plus, RefreshCw } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createPeriodService, type Period } from '@/features/period';
import { useWorkspace } from '@/features/workspace';
import { Alert, AppShell, Button, Card, Dialog, formatDisplayDateRange, Input, LoadingState, Select, Toast } from '@/shared';
import { createAccountService, type Account } from '../account-service';

const ACCOUNT_TYPES = [
  { value: 'cash', label: 'Tunai' },
  { value: 'bank', label: 'Rekening bank' },
  { value: 'e_wallet', label: 'E-wallet' },
  { value: 'credit', label: 'Kartu kredit' },
];

function digits(value: string): string {
  return value.replace(/[^0-9]/g, '') || '0';
}

function signedDigits(value: string): string {
  const sign = value.includes('-') ? '-' : '';
  return `${sign}${value.replace(/[^0-9]/g, '') || '0'}`;
}

function rupiah(value: string | number): string {
  return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
}

function localDate(timezone: string): string {
  const dateParts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).formatToParts(new Date());
  const dateValues = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  return `${dateValues.year}-${dateValues.month}-${dateValues.day}`;
}

function accountError(cause: unknown, fallback: string): string {
  const message = cause instanceof Error ? cause.message : String(cause ?? '');
  if (message.includes('FORBIDDEN')) return 'Anda tidak memiliki izin untuk melakukan aksi ini.';
  if (message.includes('INVALID_REQUEST')) return 'Data dompet tidak valid. Periksa isian lalu coba lagi.';
  if (message.includes('STALE_VERSION')) return 'Dompet sudah berubah. Muat ulang lalu coba lagi.';
  if (message.toLowerCase().includes('network') || message.toLowerCase().includes('fetch')) {
    return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  }
  return fallback;
}

export function AccountsView() {
  const { profile, session } = useAuth();
  const { active } = useWorkspace();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [loading, setLoading] = useState(false);
  const [periodId, setPeriodId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('cash');
  const [ownerLabel, setOwnerLabel] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Account | null>(null);
  const [reconcileTarget, setReconcileTarget] = useState<Account | null>(null);
  const [observedBalance, setObservedBalance] = useState('0');
  const [reconcileReason, setReconcileReason] = useState('');
  const [reconciling, setReconciling] = useState(false);
  const requestSequence = useRef(0);

  const loadAccounts = useCallback(async (requestedPeriodId?: string) => {
    const requestId = ++requestSequence.current;
    if (!active) {
      setAccounts([]);
      setPeriods([]);
      setPeriodId(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setAccounts([]);
    try {
      const nextPeriods = await createPeriodService(getSupabaseBrowserClient).list(active.id);
      const today = localDate(active.timezone);
      if (requestId !== requestSequence.current) return;
      const currentPeriod = nextPeriods.find((period) => period.status === 'open' && period.startDate <= today && period.endDate >= today);
      const upcomingPeriod = nextPeriods
        .filter((period) => period.status === 'open' && period.startDate > today)
        .sort((left, right) => left.startDate.localeCompare(right.startDate))[0];
      const selectedPeriod = nextPeriods.find((period) => period.id === requestedPeriodId)
        ?? currentPeriod ?? upcomingPeriod ?? nextPeriods[0];
      const nextAccounts = selectedPeriod
        ? await createAccountService(getSupabaseBrowserClient).list(active.id, selectedPeriod.id)
        : [];
      setPeriods(nextPeriods);
      setPeriodId(selectedPeriod?.id ?? null);
      setAccounts(nextAccounts);
    } catch (cause) {
      if (requestId === requestSequence.current) setError(accountError(cause, 'Dompet gagal dimuat.'));
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [active]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const today = active ? localDate(active.timezone) : '';
  const selectedPeriod = periods.find((period) => period.id === periodId) ?? null;
  const periodAvailable = Boolean(selectedPeriod);
  const periodEditable = Boolean(selectedPeriod && selectedPeriod.status === 'open' && selectedPeriod.endDate >= today);
  const currentPeriodSelected = Boolean(selectedPeriod && selectedPeriod.startDate <= today && selectedPeriod.endDate >= today);
  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archivedAt), [accounts]);
  const archivedAccounts = useMemo(() => accounts.filter((account) => account.archivedAt), [accounts]);
  const canManage = Boolean(active && periodEditable && !active.archivedAt && active.role === 'owner');
  const canReconcile = Boolean(active && currentPeriodSelected && selectedPeriod?.status === 'open' && !active.archivedAt);

  function openCreate() {
    setEditId(null);
    setName('');
    setType('cash');
    setOwnerLabel('');
    setOpeningBalance('0');
    setFormOpen(true);
  }

  function openEdit(account: Account) {
    setEditId(account.id);
    setName(account.name);
    setType(account.type);
    setOwnerLabel(account.ownerLabel ?? '');
    setOpeningBalance(String(account.balance));
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setEditId(null);
    setName('');
    setType('cash');
    setOwnerLabel('');
    setOpeningBalance('0');
  }

  async function saveAccount() {
    if (!active || !periodId || !name.trim() || saving) return;
    setSaving(true);
    try {
      await createAccountService(getSupabaseBrowserClient).create(active.id, periodId, {
        accountId: editId ?? undefined,
        name: name.trim(),
        type,
        ownerLabel: ownerLabel.trim(),
        amount: editId ? '0' : openingBalance,
        openingDate: selectedPeriod?.startDate ?? '',
        key: crypto.randomUUID(),
      });
      await loadAccounts(periodId);
      setFormOpen(false);
      setToast(editId ? 'Dompet diperbarui' : 'Dompet ditambahkan');
    } catch (cause) {
      setError(accountError(cause, 'Dompet gagal disimpan.'));
    } finally {
      setSaving(false);
    }
  }

  async function archiveAccount() {
    if (!active || !archiveTarget || saving) return;
    setSaving(true);
    try {
      await createAccountService(getSupabaseBrowserClient).archive(active.id, archiveTarget.id);
      setArchiveTarget(null);
      await loadAccounts(periodId ?? undefined);
      setToast('Dompet diarsipkan');
    } catch (cause) {
      setError(accountError(cause, 'Dompet gagal dihapus.'));
    } finally {
      setSaving(false);
    }
  }

  async function reconcileAccount() {
    if (!active || !reconcileTarget || !reconcileReason.trim() || reconciling) return;
    setReconciling(true);
    try {
      await createAccountService(getSupabaseBrowserClient).reconcile(active.id, {
        accountId: reconcileTarget.id,
        expectedVersion: reconcileTarget.version,
        observedBalance,
        reason: reconcileReason.trim(),
        key: crypto.randomUUID(),
      });
      setReconcileTarget(null);
      setToast('Saldo dompet disesuaikan');
      await loadAccounts(periodId ?? undefined);
    } catch (cause) {
      setError(accountError(cause, 'Penyesuaian saldo dompet gagal.'));
    } finally {
      setReconciling(false);
    }
  }

  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';

  return (
    <RequireAuth>
      <AppShell title="Dompet" userLabel={displayName}>
        <div className="mx-auto flex max-w-[800px] flex-col gap-5">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Daftar dompet</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {active?.name ?? 'Ruang keuangan'}
                </p>
              </div>
              {canManage ? (
                <Button type="button" onClick={openCreate}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Tambah dompet
                </Button>
              ) : null}
            </div>
            {periods.length ? (
              <div className="mt-4 max-w-sm">
                <Select
                  label="Periode dompet"
                  value={periodId ?? ''}
                  onValueChange={(value) => { setPeriodId(value); void loadAccounts(value); }}
                  options={[...periods]
                    .sort((left, right) => right.startDate.localeCompare(left.startDate))
                    .map((period) => ({
                      value: period.id,
                      label: `${formatDisplayDateRange(period.startDate, period.endDate)}${period.status === 'closed' ? ' · Selesai' : ''}`,
                    }))}
                />
                {selectedPeriod && selectedPeriod.startDate > today ? (
                  <p className="mt-2 text-xs text-muted-foreground">Saldo dompet periode ini dimulai dari Rp0. Saldo awal dapat dicatat untuk periode ini.</p>
                ) : null}
                {selectedPeriod && !periodEditable ? <p className="mt-2 text-xs text-muted-foreground">Periode lampau hanya dapat dilihat.</p> : null}
              </div>
            ) : null}
            {!loading && active && !periodAvailable ? (
              <div className="mt-4">
                <Alert title="Belum ada periode terbuka">
                  Atur periode terlebih dahulu sebelum melihat atau mengelola dompet.{' '}
                  {active.role === 'owner' ? <Link className="font-semibold underline" href="/settings/workspace/">Atur periode</Link> : 'Hubungi owner untuk mengatur periode.'}
                </Alert>
              </div>
            ) : null}
            {loading ? (
              <div className="mt-4"><LoadingState label="Memuat dompet..." /></div>
            ) : error ? (
              <div className="mt-4">
                <p role="alert" className="text-sm text-destructive">{error}</p>
                <Button className="mt-3" size="sm" variant="secondary" onClick={() => void loadAccounts()}>
                  Coba lagi
                </Button>
              </div>
            ) : periodAvailable && activeAccounts.length ? (
              <div className="mt-4 divide-y">
                {activeAccounts.map((account) => (
                  <div key={account.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-medium">{account.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {ACCOUNT_TYPES.find((item) => item.value === account.type)?.label ?? account.type}
                        {account.ownerLabel ? ` · ${account.ownerLabel}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="mr-1 font-semibold tabular-nums">{rupiah(account.balance)}</span>
                      {canManage ? (
                        <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${account.name}`} onClick={() => openEdit(account)}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                      {canManage ? (
                        <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label={`Arsipkan ${account.name}`} onClick={() => setArchiveTarget(account)}>
                          <Archive className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                      {canReconcile ? (
                        <Button type="button" size="icon" variant="ghost" aria-label={`Rekonsiliasi ${account.name}`} onClick={() => { setReconcileTarget(account); setObservedBalance(String(account.balance)); setReconcileReason(''); }}>
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : periodAvailable ? (
              <p className="mt-4 rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
                Belum ada dompet aktif.{canManage ? ' Tambahkan dompet untuk mulai mencatat.' : ' Minta owner menambahkan dompet.'}
              </p>
            ) : null}
          </Card>

          {periodAvailable && archivedAccounts.length ? (
            <Card>
              <h2 className="text-lg font-semibold">Dompet diarsipkan</h2>
              <div className="mt-3 divide-y">
                {archivedAccounts.map((account) => (
                  <div key={account.id} className="flex items-center justify-between gap-3 py-3 text-muted-foreground">
                    <div><p className="font-medium">{account.name}</p><p className="text-sm">{ACCOUNT_TYPES.find((item) => item.value === account.type)?.label ?? account.type} · Diarsipkan</p></div>
                    <span className="font-medium tabular-nums">{rupiah(account.balance)}</span>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>

        <Dialog open={formOpen} onClose={closeForm} title={editId ? 'Edit dompet' : 'Tambah dompet'}>
          <div className="flex flex-col gap-4">
            <Input label="Nama dompet" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Contoh: BCA utama" />
            <Select label="Jenis dompet" value={type} onValueChange={setType} options={ACCOUNT_TYPES} />
            <Input label="Label pemilik (opsional)" value={ownerLabel} maxLength={80} onChange={(event) => setOwnerLabel(event.target.value)} placeholder="Contoh: Dedi" />
            {!editId ? <Input label="Saldo awal" inputMode="numeric" value={rupiah(openingBalance)} onChange={(event) => setOpeningBalance(digits(event.target.value))} /> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={closeForm}>Batal</Button>
              <Button type="button" disabled={!name.trim() || saving} onClick={() => void saveAccount()}>
                {saving ? 'Menyimpan...' : 'Simpan dompet'}
              </Button>
            </div>
          </div>
        </Dialog>

        <Dialog open={Boolean(archiveTarget)} onClose={() => setArchiveTarget(null)} title="Hapus dompet?">
          <p className="text-sm text-muted-foreground">
            Dompet {archiveTarget?.name} akan diarsipkan. Histori transaksi tetap tersimpan, tetapi dompet tidak bisa dipakai untuk transaksi baru.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setArchiveTarget(null)}>Batal</Button>
            <Button type="button" variant="destructive" disabled={saving} onClick={() => void archiveAccount()}>
              {saving ? 'Mengarsipkan...' : 'Hapus dompet'}
            </Button>
          </div>
        </Dialog>

        <Dialog open={Boolean(reconcileTarget)} onClose={() => setReconcileTarget(null)} title="Atur saldo dompet">
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">Masukkan saldo yang terlihat saat ini. Selisih akan dicatat sebagai penyesuaian saldo.</p>
            <Input label="Saldo observasi" inputMode="numeric" value={rupiah(observedBalance)} onChange={(event) => setObservedBalance(signedDigits(event.target.value))} />
            <Input label="Alasan rekonsiliasi" value={reconcileReason} maxLength={500} onChange={(event) => setReconcileReason(event.target.value)} placeholder="Contoh: hasil cek saldo bank" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setReconcileTarget(null)}>Batal</Button>
              <Button type="button" disabled={!reconcileReason.trim() || reconciling} onClick={() => void reconcileAccount()}>
                {reconciling ? 'Menyimpan...' : 'Simpan rekonsiliasi'}
              </Button>
            </div>
          </div>
        </Dialog>
        {toast ? <Toast message={toast} tone="success" /> : null}
      </AppShell>
    </RequireAuth>
  );
}
