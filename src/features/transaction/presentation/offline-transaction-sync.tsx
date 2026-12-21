'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getSupabaseBrowserClient,
  listEncryptedOfflineRecords,
  offlineDraftsChangedEventName,
  putEncryptedOfflineRecord,
  type OfflineRecord,
} from '@/core';
import { useAuth } from '@/features/auth';
import { useAppLock, usePwa } from '@/features/pwa';
import { useWorkspace } from '@/features/workspace';
import { Alert, Button, Dialog, Toast, formatDisplayDate } from '@/shared';
import { createTransactionService } from '../transaction-service';

interface TransactionPayload {
  accountId: string;
  amount: string;
  date: string;
  note: string;
  splits: { itemName: string; budgetId: string; amount: string }[];
}

interface TransferPayload {
  sourceAccountId: string;
  destinationAccountId: string;
  amount: string;
  date: string;
  note: string;
}

interface DraftBase {
  draftId: string;
  key: string;
  pending: boolean;
}

type SyncDraft =
  | (DraftBase & { kind: 'income' | 'expense'; payload: TransactionPayload })
  | (DraftBase & { kind: 'transfer'; payload: TransferPayload });

interface DraftQueueRecord {
  id: string;
  value: SyncDraft[];
}

function isDefiniteRejection(cause: unknown): boolean {
  if (!cause || typeof cause !== 'object') return false;
  const error = cause as { code?: unknown; status?: unknown };
  if (typeof error.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code)) return true;
  return typeof error.status === 'number' && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
}

function formatAmount(value: string): string {
  try { return `Rp ${BigInt(value || '0').toLocaleString('id-ID')}`; } catch { return 'Rp 0'; }
}

function parseDrafts(kind: DraftQueueRecord['id'], value: unknown): SyncDraft[] {
  if (!Array.isArray(value)) return [];
  const type = kind.split(':')[0];
  if (type !== 'income' && type !== 'expense' && type !== 'transfer') return [];
  const result: SyncDraft[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const payload = item.payload as Record<string, unknown> | null;
    if (typeof item.draftId !== 'string' || typeof item.key !== 'string' || typeof item.pending !== 'boolean' || !payload || typeof payload.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date) || typeof payload.amount !== 'string' || !/^\d+$/.test(payload.amount) || typeof payload.note !== 'string') continue;
    if (type === 'transfer') {
      if (typeof payload.sourceAccountId !== 'string' || typeof payload.destinationAccountId !== 'string') continue;
      result.push({ draftId: item.draftId, key: item.key, pending: item.pending, kind: 'transfer', payload: { sourceAccountId: payload.sourceAccountId, destinationAccountId: payload.destinationAccountId, amount: payload.amount, date: payload.date, note: payload.note } });
      continue;
    }
    if (typeof payload.accountId !== 'string' || !Array.isArray(payload.splits)) continue;
    const splits = payload.splits.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const split = entry as Record<string, unknown>;
      return typeof split.itemName === 'string' && typeof split.budgetId === 'string' && typeof split.amount === 'string' && /^\d+$/.test(split.amount)
        ? [{ itemName: split.itemName, budgetId: split.budgetId, amount: split.amount }]
        : [];
    });
    result.push({ draftId: item.draftId, key: item.key, pending: item.pending, kind: type, payload: { accountId: payload.accountId, amount: payload.amount, date: payload.date, note: payload.note, splits } });
  }
  return result;
}

export function OfflineTransactionSync() {
  const { session } = useAuth();
  const { active } = useWorkspace();
  const { online } = usePwa();
  const { offlineEncryptionKey } = useAppLock();
  const [drafts, setDrafts] = useState<SyncDraft[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<'success' | 'error'>('success');
  const userId = session?.user.id ?? null;

  const refresh = useCallback(async () => {
    if (!active || !userId || !offlineEncryptionKey) { setDrafts([]); return; }
    try {
      const [records, optionRecords] = await Promise.all([
        listEncryptedOfflineRecords<unknown>(userId, active.id, 'transaction-draft', offlineEncryptionKey),
        listEncryptedOfflineRecords<unknown>(userId, active.id, 'transaction-options', offlineEncryptionKey),
      ]);
      setDrafts(records.flatMap((record: OfflineRecord<unknown>) => parseDrafts(record.id, record.value)));
      const nextLabels: Record<string, string> = {};
      for (const record of optionRecords) {
        const value = record.value as { accounts?: { id: string; name: string }[]; budgets?: { id: string; name: string }[] } | { id: string; name: string }[];
        const entries = Array.isArray(value) ? value : [...(value.accounts ?? []), ...(value.budgets ?? [])];
        entries.forEach((entry) => { nextLabels[entry.id] = entry.name; });
      }
      setLabels(nextLabels);
    } catch {
      setDrafts([]);
      setMessageTone('error');
      setMessage('Draf offline terenkripsi tidak dapat dibuka. Buka kembali aplikasi dengan PIN.');
    }
  }, [active, offlineEncryptionKey, userId]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    window.addEventListener(offlineDraftsChangedEventName, refresh);
    return () => window.removeEventListener(offlineDraftsChangedEventName, refresh);
  }, [refresh]);

  const ordered = useMemo(() => [...drafts].sort((left, right) => left.payload.date.localeCompare(right.payload.date) || left.draftId.localeCompare(right.draftId)), [drafts]);

  async function syncAll() {
    if (!active || !userId || !offlineEncryptionKey || !online || !ordered.length) return;
    setSyncing(true);
    setMessage(null);
    const queues = new Map<string, SyncDraft[]>();
    for (const draft of ordered) {
      const queueId = `${draft.kind}:queue`;
      queues.set(queueId, [...(queues.get(queueId) ?? []), { ...draft, pending: true }]);
    }
    try {
      await Promise.all([...queues].map(([id, queue]) => putEncryptedOfflineRecord(userId, active.id, 'transaction-draft', id, queue, offlineEncryptionKey)));
      setDrafts(ordered.map((draft) => ({ ...draft, pending: true })));
      const service = createTransactionService(getSupabaseBrowserClient);
      let sent = 0;
      let failed = 0;
      for (const draft of ordered) {
        try {
          if (draft.kind === 'transfer') {
            await service.transfer(active.id, { ...draft.payload, key: draft.key });
          } else {
            await service.post(active.id, {
              accountId: draft.payload.accountId,
              type: draft.kind,
              amount: draft.payload.amount,
              date: draft.payload.date,
              key: draft.key,
              note: draft.payload.note,
              splits: draft.kind === 'income' ? [] : draft.payload.splits.map((split) => ({ itemName: split.itemName.trim(), categoryId: null, budgetId: split.budgetId, amount: split.amount })),
            });
          }
          queues.set(`${draft.kind}:queue`, (queues.get(`${draft.kind}:queue`) ?? []).filter((item) => item.draftId !== draft.draftId));
          sent += 1;
        } catch (cause) {
          const queueId = `${draft.kind}:queue`;
          const queue = queues.get(queueId) ?? [];
          queues.set(queueId, queue.map((item) => item.draftId === draft.draftId
            ? { ...item, pending: !isDefiniteRejection(cause), key: isDefiniteRejection(cause) ? crypto.randomUUID() : item.key }
            : item));
          failed += 1;
        }
        const current = queues.get(`${draft.kind}:queue`) ?? [];
        await putEncryptedOfflineRecord(userId, active.id, 'transaction-draft', `${draft.kind}:queue`, current, offlineEncryptionKey);
      }
      await refresh();
      setMessageTone(failed ? 'error' : 'success');
      setMessage(failed ? `${sent} terkirim, ${failed} tetap di antrean untuk ditinjau.` : `${sent} transaksi berhasil disinkronkan.`);
      if (!failed) setOpen(false);
    } catch {
      await refresh();
      setMessageTone('error');
      setMessage('Sinkronisasi terhenti. Draf yang belum terkirim tetap tersimpan di perangkat.');
    } finally {
      setSyncing(false);
    }
  }

  if (!active || !offlineEncryptionKey) return null;
  return (
    <>
      {drafts.length ? <>
        <div className="fixed bottom-20 right-4 z-40 sm:bottom-6">
          <Button type="button" disabled={!online || syncing} onClick={() => setOpen(true)}>
            {syncing ? 'Menyinkronkan...' : online ? `Sync draf (${drafts.length})` : `Draf menunggu koneksi (${drafts.length})`}
          </Button>
        </div>
        <Dialog open={open} onClose={() => { if (!syncing) setOpen(false); }} title={`Tinjau ${drafts.length} draf sebelum sync`}>
          <Alert title="Kirim manual dan berurutan">Server akan memvalidasi setiap transaksi. Draf yang ditolak tetap ada di antrean untuk diperbaiki.</Alert>
          <ul className="mt-4 max-h-[45vh] overflow-y-auto">
            {ordered.map((draft) => (
              <li key={`${draft.kind}:${draft.draftId}`} className="border-b py-3 text-sm">
                <div className="flex justify-between gap-3"><span className="font-medium">{draft.kind === 'expense' ? 'Pengeluaran' : draft.kind === 'income' ? 'Pemasukan' : 'Transfer'}</span><span>{formatAmount(draft.payload.amount)}</span></div>
                <div className="mt-1 text-xs text-muted-foreground">{formatDisplayDate(draft.payload.date)}{draft.pending ? ' · Hasil kirim sebelumnya belum pasti' : ''}</div>
                {draft.kind === 'transfer' ? <p className="mt-1 text-xs text-muted-foreground">{labels[draft.payload.sourceAccountId] ?? 'Rekening sumber'} → {labels[draft.payload.destinationAccountId] ?? 'Rekening tujuan'}</p> : <p className="mt-1 text-xs text-muted-foreground">{labels[draft.payload.accountId] ?? 'Rekening tersimpan'}</p>}
                {draft.payload.note ? <p className="mt-1 text-xs text-muted-foreground">{draft.payload.note}</p> : null}
                {draft.kind === 'expense' ? draft.payload.splits.map((split, index) => <p key={`${draft.draftId}-${index}`} className="mt-1 text-xs text-muted-foreground">{split.itemName || `Bagian ${index + 1}`} · {labels[split.budgetId] ?? 'Budget tersimpan'} · {formatAmount(split.amount)}</p>) : null}
              </li>
            ))}
          </ul>
          <Button className="mt-4 w-full" type="button" disabled={!online || syncing} onClick={() => void syncAll()}>{syncing ? 'Menyinkronkan...' : `Sync ${drafts.length} transaksi`}</Button>
        </Dialog>
      </> : null}
      {message ? <Toast message={message} tone={messageTone} /> : null}
    </>
  );
}
