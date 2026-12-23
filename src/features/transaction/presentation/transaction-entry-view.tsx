'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  AppShell,
  Button,
  Card,
  DatePicker,
  formatDisplayDate,
  Input,
  LoadingState,
  Select,
  Toast,
} from '@/shared';
import { Trash2 } from 'lucide-react';
import { getSupabaseBrowserClient, listEncryptedOfflineRecords, notifyOfflineDraftsChanged, offlineSessionKey, putEncryptedOfflineRecord, registerDraftChecker } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { GuidedTour } from '@/features/onboarding';
import { createAccountService, type Account } from '@/features/account';
import { createBudgetService, type Budget } from '@/features/budget';
import { createPeriodService } from '@/features/period';
import { useWorkspace } from '@/features/workspace';
import { usePwa } from '@/features/pwa';
import { useAppLock } from '@/features/pwa';
import { createTransactionService } from '../transaction-service';
import { humanizeTransactionError } from '../transaction-errors';

interface SplitDraft {
  itemName: string;
  budgetId: string;
  amount: string;
}

interface TransactionPayload {
  accountId: string;
  amount: string;
  date: string;
  note: string;
  splits: SplitDraft[];
}

interface TransactionDraft {
  version: 1;
  key: string;
  payload: TransactionPayload;
  pending: boolean;
}

interface SavedTransactionDraft extends TransactionDraft {
  draftId: string;
}

interface CachedTransactionOptions {
  period: { id: string; startDate: string; endDate: string };
  accounts: { id: string; name: string; type: string }[];
  budgets: { id: string; name: string }[];
}

const emptySplit = (): SplitDraft => ({ itemName: '', budgetId: '', amount: '0' });

function parseTransactionDraft(raw: string | null): TransactionDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<TransactionDraft>;
    const payload = value.payload as Partial<TransactionPayload> | undefined;
    if (value.version !== 1 || typeof value.key !== 'string' || value.key.length > 100 || typeof value.pending !== 'boolean') return null;
    if (!payload || typeof payload.accountId !== 'string' || !/^\d+$/.test(String(payload.amount)) || typeof payload.date !== 'string' || typeof payload.note !== 'string' || !Array.isArray(payload.splits) || payload.splits.length > 20) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.date) || payload.note.length > 500) return null;
    const splits = payload.splits.map((rawSplit) => {
      const split = rawSplit as Partial<SplitDraft>;
      if (typeof split.itemName !== 'string' || split.itemName.length > 120 || typeof split.budgetId !== 'string' || !/^\d+$/.test(String(split.amount))) throw new Error('invalid split');
      return { itemName: split.itemName, budgetId: split.budgetId, amount: String(split.amount) };
    });
    return { version: 1, key: value.key, pending: value.pending, payload: { accountId: payload.accountId, amount: String(payload.amount), date: payload.date, note: payload.note, splits } };
  } catch {
    return null;
  }
}

function parseCachedOptions(raw: string | null): CachedTransactionOptions | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<CachedTransactionOptions>;
    if (!value.period || typeof value.period.id !== 'string' || typeof value.period.startDate !== 'string' || typeof value.period.endDate !== 'string' || !Array.isArray(value.accounts) || !Array.isArray(value.budgets)) return null;
    const accounts = value.accounts.slice(0, 100).map((rawAccount) => {
      const account = rawAccount as { id?: unknown; name?: unknown; type?: unknown };
      if (typeof account.id !== 'string' || typeof account.name !== 'string' || typeof account.type !== 'string') throw new Error('invalid account');
      return { id: account.id, name: account.name, type: account.type };
    });
    const budgets = value.budgets.slice(0, 100).map((rawBudget) => {
      const budget = rawBudget as { id?: unknown; name?: unknown };
      if (typeof budget.id !== 'string' || typeof budget.name !== 'string') throw new Error('invalid budget');
      return { id: budget.id, name: budget.name };
    });
    return { period: value.period, accounts, budgets };
  } catch {
    return null;
  }
}

function isDefinitePostRejection(cause: unknown): boolean {
  if (!cause || typeof cause !== 'object') return false;
  const error = cause as { code?: unknown; status?: unknown };
  if (typeof error.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code)) return true;
  return typeof error.status === 'number' && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

function isNetworkFailure(cause: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const message = cause instanceof Error ? cause.message.toLowerCase() : String(cause ?? '').toLowerCase();
  return message.includes('network') || message.includes('fetch') || message.includes('timeout');
}

function cleanAmount(value: string): string {
  const digits = value.replace(/[^0-9]/g, '');
  return digits || '0';
}

function formatAmount(value: string): string {
  try {
    return `Rp ${BigInt(value || '0').toLocaleString('id-ID')}`;
  } catch {
    return 'Rp 0';
  }
}

function toBigInt(value: string): bigint {
  try {
    return BigInt(value || '0');
  } catch {
    return 0n;
  }
}

function splitTotal(splits: SplitDraft[]): bigint {
  return splits.reduce((total, split) => total + toBigInt(split.amount), 0n);
}

export function TransactionEntryView({ type }: { type: 'income' | 'expense' }) {
  const { profile, session } = useAuth();
  const { active } = useWorkspace();
  const { online } = usePwa();
  const { offlineEncryptionKey } = useAppLock();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [periodAvailable, setPeriodAvailable] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('0');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [splits, setSplits] = useState<SplitDraft[]>([emptySplit()]);
  const [saving, setSaving] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [transactionKey, setTransactionKey] = useState('');
  const [pendingDraft, setPendingDraft] = useState<TransactionDraft | null>(null);
  const [savedDrafts, setSavedDrafts] = useState<SavedTransactionDraft[]>([]);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [loadedDraftKey, setLoadedDraftKey] = useState<string | null>(null);
  const hasDraftRef = useRef(false);
  const dataRequestSequence = useRef(0);
  const loadedPeriodId = useRef<string | null>(null);
  const userId = session?.user.id ?? null;
  const draftStorageKey = active && userId ? offlineSessionKey(userId, active.id, `transaction-draft:${type}`) : null;

  const activeAccounts = useMemo(
    () => accounts.filter((account) => !account.archivedAt),
    [accounts],
  );
  const total = splitTotal(splits);
  const amountTotal = toBigInt(amount);
  const hasInvalidSplit = type === 'expense'
    ? splits.some((split) => !split.budgetId || !split.itemName.trim() || toBigInt(split.amount) <= 0)
    : false;
  const canSaveDraft = Boolean(
    active &&
      periodAvailable &&
      accountId &&
      amountTotal > 0n &&
      !saving &&
      (online || offlineEncryptionKey) &&
      Boolean(transactionKey) &&
      loadedDraftKey === draftStorageKey &&
      !hasInvalidSplit && (type === 'income' || total === amountTotal),
  );

  function resetForm() {
    setAccountId('');
    setAmount('0');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setSplits([emptySplit()]);
    setTransactionKey(crypto.randomUUID());
    setPendingDraft(null);
  }

  const loadData = useCallback(async (workspaceId: string, selectedDate: string, currentUserId: string) => {
    const requestId = ++dataRequestSequence.current;
    const cachedRecord = offlineEncryptionKey
      ? (await listEncryptedOfflineRecords<CachedTransactionOptions>(currentUserId, workspaceId, 'transaction-options', offlineEncryptionKey).catch(() => [])).find((record) => record.id === 'options')
      : undefined;
    let cached = cachedRecord ? parseCachedOptions(JSON.stringify(cachedRecord.value)) : null;
    if (!cached && offlineEncryptionKey) {
      const legacyKey = offlineSessionKey(currentUserId, workspaceId, 'transaction-options');
      const legacy = window.sessionStorage.getItem(legacyKey);
      if (legacy) {
        cached = parseCachedOptions(legacy);
        if (cached) {
          await putEncryptedOfflineRecord(currentUserId, workspaceId, 'transaction-options', 'options', cached, offlineEncryptionKey);
          window.sessionStorage.removeItem(legacyKey);
        }
      }
    }
    const applyCached = () => {
      if (!cached || selectedDate < cached.period.startDate || selectedDate > cached.period.endDate) return false;
      const nextAccounts: Account[] = cached.accounts.map((account) => ({ ...account, ownerLabel: null, balance: 0, version: 1, archivedAt: null }));
      const nextBudgets: Budget[] = cached.budgets.map((budget) => ({ ...budget, categoryId: null, categoryName: null, rolloverRule: 'carry', opening: 0, allocated: 0, spent: 0, balance: 0 }));
      if (requestId !== dataRequestSequence.current) return true;
      if (loadedPeriodId.current !== cached.period.id) setAccountId('');
      loadedPeriodId.current = cached.period.id;
      setAccounts(nextAccounts);
      setBudgets(nextBudgets);
      setPeriodAvailable(true);
      return true;
    };
    if (!online && applyCached()) return;
    try {
      const nextPeriods = await createPeriodService(getSupabaseBrowserClient).list(workspaceId);
      if (requestId !== dataRequestSequence.current) return;
      const selectedPeriod = nextPeriods.find((period) => period.status === 'open' && period.startDate <= selectedDate && period.endDate >= selectedDate);
      const [nextAccounts, nextOverview] = selectedPeriod
        ? await Promise.all([
            createAccountService(getSupabaseBrowserClient).list(workspaceId, selectedPeriod.id),
            createBudgetService(getSupabaseBrowserClient).overview(workspaceId, selectedPeriod.id),
          ])
        : [[], null];
      if (requestId !== dataRequestSequence.current) return;
      if (loadedPeriodId.current !== (selectedPeriod?.id ?? null)) setAccountId('');
      loadedPeriodId.current = selectedPeriod?.id ?? null;
      setAccounts(nextAccounts);
      setBudgets(nextOverview?.budgets ?? []);
      setPeriodAvailable(Boolean(selectedPeriod));
      if (selectedPeriod) {
        const safeOptions: CachedTransactionOptions = {
          period: { id: selectedPeriod.id, startDate: selectedPeriod.startDate, endDate: selectedPeriod.endDate },
          accounts: nextAccounts.filter((account) => !account.archivedAt).map(({ id, name, type: accountType }) => ({ id, name, type: accountType })),
          budgets: (nextOverview?.budgets ?? []).map(({ id, name }) => ({ id, name })),
        };
        if (offlineEncryptionKey) {
          await putEncryptedOfflineRecord(currentUserId, workspaceId, 'transaction-options', 'options', safeOptions, offlineEncryptionKey);
        }
      }
    } catch (cause) {
      if (isNetworkFailure(cause) && applyCached()) return;
      throw cause;
    }
  }, [offlineEncryptionKey, online]);

  useEffect(() => {
    if (!active) {
      dataRequestSequence.current += 1;
      loadedPeriodId.current = null;
      setAccounts([]);
      setBudgets([]);
      setPeriodAvailable(false);
      setDataLoading(false);
      return;
    }
    setAccounts([]);
    setBudgets([]);
    setDataLoading(true);
    if (!userId) { setDataLoading(false); return; }
    const request = loadData(active.id, date, userId);
    const requestId = dataRequestSequence.current;
    void request
      .catch(() => {
        if (requestId === dataRequestSequence.current) setError(online ? 'Data transaksi belum dapat dimuat.' : 'Data dompet dan budget belum tersimpan di perangkat. Sambungkan internet untuk memuatnya terlebih dahulu.');
      })
      .finally(() => {
        if (requestId === dataRequestSequence.current) setDataLoading(false);
      });
  }, [active, date, loadData, online, userId]);

  useEffect(() => {
    setEditingDraftId(null);
    setPendingDraft(null);
    if (!draftStorageKey) { setLoadedDraftKey(null); setSavedDrafts([]); return; }
    if (!offlineEncryptionKey || !userId || !active) {
      setLoadedDraftKey(draftStorageKey);
      setSavedDrafts([]);
      return;
    }
    let cancelled = false;
    void listEncryptedOfflineRecords<SavedTransactionDraft[]>(userId, active.id, 'transaction-draft', offlineEncryptionKey)
      .then(async (records) => {
        if (cancelled) return;
        const queue = records.find((record) => record.id === `${type}:queue`)?.value ?? [];
        const valid = Array.isArray(queue) ? queue.flatMap((item) => {
          if (!item || typeof item.draftId !== 'string') return [];
          const parsed = parseTransactionDraft(JSON.stringify(item));
          return parsed ? [{ ...parsed, draftId: item.draftId }] : [];
        }) : [];
        const legacyRaw = window.sessionStorage.getItem(draftStorageKey);
        const legacyDraft = legacyRaw && legacyRaw !== '1' ? parseTransactionDraft(legacyRaw) : null;
        if (legacyDraft) {
          const migrated = { ...legacyDraft, draftId: crypto.randomUUID() };
          valid.push(migrated);
          await putEncryptedOfflineRecord(userId, active.id, 'transaction-draft', `${type}:queue`, valid, offlineEncryptionKey);
          notifyOfflineDraftsChanged();
        }
        if (valid.length) window.sessionStorage.setItem(draftStorageKey, '1');
        else window.sessionStorage.removeItem(draftStorageKey);
        if (cancelled) return;
        setSavedDrafts(valid);
        setLoadedDraftKey(draftStorageKey);
      })
      .catch(() => {
        if (!cancelled) {
          setSavedDrafts([]);
          setLoadedDraftKey(draftStorageKey);
          setError('Draf offline terenkripsi tidak dapat dibuka. Buka aplikasi dengan PIN lalu coba lagi.');
        }
      });
    return () => { cancelled = true; };
  }, [active, draftStorageKey, offlineEncryptionKey, type, userId]);

  const persistDraftQueue = useCallback(async (next: SavedTransactionDraft[]) => {
    if (!userId || !active || !offlineEncryptionKey) throw new Error('Aktifkan PIN aplikasi untuk menyimpan draf offline terenkripsi.');
    await putEncryptedOfflineRecord(userId, active.id, 'transaction-draft', `${type}:queue`, next, offlineEncryptionKey);
    notifyOfflineDraftsChanged();
    setSavedDrafts(next);
    if (draftStorageKey) {
      if (next.length) window.sessionStorage.setItem(draftStorageKey, '1');
      else window.sessionStorage.removeItem(draftStorageKey);
    }
  }, [active, draftStorageKey, offlineEncryptionKey, type, userId]);

  function openSavedDraft(draft: SavedTransactionDraft) {
    setAccountId(draft.payload.accountId);
    setAmount(draft.payload.amount);
    setDate(draft.payload.date);
    setNote(draft.payload.note);
    setSplits(draft.payload.splits);
    setTransactionKey(draft.key);
    setPendingDraft(draft.pending ? draft : null);
    setEditingDraftId(draft.draftId);
  }

  async function removeSavedDraft(draftId: string) {
    await persistDraftQueue(savedDrafts.filter((draft) => draft.draftId !== draftId));
    if (editingDraftId === draftId) {
      setEditingDraftId(null);
      setPendingDraft(null);
      resetForm();
    }
  }

  /* The form is kept in memory until the user explicitly saves an offline draft. */
  useEffect(() => {
    if (!draftStorageKey) return;
    const today = new Date().toISOString().slice(0, 10);
    const query = new URLSearchParams(window.location.search);
    const reminderAmount = query.get('amount')?.replace(/[^0-9]/g, '') ?? '';
    const reminderName = query.get('note')?.slice(0, 120) ?? '';
    const reminderBudgetId = query.get('budget_id') ?? '';
    setAccountId('');
    setAmount(reminderAmount || '0');
    setDate(today);
    setNote('');
    setSplits(reminderName || reminderBudgetId || reminderAmount
      ? [{ itemName: reminderName, budgetId: reminderBudgetId, amount: reminderAmount || '0' }]
      : [emptySplit()]);
    setTransactionKey(crypto.randomUUID());
    setLoadedDraftKey(draftStorageKey);
    if (query.has('amount') || query.has('note') || query.has('budget_id')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
    }
  }, [draftStorageKey]);

  const draftPayload = useMemo<TransactionPayload>(() => ({ accountId, amount, date, note, splits }), [accountId, amount, date, note, splits]);
  const draftIsDirty = Boolean(accountId || amountTotal > 0n || note.trim() || splits.some((split) => split.itemName.trim() || split.budgetId || toBigInt(split.amount) > 0n));

  useEffect(() => {
    hasDraftRef.current = draftIsDirty || Boolean(pendingDraft) || savedDrafts.length > 0;
  }, [draftIsDirty, pendingDraft, savedDrafts.length]);

  useEffect(() => registerDraftChecker(() => hasDraftRef.current), []);

  useEffect(() => {
    if (!error && !success) return;
    const timer = window.setTimeout(() => {
      setError(null);
      setSuccess(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [error, success]);

  async function submit() {
    if (!active || !userId || !draftStorageKey) {
      setError('Workspace atau sesi pengguna belum siap.');
      return;
    }
    if (!pendingDraft && !canSaveDraft) {
      setError('Pastikan dompet dan nominal sudah lengkap.');
      return;
    }
    if (!online) {
      if (pendingDraft) {
        setError('Hasil kirim sebelumnya belum pasti. Sambungkan internet untuk mencoba ulang dengan kunci yang sama.');
        return;
      }
      try {
        if (!offlineEncryptionKey) throw new Error('PIN required');
        const draftId = editingDraftId ?? crypto.randomUUID();
        const nextDraft: SavedTransactionDraft = { draftId, version: 1, key: transactionKey, payload: draftPayload, pending: false };
        await persistDraftQueue([...savedDrafts.filter((draft) => draft.draftId !== draftId), nextDraft]);
        setEditingDraftId(null);
        setPendingDraft(null);
        resetForm();
        setError(null);
        setSuccess(true);
      } catch {
        setError('Aktifkan PIN aplikasi dan pastikan penyimpanan perangkat tersedia untuk menyimpan draf terenkripsi.');
      }
      return;
    }
    const payload = pendingDraft?.payload ?? draftPayload;
    const key = pendingDraft?.key ?? transactionKey;
    const draftId = editingDraftId ?? crypto.randomUUID();
    const nextPending: SavedTransactionDraft = { draftId, version: 1, key, payload, pending: true };
    if (offlineEncryptionKey) {
      try { await persistDraftQueue([...savedDrafts.filter((draft) => draft.draftId !== draftId), nextPending]); }
      catch { setError('Draf pengiriman tidak dapat diamankan. Transaksi belum dikirim.'); return; }
    }
    setPendingDraft(nextPending);
    setSaving(true);
    setError(null);
    const service = createTransactionService(getSupabaseBrowserClient);
    try {
      await service.post(active.id, {
        accountId: payload.accountId,
        type,
        amount: payload.amount,
        date: payload.date,
        key,
        note: payload.note,
        splits: type === 'income'
          ? []
          : payload.splits.map((split) => ({
              itemName: split.itemName.trim(),
              categoryId: null,
              budgetId: split.budgetId,
              amount: split.amount,
            })),
      });
      if (offlineEncryptionKey) {
        await persistDraftQueue(savedDrafts.filter((draft) => draft.draftId !== draftId));
      }
      setEditingDraftId(null);
      setPendingDraft(null);
      resetForm();
      setSuccess(true);
      void loadData(active.id, date, userId).catch(() => setError('Transaksi tersimpan. Ringkasan belum berhasil diperbarui.'));
    } catch (cause) {
      if (isDefinitePostRejection(cause)) {
        const nextKey = crypto.randomUUID();
        setPendingDraft(null);
        setTransactionKey(nextKey);
        if (offlineEncryptionKey) {
          const rejectedDraft: SavedTransactionDraft = { draftId, version: 1, key: nextKey, payload, pending: false };
          await persistDraftQueue([...savedDrafts.filter((draft) => draft.draftId !== draftId), rejectedDraft]);
          setEditingDraftId(draftId);
        }
        setError(humanizeTransactionError(cause));
      } else {
        setPendingDraft(nextPending);
        setEditingDraftId(draftId);
        setError('Hasil kirim belum pasti. Draf dikunci dan akan dicoba ulang dengan kunci yang sama.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <RequireAuth>
      <AppShell
        title={type === 'income' ? 'Catat pemasukan' : 'Catat pengeluaran'}
        userLabel={profile?.displayName ?? session?.user.email ?? 'Pengguna'}
      >
        <div
          className="relative mx-auto flex max-w-[520px] flex-col gap-6"
          aria-busy={dataLoading}
        >
          {dataLoading ? (
            <div className="absolute inset-0 z-20 flex items-start justify-center rounded-2xl bg-[var(--paper)]/90 p-6 backdrop-blur-[1px]">
              <LoadingState label={`Memuat workspace ${active?.name ?? ''}...`} />
            </div>
          ) : null}
          {savedDrafts.length ? (
            <Card>
              <h2 className="text-base font-semibold">Draf tersimpan ({savedDrafts.length})</h2>
              <p className="mt-1 text-sm text-muted-foreground">Draf terenkripsi di perangkat. Pilih untuk melanjutkan atau kirim setelah online.</p>
              <ul className="mt-3 flex flex-col gap-2">
                {savedDrafts.map((draft) => (
                  <li key={draft.draftId} className="flex items-center gap-2 rounded-xl border p-3">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openSavedDraft(draft)}>
                      <span className="block truncate text-sm font-medium">{formatAmount(draft.payload.amount)} · {formatDisplayDate(draft.payload.date)}</span>
                      <span className="block text-xs text-muted-foreground">{draft.pending ? 'Hasil kirim belum pasti' : draft.payload.note || 'Tanpa catatan'}</span>
                    </button>
                    <Button type="button" variant="ghost" size="sm" aria-label="Hapus draf" onClick={() => void removeSavedDraft(draft.draftId)}>Hapus</Button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Card>
            <h2 className="text-lg font-semibold">
              {type === 'income' ? 'Catat pemasukan' : 'Catat pengeluaran'}
            </h2>
            <div className="mt-4 flex flex-col gap-4">
              {!online && !offlineEncryptionKey ? <Alert title="PIN diperlukan untuk draf offline">Aktifkan PIN aplikasi saat online agar draf dapat disimpan terenkripsi di perangkat.</Alert> : null}
              {!online && draftIsDirty && !pendingDraft ? <Alert title="Belum menjadi transaksi">Tekan “Simpan draf offline” untuk menaruh isian ke antrean terenkripsi. Saldo belum berubah.</Alert> : null}
              {pendingDraft ? (
                <div className="flex flex-col gap-4">
                  <Alert title="Hasil pengiriman belum pasti">Draf dikunci agar percobaan ulang mengirim data yang sama dengan kunci idempotensi yang sama. Tidak ada pengiriman otomatis.</Alert>
                  <dl className="grid gap-2 rounded-xl border p-3 text-sm">
                    <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Dompet</dt><dd className="text-right">{accounts.find((item) => item.id === pendingDraft.payload.accountId)?.name ?? 'Dompet tersimpan'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Tanggal</dt><dd>{formatDisplayDate(pendingDraft.payload.date)}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Nominal</dt><dd>{formatAmount(pendingDraft.payload.amount)}</dd></div>
                    {pendingDraft.payload.splits.map((split, index) => <div key={`${pendingDraft.key}-${index}`} className="flex justify-between gap-3 border-t pt-2"><dt>{split.itemName || `Bagian ${index + 1}`}</dt><dd>{formatAmount(split.amount)}</dd></div>)}
                  </dl>
                  <Button type="button" disabled={!online || saving} onClick={() => void submit()}>{saving ? 'Mencoba mengirim...' : online ? 'Coba kirim ulang' : 'Menunggu koneksi'}</Button>
                </div>
              ) : <>
              {active && !dataLoading && activeAccounts.length === 0 ? (
                !online ? <Alert title="Referensi dompet belum tersimpan">Sambungkan internet saat PIN terbuka agar dompet dapat dicache terenkripsi untuk dipakai offline.</Alert> :
                <Alert title="Dompet belum tersedia">
                  Tambahkan dompet terlebih dahulu sebelum mencatat transaksi.{' '}
                  <Link
                    href="/accounts/"
                    className="font-semibold underline underline-offset-2"
                  >
                    Buka halaman dompet
                  </Link>
                </Alert>
              ) : null}
              {active && !dataLoading && !periodAvailable ? (
                !online ? <Alert title="Referensi offline belum tersedia">Sambungkan internet saat PIN terbuka untuk memuat periode dan budget sebelum offline.</Alert> :
                <Alert title="Periode belum diatur">
                  Atur periode terlebih dahulu sebelum mencatat transaksi.{' '}
                  <Link
                    href="/settings/workspace/"
                    className="font-semibold underline underline-offset-2"
                  >
                    Buka pengaturan workspace
                  </Link>
                </Alert>
              ) : null}
              <div data-tour="transaction-account">
                <Select
                  label={type === 'expense' ? 'Dompet pembayaran' : 'Dompet penerima'}
                  value={accountId}
                  onValueChange={setAccountId}
                  placeholder="Pilih dompet"
                  options={activeAccounts.map((item) => ({ value: item.id, label: item.name }))}
                />
              </div>
              {type === 'expense' ? (
                <p className="-mt-3 text-xs text-muted-foreground">
                  Saldo dompet pembayaran berkurang sebesar total transaksi. Budget pada pembagian
                  di bawah juga berkurang sesuai nominal bagiannya.
                </p>
              ) : null}
              <div data-tour="transaction-amount">
                <Input
                  label="Nominal transaksi"
                  inputMode="numeric"
                  value={formatAmount(amount)}
                  onChange={(event) => setAmount(cleanAmount(event.target.value))}
                />
              </div>
              <DatePicker label="Tanggal transaksi" value={date} onChange={setDate} />
              {type === 'expense' ? (
                <>
                  <h3 data-tour="transaction-budget" className="text-sm font-semibold">Pembagian budget</h3>
                  {splits.map((split, index) => (
                    <div key={index} className="rounded-xl border border-border/70 bg-muted/30 p-4">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h4 className="text-sm font-semibold">Bagian {index + 1}</h4>
                        {splits.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Hapus bagian ${index + 1}`}
                            className="border border-destructive/20 bg-destructive/5 text-destructive hover:bg-destructive/10"
                            onClick={() =>
                              setSplits((current) =>
                                current.filter((_, itemIndex) => itemIndex !== index),
                              )
                            }
                          >
                            <Trash2 aria-hidden="true" />
                            Hapus bagian
                          </Button>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-3">
                        <Input
                          label={`Nama barang ${index + 1}`}
                          value={split.itemName}
                          maxLength={120}
                          onChange={(event) => {
                            const itemName = event.target.value;
                            setSplits((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, itemName } : item,
                              ),
                            );
                          }}
                          placeholder="Contoh: beras 5 kg"
                        />
                        <Select
                          label={`Budget ${index + 1}`}
                          value={split.budgetId}
                          onValueChange={(value) =>
                            setSplits((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, budgetId: value } : item,
                              ),
                            )
                          }
                          placeholder={budgets.length ? 'Pilih budget' : 'Buat budget dahulu'}
                          options={budgets.map((item) => ({ value: item.id, label: item.name }))}
                        />
                        <Input
                          label="Nominal bagian"
                          inputMode="numeric"
                          value={formatAmount(split.amount)}
                          onChange={(event) => {
                            const nextAmount = cleanAmount(event.target.value);
                            setSplits((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, amount: nextAmount } : item,
                              ),
                            );
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Total pembagian</span>
                    <span className={total === amountTotal ? 'font-semibold' : 'font-semibold text-destructive'}>
                      {formatAmount(total.toString())}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setSplits((current) => [...current, emptySplit()])}
                  >
                    Tambah pembagian
                  </Button>
                </>
              ) : null}
              <Input
                label="Catatan (opsional)"
                value={note}
                maxLength={500}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Contoh: makan siang bersama"
              />
              <Button data-tour="transaction-save" disabled={pendingDraft ? !online || saving : !canSaveDraft} onClick={() => void submit()}>
                {saving ? 'Menyimpan...' : online ? 'Simpan transaksi' : 'Simpan draf offline'}
              </Button>
              </>}
            </div>
          </Card>

          {error ? (
            <Toast message={error} />
          ) : null}
          {success ? (
            <Toast message={online ? 'Transaksi berhasil disimpan' : 'Draf terenkripsi tersimpan; saldo belum berubah'} tone="success" />
          ) : null}
          {session?.user.id ? (
            <GuidedTour
              page={type}
              userId={session.user.id}
              ready={Boolean(active && periodAvailable && activeAccounts.length && !dataLoading && !pendingDraft)}
            />
          ) : null}

        </div>
      </AppShell>

    </RequireAuth>
  );
}
