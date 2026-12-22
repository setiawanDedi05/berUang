'use client';

import { Pencil, Plus, ArrowRightLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Card, Dialog, Input, Select, Button, Toast } from '@/shared';
import { getSupabaseBrowserClient } from '@/core';
import { createBudgetService, type Budget, type BudgetOverview } from '../budget-service';

function formatRupiah(value: number | string): string {
  return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
}

function cleanAmount(value: string): string {
  return value.replace(/[^0-9]/g, '') || '0';
}

function humanizeBudgetError(cause: unknown, fallback: string): string {
  const message = cause instanceof Error ? cause.message : String(cause ?? '');
  if (message.includes('FORBIDDEN')) return 'Anda tidak memiliki izin untuk mengubah budget ini.';
  if (message.includes('DUPLICATE_BUDGET')) return 'Nama budget sudah digunakan di workspace ini.';
  if (message.includes('INSUFFICIENT_FUNDS')) return 'Dana tersedia tidak mencukupi untuk alokasi ini.';
  if (message.includes('INVALID_PERIOD')) return 'Periode aktif tidak tersedia. Muat ulang lalu coba lagi.';
  if (message.includes('INVALID_REQUEST')) return 'Data budget atau nominal tidak valid.';
  if (message.includes('network') || message.includes('fetch')) {
    return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  }
  return fallback;
}

export function BudgetSection({
  workspaceId,
  periodId,
  archivedAt,
  readOnly,
}: {
  workspaceId: string;
  periodId: string;
  archivedAt: string | null;
  readOnly: boolean;
}) {
  const [overview, setOverview] = useState<BudgetOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [budgetName, setBudgetName] = useState('');
  const [rolloverRule, setRolloverRule] = useState<'carry' | 'reset'>('carry');
  const [allocationBudget, setAllocationBudget] = useState<Budget | null>(null);
  const [allocationAmount, setAllocationAmount] = useState('0');
  const [transferOpen, setTransferOpen] = useState(false);
  const [sourceBudgetId, setSourceBudgetId] = useState('');
  const [destinationBudgetId, setDestinationBudgetId] = useState('');
  const [transferAmount, setTransferAmount] = useState('0');
  const canEdit = !archivedAt && !readOnly;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const nextOverview = await createBudgetService(getSupabaseBrowserClient).overview(workspaceId, periodId);
      setOverview(nextOverview);
      setError(null);
    } catch (cause) {
      setError(humanizeBudgetError(cause, 'Data budget gagal dimuat.'));
    } finally {
      setLoading(false);
    }
  }, [periodId, workspaceId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setAllocationBudget(null);
    setAllocationAmount('0');
    setTransferOpen(false);
    setSourceBudgetId('');
    setDestinationBudgetId('');
    setTransferAmount('0');
  }, [periodId]);

  useEffect(() => {
    if (!error && !success) return;
    const timer = window.setTimeout(() => {
      setError(null);
      setSuccess(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [error, success]);

  function closeBudgetDialog() {
    setBudgetDialogOpen(false);
    setEditingBudget(null);
    setBudgetName('');
    setRolloverRule('carry');
  }

  function openEditBudget(budget: Budget) {
    setEditingBudget(budget);
    setBudgetName(budget.name);
    setRolloverRule(budget.rolloverRule);
    setBudgetDialogOpen(true);
  }

  async function saveBudget() {
    if (!budgetName.trim()) {
      setError('Nama budget wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      await createBudgetService(getSupabaseBrowserClient).save(workspaceId, {
        id: editingBudget?.id,
        name: budgetName.trim(),
        rolloverRule,
      });
      closeBudgetDialog();
      await load();
      setSuccess('Budget berhasil disimpan.');
    } catch (cause) {
      setError(humanizeBudgetError(cause, 'Budget gagal disimpan.'));
    } finally {
      setSaving(false);
    }
  }

  async function allocate() {
    if (!allocationBudget || Number(cleanAmount(allocationAmount)) <= 0) return;
    setSaving(true);
    try {
      await createBudgetService(getSupabaseBrowserClient).allocate(workspaceId, {
        periodId,
        budgetId: allocationBudget.id,
        amount: cleanAmount(allocationAmount),
        key: crypto.randomUUID(),
      });
      setAllocationBudget(null);
      setAllocationAmount('0');
      await load();
      setSuccess('Dana berhasil dialokasikan.');
    } catch (cause) {
      setError(humanizeBudgetError(cause, 'Alokasi budget gagal.'));
    } finally {
      setSaving(false);
    }
  }

  async function transfer() {
    if (!sourceBudgetId || !destinationBudgetId || sourceBudgetId === destinationBudgetId) {
      setError('Pilih budget sumber dan tujuan yang berbeda.');
      return;
    }
    if (Number(cleanAmount(transferAmount)) <= 0) {
      setError('Nominal transfer harus lebih dari nol.');
      return;
    }
    setSaving(true);
    try {
      await createBudgetService(getSupabaseBrowserClient).transfer(workspaceId, {
        periodId,
        sourceBudgetId,
        destinationBudgetId,
        amount: cleanAmount(transferAmount),
        key: crypto.randomUUID(),
      });
      setTransferOpen(false);
      setTransferAmount('0');
      await load();
      setSuccess('Dana berhasil dipindahkan.');
    } catch (cause) {
      setError(humanizeBudgetError(cause, 'Transfer budget gagal.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card data-tour="budget-summary">
        <div data-tour="budget-actions" className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold">Budget</h2>
            <p className="mt-1 text-sm text-muted-foreground">Alokasikan dana aktual ke setiap envelope.</p>
          </div>
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setTransferOpen(true)}>
                <ArrowRightLeft aria-hidden="true" />
                Transfer
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  closeBudgetDialog();
                  setBudgetDialogOpen(true);
                }}
              >
                <Plus aria-hidden="true" />
                Tambah budget
              </Button>
            </div>
          ) : null}
        </div>
        {loading ? (
          <div className="mt-4 h-24 animate-pulse rounded-xl bg-muted" role="status" aria-label="Memuat budget" />
        ) : overview ? (
          <>
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Dana tersedia</p>
                <p className="mt-1 font-semibold">{formatRupiah(overview.available)}</p>
              </div>
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Belum dialokasikan</p>
                <p className="mt-1 font-semibold">{formatRupiah(overview.unallocated)}</p>
              </div>
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Defisit</p>
                <p className="mt-1 font-semibold text-destructive">{formatRupiah(overview.deficit)}</p>
              </div>
            </div>
            {overview.budgets.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">Belum ada budget.</p>
            ) : (
              <div className="mt-4 flex flex-col gap-2">
                {overview.budgets.map((budget) => (
                  <div key={budget.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/60 px-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{budget.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {budget.rolloverRule === 'carry' ? 'Bawa saldo' : 'Reset saldo'}
                      </p>
                    </div>
                    <p className={`font-semibold ${budget.balance < 0 ? 'text-destructive' : ''}`}>
                      {formatRupiah(budget.balance)}
                    </p>
                    {canEdit ? (
                      <div className="flex gap-1">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Edit budget ${budget.name}`} onClick={() => openEditBudget(budget)}>
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button type="button" variant="secondary" size="sm" onClick={() => setAllocationBudget(budget)}>
                          Alokasikan
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
        {readOnly ? <p className="mt-4 text-xs text-muted-foreground">Periode lampau hanya dapat dilihat.</p> : null}
      </Card>

      {error ? <Toast message={error} tone="error" /> : null}
      {success ? <Toast message={success} tone="success" /> : null}

      <Dialog open={budgetDialogOpen} onClose={closeBudgetDialog} title={editingBudget ? 'Edit budget' : 'Tambah budget'}>
        <div className="flex flex-col gap-4">
          <Input label="Nama budget" value={budgetName} onChange={(event) => setBudgetName(event.target.value)} placeholder="Contoh: Belanja bulanan" />
          <Select
            label="Saldo periode berikutnya"
            value={rolloverRule}
            onValueChange={(value) => setRolloverRule(value as 'carry' | 'reset')}
            options={[{ value: 'carry', label: 'Bawa saldo' }, { value: 'reset', label: 'Reset ke dana bebas' }]}
          />
          <Button type="button" disabled={saving} onClick={() => void saveBudget()} fullWidth>
            {saving ? 'Menyimpan...' : 'Simpan budget'}
          </Button>
        </div>
      </Dialog>

      <Dialog open={allocationBudget !== null} onClose={() => setAllocationBudget(null)} title={`Alokasikan ke ${allocationBudget?.name ?? 'budget'}`}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Dana tersedia: {formatRupiah(overview?.available ?? 0)}</p>
          <Input label="Nominal alokasi" inputMode="numeric" value={formatRupiah(allocationAmount)} onChange={(event) => setAllocationAmount(cleanAmount(event.target.value))} />
          <Button type="button" disabled={saving} onClick={() => void allocate()} fullWidth>
            {saving ? 'Menyimpan...' : 'Simpan alokasi'}
          </Button>
        </div>
      </Dialog>

      <Dialog open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer budget">
        <div className="flex flex-col gap-4">
          <Select label="Budget sumber" value={sourceBudgetId} onValueChange={setSourceBudgetId} options={(overview?.budgets ?? []).map((budget) => ({ value: budget.id, label: `${budget.name} · ${formatRupiah(budget.balance)}` }))} />
          <Select label="Budget tujuan" value={destinationBudgetId} onValueChange={setDestinationBudgetId} options={(overview?.budgets ?? []).map((budget) => ({ value: budget.id, label: budget.name }))} />
          <Input label="Nominal transfer" inputMode="numeric" value={formatRupiah(transferAmount)} onChange={(event) => setTransferAmount(cleanAmount(event.target.value))} />
          <Button type="button" disabled={saving} onClick={() => void transfer()} fullWidth>
            {saving ? 'Menyimpan...' : 'Simpan transfer'}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
