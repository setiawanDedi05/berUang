'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Plus, ArrowDownToLine, ArrowUpFromLine, CalendarDays } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { Button, Card, Dialog, Input, LoadingState } from '@/shared';
import { createSavingsService, type SavingsEntry, type SavingsGoal } from '../savings-service';

const rupiah = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

function amountText(value: string | bigint) {
  try {
    return `Rp ${rupiah.format(typeof value === 'bigint' ? value : BigInt(value || '0'))}`;
  } catch {
    return 'Rp 0';
  }
}

function errorText(cause: unknown, fallback: string) {
  const message = cause instanceof Error ? cause.message : String(cause ?? '');
  if (message.includes('FORBIDDEN')) return 'Workspace ini tidak dapat mengubah tabungan.';
  if (message.includes('INSUFFICIENT_FUNDS')) return 'Dana tersedia tidak cukup untuk setoran ini.';
  if (message.includes('INSUFFICIENT_SAVINGS')) return 'Saldo target tabungan tidak cukup untuk penarikan ini.';
  if (message.includes('INVALID_PERIOD')) return 'Belum ada periode aktif untuk mencatat setoran atau penarikan.';
  if (message.includes('IDEMPOTENCY_CONFLICT')) return 'Permintaan berubah saat dicoba ulang. Muat ulang sebelum melanjutkan.';
  if (message.includes('INVALID_AMOUNT') || message.includes('INVALID_REQUEST')) return 'Periksa nama target dan nominal yang dimasukkan.';
  if (message.toLowerCase().includes('network') || message.toLowerCase().includes('fetch')) return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  return fallback;
}

export function SavingsView({ workspaceId, archivedAt }: { workspaceId: string; archivedAt: string | null }) {
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [entriesByGoal, setEntriesByGoal] = useState<Record<string, SavingsEntry[]>>({});
  const [expandedGoal, setExpandedGoal] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalName, setGoalName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [entryGoal, setEntryGoal] = useState<SavingsGoal | null>(null);
  const [entryKind, setEntryKind] = useState<'deposit' | 'withdraw'>('deposit');
  const [entryAmount, setEntryAmount] = useState('');
  const canEdit = !archivedAt;
  const requestSequence = useRef(0);
  const loadedWorkspace = useRef<string | null>(null);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (loadedWorkspace.current !== workspaceId) {
      loadedWorkspace.current = workspaceId;
      setGoals([]); setEntriesByGoal({}); setExpandedGoal(null); setError(null);
    }
    setLoading(true);
    try {
      const next = await createSavingsService(getSupabaseBrowserClient).list(workspaceId);
      if (requestId !== requestSequence.current) return;
      setGoals(next);
      setError(null);
      setEntriesByGoal((current) => Object.fromEntries(Object.entries(current).filter(([id]) => next.some((goal) => goal.id === id))));
    } catch (cause) {
      if (requestId === requestSequence.current) setError(errorText(cause, 'Target tabungan gagal dimuat.'));
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => { void load(); }, [load]);

  function openCreate() {
    setEditingGoal(null);
    setGoalName('');
    setTargetAmount('');
    setTargetDate('');
    setGoalDialogOpen(true);
  }

  function openEdit(goal: SavingsGoal) {
    setEditingGoal(goal);
    setGoalName(goal.name);
    setTargetAmount(goal.targetAmount);
    setTargetDate(goal.targetDate ?? '');
    setGoalDialogOpen(true);
  }

  async function saveGoal() {
    const cleanTarget = targetAmount.replace(/[^0-9]/g, '');
    if (!goalName.trim() || !cleanTarget || BigInt(cleanTarget) <= 0n) {
      setError('Isi nama target dan nominal tujuan yang lebih dari nol.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createSavingsService(getSupabaseBrowserClient).save(workspaceId, {
        id: editingGoal?.id,
        name: goalName.trim(),
        targetAmount: cleanTarget,
        targetDate: targetDate || null,
      });
      setGoalDialogOpen(false);
      setSuccess(editingGoal ? 'Target tabungan diperbarui.' : 'Target tabungan dibuat. Belum ada setoran yang dicatat.');
      await load();
    } catch (cause) {
      setError(errorText(cause, 'Target tabungan gagal disimpan.'));
    } finally {
      setSaving(false);
    }
  }

  function openEntry(goal: SavingsGoal, kind: 'deposit' | 'withdraw') {
    setEntryGoal(goal);
    setEntryKind(kind);
    setEntryAmount('');
  }

  async function submitEntry() {
    if (!entryGoal) return;
    const clean = entryAmount.replace(/[^0-9]/g, '');
    if (!clean || BigInt(clean) <= 0n) {
      setError('Nominal harus lebih dari nol.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const service = createSavingsService(getSupabaseBrowserClient);
      const key = crypto.randomUUID();
      if (entryKind === 'deposit') await service.deposit(workspaceId, entryGoal.id, clean, key);
      else await service.withdraw(workspaceId, entryGoal.id, clean, key);
      setEntryGoal(null);
      setSuccess(entryKind === 'deposit' ? 'Setoran berhasil dicatat.' : 'Penarikan berhasil dicatat.');
      await load();
      if (expandedGoal === entryGoal.id) {
        const entries = await service.entries(workspaceId, entryGoal.id);
        setEntriesByGoal((current) => ({ ...current, [entryGoal.id]: entries }));
      }
    } catch (cause) {
      setError(errorText(cause, entryKind === 'deposit' ? 'Setoran gagal dicatat.' : 'Penarikan gagal dicatat.'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleEntries(goalId: string) {
    if (expandedGoal === goalId) {
      setExpandedGoal(null);
      return;
    }
    setExpandedGoal(goalId);
    if (entriesByGoal[goalId]) return;
    try {
      const entries = await createSavingsService(getSupabaseBrowserClient).entries(workspaceId, goalId);
      setEntriesByGoal((current) => ({ ...current, [goalId]: entries }));
    } catch (cause) {
      setError(errorText(cause, 'Riwayat tabungan gagal dimuat.'));
    }
  }

  return (
    <section aria-labelledby="savings-heading" className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="savings-heading" className="text-lg font-semibold">Target tabungan</h2>
            <p className="mt-1 text-sm text-muted-foreground">Setoran memindahkan dana bebas ke target. Kas rekening tidak berubah.</p>
          </div>
          <Button type="button" disabled={!canEdit} onClick={openCreate}><Plus className="mr-2 h-4 w-4" aria-hidden="true" />Target baru</Button>
        </div>
      </Card>

      {error ? <Card><p role="alert" className="text-sm text-destructive">{error}</p></Card> : null}
      {success ? <Card><p role="status" className="text-sm">{success}</p></Card> : null}
      {loading ? <LoadingState label="Memuat target tabungan..." /> : null}
      {!loading && !goals.length ? <Card><h3 className="font-semibold">Belum ada target tabungan</h3><p className="mt-1 text-sm text-muted-foreground">Buat target dulu. Membuat target tidak mencatat setoran atau mengubah saldo.</p></Card> : null}

      {!loading ? goals.map((goal) => {
        const goalEntries = entriesByGoal[goal.id];
        let balance = 0n;
        let target = 1n;
        try { balance = BigInt(goal.balance); target = BigInt(goal.targetAmount); } catch { /* validated by RPC contract */ }
        const percent = Number((balance * 100n) / target);
        const reached = balance >= target;
        return (
          <Card key={goal.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-semibold">{goal.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{amountText(goal.balance)} dari {amountText(goal.targetAmount)}</p>
                {goal.targetDate ? <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />Target {new Date(`${goal.targetDate}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p> : null}
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Progres ${goal.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)}>
                  <div className={`h-full ${reached ? 'bg-foreground' : 'bg-[var(--brand)]'}`} style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{reached ? 'Target tercapai' : `${Math.max(0, Math.min(100, percent))}% terkumpul`}</p>
              </div>
              <Button type="button" size="icon" variant="ghost" disabled={!canEdit} aria-label={`Ubah target ${goal.name}`} onClick={() => openEdit(goal)}><Pencil className="h-4 w-4" aria-hidden="true" /></Button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!canEdit} onClick={() => openEntry(goal, 'deposit')}><ArrowDownToLine className="mr-2 h-4 w-4" aria-hidden="true" />Setor</Button>
              <Button type="button" size="sm" variant="secondary" disabled={!canEdit || balance <= 0n} onClick={() => openEntry(goal, 'withdraw')}><ArrowUpFromLine className="mr-2 h-4 w-4" aria-hidden="true" />Tarik</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => void toggleEntries(goal.id)} aria-expanded={expandedGoal === goal.id}>{expandedGoal === goal.id ? 'Tutup riwayat' : 'Riwayat'}</Button>
            </div>
            {expandedGoal === goal.id ? <div className="mt-4 border-t pt-3" aria-live="polite">
              <h4 className="text-sm font-semibold">Riwayat setoran dan penarikan</h4>
              {!goalEntries ? <LoadingState label="Memuat riwayat..." /> : goalEntries.length ? <ul className="mt-2 divide-y">{goalEntries.map((entry) => <li key={entry.id} className="flex justify-between gap-3 py-2 text-sm"><span>{new Date(`${entry.effectiveDate}T00:00:00`).toLocaleDateString('id-ID')}</span><span className="tabular-nums">{BigInt(entry.amountSigned) > 0n ? '+' : '−'}{amountText(BigInt(entry.amountSigned) < 0n ? -BigInt(entry.amountSigned) : BigInt(entry.amountSigned))}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Belum ada setoran atau penarikan.</p>}
            </div> : null}
          </Card>
        );
      }) : null}

      <Dialog open={goalDialogOpen} onClose={() => setGoalDialogOpen(false)} title={editingGoal ? 'Ubah target tabungan' : 'Buat target tabungan'}>
        <div className="flex flex-col gap-4">
          <Input label="Nama target" value={goalName} onChange={(event) => setGoalName(event.target.value)} maxLength={120} autoFocus />
          <Input label="Nominal tujuan" value={targetAmount} onChange={(event) => setTargetAmount(event.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" hint="Masukkan rupiah bulat. Target tidak membuat setoran otomatis." />
          <Input label="Tanggal target (opsional)" type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setGoalDialogOpen(false)}>Batal</Button><Button type="button" disabled={saving} onClick={() => void saveGoal()}>{saving ? 'Menyimpan...' : 'Simpan target'}</Button></div>
        </div>
      </Dialog>

      <Dialog open={Boolean(entryGoal)} onClose={() => setEntryGoal(null)} title={entryKind === 'deposit' ? 'Setor ke tabungan' : 'Tarik dari tabungan'}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{entryGoal?.name}. Kas rekening tidak berubah.</p>
          <Input label="Nominal" value={entryAmount} onChange={(event) => setEntryAmount(event.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" autoFocus />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setEntryGoal(null)}>Batal</Button><Button type="button" disabled={saving} onClick={() => void submitEntry()}>{saving ? 'Menyimpan...' : entryKind === 'deposit' ? 'Konfirmasi setoran' : 'Konfirmasi penarikan'}</Button></div>
        </div>
      </Dialog>
    </section>
  );
}
