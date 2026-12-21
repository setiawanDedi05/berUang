'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { getSupabaseBrowserClient, offlineSessionKey, registerDraftChecker } from '@/core';
import { type Account } from '@/features/account';
import { useAuth } from '@/features/auth';
import { usePwa } from '@/features/pwa';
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
  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archivedAt), [accounts]);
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
  const [loadedDraftKey, setLoadedDraftKey] = useState<string | null>(null);
  const hasDraftRef = useRef(false);
  const userId = session?.user.id ?? null;
  const storageKey = userId ? offlineSessionKey(userId, workspaceId, 'transaction-draft:transfer') : null;
  const dirty = Boolean(sourceAccountId || destinationAccountId || BigInt(amount || '0') > 0n || note.trim());
  const canSaveDraft = Boolean(open && loadedDraftKey === storageKey && sourceAccountId && destinationAccountId && sourceAccountId !== destinationAccountId && BigInt(amount || '0') > 0n && !saving);

  useEffect(() => {
    if (!open || !storageKey) { setLoadedDraftKey(null); return; }
    const saved = parseDraft(window.sessionStorage.getItem(storageKey));
    setSourceAccountId(saved?.payload.sourceAccountId ?? '');
    setDestinationAccountId(saved?.payload.destinationAccountId ?? '');
    setAmount(saved?.payload.amount ?? '0');
    setDate(saved?.payload.date ?? new Date().toISOString().slice(0, 10));
    setNote(saved?.payload.note ?? '');
    setIdempotencyKey(saved?.key ?? crypto.randomUUID());
    setPendingDraft(saved?.pending ? saved : null);
    setErrorToast(null);
    setSuccessToast(null);
    setLoadedDraftKey(storageKey);
  }, [open, storageKey]);

  useEffect(() => {
    hasDraftRef.current = open && (dirty || Boolean(pendingDraft));
  }, [dirty, open, pendingDraft]);

  useEffect(() => registerDraftChecker(() => hasDraftRef.current), []);

  useEffect(() => {
    if (!open || !storageKey || loadedDraftKey !== storageKey) return;
    if (!dirty && !pendingDraft) {
      window.sessionStorage.removeItem(storageKey);
      return;
    }
    const draft: TransferDraft = pendingDraft ?? {
      version: 1,
      key: idempotencyKey,
      pending: false,
      payload: { sourceAccountId, destinationAccountId, amount, date, note },
    };
    try { window.sessionStorage.setItem(storageKey, JSON.stringify(draft)); } catch { setErrorToast('Draf transfer tidak dapat disimpan di perangkat.'); }
  }, [amount, date, destinationAccountId, dirty, idempotencyKey, loadedDraftKey, note, open, pendingDraft, sourceAccountId, storageKey]);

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
      const draft: TransferDraft = { version: 1, key: idempotencyKey, payload: { sourceAccountId, destinationAccountId, amount, date, note }, pending: false };
      try {
        window.sessionStorage.setItem(storageKey, JSON.stringify(draft));
        setErrorToast(null);
        setSuccessToast('Draf transfer tersimpan; saldo belum berubah');
      } catch {
        setErrorToast('Draf transfer tidak dapat disimpan di perangkat. Ruang penyimpanan browser mungkin penuh.');
      }
      return;
    }
    const payload = pendingDraft?.payload ?? { sourceAccountId, destinationAccountId, amount, date, note };
    const key = pendingDraft?.key ?? idempotencyKey;
    if (!pendingDraft) {
      const nextPending: TransferDraft = { version: 1, key, payload, pending: true };
      try { window.sessionStorage.setItem(storageKey, JSON.stringify(nextPending)); } catch {
        setErrorToast('Draf pengiriman tidak dapat diamankan di perangkat. Coba lagi setelah penyimpanan browser tersedia.');
        return;
      }
      setPendingDraft(nextPending);
    }
    setSaving(true);
    setErrorToast(null);
    try {
      await createTransactionService(getSupabaseBrowserClient).transfer(workspaceId, { ...payload, key });
      window.sessionStorage.removeItem(storageKey);
      setPendingDraft(null);
      onSuccess();
      onClose();
    } catch (cause) {
      if (isDefinitePostRejection(cause)) {
        setPendingDraft(null);
        setIdempotencyKey(crypto.randomUUID());
        setErrorToast(humanizeTransferError(cause));
      } else {
        setPendingDraft({ version: 1, key, payload, pending: true });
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
            {!online && dirty ? <Alert title="Draf disimpan di perangkat">Transfer belum mengubah saldo. Periksa kembali lalu kirim secara manual setelah tersambung.</Alert> : null}
            <Select label="Rekening sumber" value={sourceAccountId} onValueChange={setSourceAccountId} placeholder="Pilih rekening sumber" options={activeAccounts.map((account) => ({ value: account.id, label: account.name }))} />
            <Select label="Rekening tujuan" value={destinationAccountId} onValueChange={setDestinationAccountId} placeholder="Pilih rekening tujuan" options={activeAccounts.filter((account) => account.id !== sourceAccountId).map((account) => ({ value: account.id, label: account.name }))} />
            <Input label="Nominal transfer" inputMode="numeric" value={formatAmount(amount)} onChange={(event) => setAmount(cleanAmount(event.target.value))} />
            <DatePicker label="Tanggal transfer" value={date} onChange={setDate} />
            <Input label="Catatan (opsional)" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Contoh: pindah dana ke tabungan" />
            <Button disabled={!canSaveDraft} onClick={() => void submit()}>{saving ? 'Menyimpan...' : online ? 'Simpan transfer' : 'Simpan draf offline'}</Button>
          </div>
        )}
      </Dialog>
      {errorToast ? <Toast message={errorToast} /> : null}
      {successToast ? <Toast message={successToast} tone="success" /> : null}
    </>
  );
}
