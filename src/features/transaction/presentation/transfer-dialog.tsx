'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { getSupabaseBrowserClient, listEncryptedOfflineRecords, notifyOfflineDraftsChanged, offlineSessionKey, putEncryptedOfflineRecord, registerDraftChecker } from '@/core';
import { type Account } from '@/features/account';
import { useAuth } from '@/features/auth';
import { useAppLock, usePwa } from '@/features/pwa';
import { Alert, Button, DatePicker, Dialog, Input, Select, Toast, formatDisplayDate } from '@/shared';
import { createTransactionService } from '../transaction-service';
import { humanizeTransferError } from '../transaction-errors';

interface TransferPayload {
  sourceAccountId: string;
  destinationAccountId: string;
  amount: string;
  date: string;
  note: string;
}

interface TransferDraft {
  draftId?: string;
  version: 1;
  key: string;
  payload: TransferPayload;
  pending: boolean;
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

function parseDraft(raw: string | null): TransferDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<TransferDraft>;
    const payload = value.payload as Partial<TransferPayload> | undefined;
    if (value.version !== 1 || typeof value.key !== 'string' || typeof value.pending !== 'boolean' || !payload) return null;
    if (typeof payload.sourceAccountId !== 'string' || typeof payload.destinationAccountId !== 'string' || !/^\d+$/.test(String(payload.amount)) || typeof payload.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date) || typeof payload.note !== 'string' || payload.note.length > 500) return null;
    return { version: 1, key: value.key, pending: value.pending, payload: { sourceAccountId: payload.sourceAccountId, destinationAccountId: payload.destinationAccountId, amount: String(payload.amount), date: payload.date, note: payload.note } };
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

export function TransferDialog({
  open,
  workspaceId,
  accounts,
  onClose,
  onSuccess,
}: {
  open: boolean;
  workspaceId: string;
  accounts: Account[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { session } = useAuth();
  const { online } = usePwa();
  const { offlineEncryptionKey } = useAppLock();
  const [cachedAccounts, setCachedAccounts] = useState<Account[]>([]);
  const activeAccounts = useMemo(() => (accounts.length ? accounts : cachedAccounts).filter((account) => !account.archivedAt), [accounts, cachedAccounts]);
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [amount, setAmount] = useState('0');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [pendingDraft, setPendingDraft] = useState<TransferDraft | null>(null);
  const [savedDrafts, setSavedDrafts] = useState<TransferDraft[]>([]);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [loadedDraftKey, setLoadedDraftKey] = useState<string | null>(null);
  const hasDraftRef = useRef(false);
  const userId = session?.user.id ?? null;
  const storageKey = userId ? offlineSessionKey(userId, workspaceId, 'transaction-draft:transfer') : null;
  const dirty = Boolean(sourceAccountId || destinationAccountId || BigInt(amount || '0') > 0n || note.trim());
  const canSaveDraft = Boolean(open && loadedDraftKey === storageKey && sourceAccountId && destinationAccountId && sourceAccountId !== destinationAccountId && BigInt(amount || '0') > 0n && !saving && (online || offlineEncryptionKey));

  useEffect(() => {
    if (!open || !storageKey) { setLoadedDraftKey(null); return; }
    setEditingDraftId(null);
    setPendingDraft(null);
    setSourceAccountId('');
    setDestinationAccountId('');
    setAmount('0');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setIdempotencyKey(crypto.randomUUID());
    setErrorToast(null);
    setSuccessToast(null);
  }, [open, storageKey]);

  useEffect(() => {
    if (!open || !storageKey) { setLoadedDraftKey(null); setSavedDrafts([]); setCachedAccounts([]); return; }
    if (!userId || !offlineEncryptionKey) { setSavedDrafts([]); setCachedAccounts([]); setLoadedDraftKey(storageKey); return; }
    let cancelled = false;
    void Promise.all([
      listEncryptedOfflineRecords<TransferDraft[]>(userId, workspaceId, 'transaction-draft', offlineEncryptionKey),
      listEncryptedOfflineRecords<unknown>(userId, workspaceId, 'transaction-options', offlineEncryptionKey),
    ]).then(async ([draftRecords, accountRecords]) => {
      if (cancelled) return;
      const queue = draftRecords.find((record) => record.id === 'transfer:queue')?.value ?? [];
      const valid = Array.isArray(queue) ? queue.flatMap((draft) => { const parsed = parseDraft(JSON.stringify(draft)); return parsed && typeof draft.draftId === 'string' ? [{ ...parsed, draftId: draft.draftId }] : []; }) : [];
      const legacyRaw = window.sessionStorage.getItem(storageKey);
      const legacyDraft = legacyRaw && legacyRaw !== '1' ? parseDraft(legacyRaw) : null;
      if (legacyDraft) {
        const migrated = { ...legacyDraft, draftId: crypto.randomUUID() };
        valid.push(migrated);
        await putEncryptedOfflineRecord(userId, workspaceId, 'transaction-draft', 'transfer:queue', valid, offlineEncryptionKey);
        notifyOfflineDraftsChanged();
      }
      if (valid.length) window.sessionStorage.setItem(storageKey, '1');
      else window.sessionStorage.removeItem(storageKey);
      const accountRecord = accountRecords.find((record) => record.id === 'transfer:accounts')?.value;
      const optionsRecord = accountRecords.find((record) => record.id === 'options')?.value as { accounts?: { id: string; name: string; type: string }[] } | undefined;
      const cached = (Array.isArray(accountRecord) ? accountRecord : optionsRecord?.accounts) ?? [];
      setCachedAccounts(cached.map((account) => ({ ...account, ownerLabel: null, balance: 0, version: 1, archivedAt: null })) as Account[]);
      setSavedDrafts(valid);
      setLoadedDraftKey(storageKey);
    }).catch(() => {
      if (!cancelled) { setSavedDrafts([]); setLoadedDraftKey(storageKey); }
    });
    return () => { cancelled = true; };
  }, [offlineEncryptionKey, open, storageKey, userId, workspaceId]);

  useEffect(() => {
    if (!online || !userId || !offlineEncryptionKey || !accounts.length) return;
    const safe = accounts.filter((account) => !account.archivedAt).map(({ id, name, type }) => ({ id, name, type }));
    void putEncryptedOfflineRecord(userId, workspaceId, 'transaction-options', 'transfer:accounts', safe, offlineEncryptionKey).catch(() => undefined);
  }, [accounts, offlineEncryptionKey, online, userId, workspaceId]);

  useEffect(() => {
    hasDraftRef.current = open && (dirty || Boolean(pendingDraft) || savedDrafts.length > 0);
  }, [dirty, open, pendingDraft, savedDrafts.length]);

  useEffect(() => registerDraftChecker(() => hasDraftRef.current), []);

  async function persistQueue(next: TransferDraft[]) {
    if (!userId || !offlineEncryptionKey) throw new Error('PIN diperlukan untuk draf offline terenkripsi.');
    await putEncryptedOfflineRecord(userId, workspaceId, 'transaction-draft', 'transfer:queue', next, offlineEncryptionKey);
    notifyOfflineDraftsChanged();
    setSavedDrafts(next);
    if (storageKey) {
      if (next.length) window.sessionStorage.setItem(storageKey, '1');
      else window.sessionStorage.removeItem(storageKey);
    }
  }

  function openSavedDraft(draft: TransferDraft) {
    setSourceAccountId(draft.payload.sourceAccountId);
    setDestinationAccountId(draft.payload.destinationAccountId);
    setAmount(draft.payload.amount);
    setDate(draft.payload.date);
    setNote(draft.payload.note);
    setIdempotencyKey(draft.key);
    setPendingDraft(draft.pending ? draft : null);
    setEditingDraftId(draft.draftId ?? null);
  }

  async function submit() {
    if (!userId || !storageKey) {
      setErrorToast('Workspace atau sesi pengguna belum siap.');
      return;
    }
    if (!pendingDraft && !canSaveDraft) {
      setErrorToast('Pilih rekening sumber, tujuan, dan nominal transfer yang valid.');
      return;
    }
    if (!online) {
      if (pendingDraft) {
        setErrorToast('Hasil kirim sebelumnya belum pasti. Sambungkan internet untuk mencoba ulang dengan kunci yang sama.');
        return;
      }
      const draftId = editingDraftId ?? crypto.randomUUID();
      const draft: TransferDraft = { draftId, version: 1, key: idempotencyKey, payload: { sourceAccountId, destinationAccountId, amount, date, note }, pending: false };
      try {
        await persistQueue([...savedDrafts.filter((item) => item.draftId !== draftId), draft]);
        setEditingDraftId(null);
        setPendingDraft(null);
        setSourceAccountId('');
        setDestinationAccountId('');
        setAmount('0');
        setDate(new Date().toISOString().slice(0, 10));
        setNote('');
        setIdempotencyKey(crypto.randomUUID());
        setErrorToast(null);
        setSuccessToast('Draf transfer terenkripsi tersimpan; saldo belum berubah');
      } catch {
        setErrorToast('Aktifkan PIN aplikasi dan pastikan penyimpanan perangkat tersedia untuk menyimpan draf terenkripsi.');
      }
      return;
    }
    const payload = pendingDraft?.payload ?? { sourceAccountId, destinationAccountId, amount, date, note };
    const key = pendingDraft?.key ?? idempotencyKey;
    const draftId = editingDraftId ?? crypto.randomUUID();
    const nextPending: TransferDraft = { draftId, version: 1, key, payload, pending: true };
    if (offlineEncryptionKey) {
      try { await persistQueue([...savedDrafts.filter((item) => item.draftId !== draftId), nextPending]); }
      catch { setErrorToast('Draf pengiriman tidak dapat diamankan. Transfer belum dikirim.'); return; }
    }
    setPendingDraft(nextPending);
    setSaving(true);
    setErrorToast(null);
    try {
      await createTransactionService(getSupabaseBrowserClient).transfer(workspaceId, { ...payload, key });
      if (offlineEncryptionKey) await persistQueue(savedDrafts.filter((item) => item.draftId !== draftId));
      setPendingDraft(null);
      setEditingDraftId(null);
      onSuccess();
      onClose();
    } catch (cause) {
      if (isDefinitePostRejection(cause)) {
        setPendingDraft(null);
        const nextKey = crypto.randomUUID();
        setIdempotencyKey(nextKey);
        if (offlineEncryptionKey) {
          const rejected: TransferDraft = { draftId, version: 1, key: nextKey, payload, pending: false };
          await persistQueue([...savedDrafts.filter((item) => item.draftId !== draftId), rejected]);
          setEditingDraftId(draftId);
        }
        setErrorToast(humanizeTransferError(cause));
      } else {
        setPendingDraft(nextPending);
        setEditingDraftId(draftId);
        setErrorToast('Hasil kirim belum pasti. Draf dikunci untuk dicoba ulang dengan kunci yang sama.');
      }
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!errorToast && !successToast) return;
    const timeout = window.setTimeout(() => {
      setErrorToast(null);
      setSuccessToast(null);
    }, 3500);
    return () => window.clearTimeout(timeout);
  }, [errorToast, successToast]);

  return (
    <>
      <Dialog open={open} onClose={onClose} title="Transfer antar rekening">
        {savedDrafts.length ? (
          <section className="mb-4 rounded-xl border p-3">
            <h2 className="text-sm font-semibold">Draf transfer tersimpan ({savedDrafts.length})</h2>
            <ul className="mt-2 flex flex-col gap-2">
              {savedDrafts.map((draft) => (
                <li key={draft.draftId} className="flex items-center gap-2">
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => openSavedDraft(draft)}>
                    {formatAmount(draft.payload.amount)} · {formatDisplayDate(draft.payload.date)}{draft.pending ? ' · Hasil belum pasti' : ''}
                  </button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void persistQueue(savedDrafts.filter((item) => item.draftId !== draft.draftId))}>Hapus</Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {pendingDraft ? (
          <div className="flex flex-col gap-4">
            <Alert title="Hasil pengiriman belum pasti">Draf dikunci agar percobaan ulang mengirim payload yang sama dengan kunci idempotensi yang sama. Tidak ada pengiriman otomatis.</Alert>
            <dl className="grid gap-2 rounded-xl border p-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Dari</dt><dd>{accounts.find((account) => account.id === pendingDraft.payload.sourceAccountId)?.name ?? 'Rekening tersimpan'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Ke</dt><dd>{accounts.find((account) => account.id === pendingDraft.payload.destinationAccountId)?.name ?? 'Rekening tersimpan'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Tanggal</dt><dd>{formatDisplayDate(pendingDraft.payload.date)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Nominal</dt><dd>{formatAmount(pendingDraft.payload.amount)}</dd></div>
            </dl>
            <Button type="button" disabled={!online || saving} onClick={() => void submit()}>{saving ? 'Mencoba mengirim...' : online ? 'Coba kirim ulang' : 'Menunggu koneksi'}</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {activeAccounts.length < 2 ? <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Minimal dua rekening aktif diperlukan untuk melakukan transfer.</p> : null}
            {!online && !offlineEncryptionKey ? <Alert title="PIN diperlukan untuk draf offline">Aktifkan PIN aplikasi saat online agar rekening dan draf dapat disimpan terenkripsi di perangkat.</Alert> : null}
            {!online && dirty ? <Alert title="Belum menjadi transaksi">Tekan “Simpan draf offline” untuk memasukkan transfer ke antrean terenkripsi. Saldo belum berubah.</Alert> : null}
            <Select label="Rekening sumber" value={sourceAccountId} onValueChange={setSourceAccountId} placeholder="Pilih rekening sumber" options={activeAccounts.map((account) => ({ value: account.id, label: account.name }))} />
            <Select label="Rekening tujuan" value={destinationAccountId} onValueChange={setDestinationAccountId} placeholder="Pilih rekening tujuan" options={activeAccounts.filter((account) => account.id !== sourceAccountId).map((account) => ({ value: account.id, label: account.name }))} />
            <Input label="Nominal transfer" inputMode="numeric" value={formatAmount(amount)} onChange={(event) => setAmount(cleanAmount(event.target.value))} />
            <DatePicker label="Tanggal transfer" value={date} onChange={setDate} />
            <Input label="Catatan (opsional)" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Contoh: pindah dana ke tabungan" />
            <Button disabled={pendingDraft ? !online || saving : !canSaveDraft} onClick={() => void submit()}>{saving ? 'Menyimpan...' : online ? 'Simpan transfer' : 'Simpan draf offline'}</Button>
          </div>
        )}
      </Dialog>
      {errorToast ? <Toast message={errorToast} /> : null}
      {successToast ? <Toast message={successToast} tone="success" /> : null}
    </>
  );
}
