'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createPeriodService, type Period } from '@/features/period';
import { createBudgetService, type Budget } from '@/features/budget';
import { createTransactionService, type Transaction } from '@/features/transaction';
import { GuidedTour } from '@/features/onboarding';
import { useWorkspace } from '@/features/workspace';
import { AppShell, Button, Card, Dialog, formatDisplayDateRange, LoadingState, Select } from '@/shared';

function ReportsContent() {
  const params = useSearchParams();
  const { active } = useWorkspace();
  const { profile, session } = useAuth();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [periodId, setPeriodId] = useState(params.get('period') ?? '');
  const [budgetId, setBudgetId] = useState(params.get('budget') ?? '');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [pageCursor, setPageCursor] = useState<{ date: string; createdAt: string; id: string } | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Transaction | null>(null);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void createPeriodService(getSupabaseBrowserClient).list(active.id).then((rows) => {
      if (cancelled) return;
      setPeriods(rows);
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: active.timezone }).formatToParts(new Date());
      const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
      const today = `${values.year}-${values.month}-${values.day}`;
      const preferred = rows.find((period) => period.status === 'open' && period.startDate <= today && period.endDate >= today)
        ?? rows.find((period) => period.endDate < today)
        ?? rows[0];
      setPeriodId((current) => current || preferred?.id || '');
    }).catch(() => { if (!cancelled) setError('Daftar periode gagal dimuat.'); });
    return () => { cancelled = true; };
  }, [active]);
  useEffect(() => {
    if (!active || !periodId) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      createBudgetService(getSupabaseBrowserClient).overview(active.id, periodId),
      createTransactionService(getSupabaseBrowserClient).list(active.id, { periodId, budgetId: budgetId || undefined, limit: 100 }),
    ]).then(([overview, rows]) => {
      if (cancelled) return;
      setBudgets(overview.budgets);
      setTransactions(rows.filter((row) => row.type !== 'opening'));
      const last = rows.at(-1);
      setPageCursor(last ? { date: last.date, createdAt: last.createdAt, id: last.id } : null);
      setHasMore(rows.length === 100);
      setError(null);
    }).catch(() => { if (!cancelled) setError('Histori transaksi gagal dimuat.'); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [active, budgetId, periodId, refreshVersion]);
  async function loadOlderTransactions() {
    if (!active || !periodId || loadingMore || !hasMore || !pageCursor) return;
    setLoadingMore(true);
    try {
      const rows = await createTransactionService(getSupabaseBrowserClient).list(active.id, {
        periodId,
        budgetId: budgetId || undefined,
        limit: 100,
        beforeDate: pageCursor.date,
        beforeCreatedAt: pageCursor.createdAt,
        beforeTransactionId: pageCursor.id,
      });
      setTransactions((current) => [...current, ...rows.filter((row) => row.type !== 'opening')]);
      const last = rows.at(-1);
      setPageCursor(last ? { date: last.date, createdAt: last.createdAt, id: last.id } : null);
      setHasMore(rows.length === 100);
      setError(null);
    } catch {
      setError('Transaksi sebelumnya gagal dimuat. Coba lagi.');
    } finally {
      setLoadingMore(false);
    }
  }
  return <RequireAuth><AppShell title="Laporan" userLabel={profile?.displayName ?? session?.user.email}>
    <div className="mx-auto flex max-w-[800px] flex-col gap-4">
      <Card data-tour="reports-filter"><h2 className="text-lg font-semibold">Histori transaksi</h2><p className="mt-1 text-sm text-muted-foreground">Pilih periode dan, bila perlu, satu budget untuk menyaring riwayat.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><Select label="Periode" value={periodId} onValueChange={setPeriodId} placeholder="Pilih periode" options={periods.map((period) => ({ value: period.id, label: `${formatDisplayDateRange(period.startDate, period.endDate)}${period.status === 'closed' ? ' · selesai' : ''}` }))} /><Select label="Budget" value={budgetId} onValueChange={setBudgetId} placeholder="Semua budget" options={budgets.map((budget) => ({ value: budget.id, label: budget.name }))} /></div></Card>
      {error ? <Card><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="secondary" className="mt-3" onClick={() => setRefreshVersion((version) => version + 1)}>Coba lagi</Button></Card> : null}
      {loading ? <LoadingState label="Memuat histori..." /> : <Card data-tour="reports-history"><div className="divide-y">{transactions.map((transaction) => <button type="button" key={transaction.id} className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => { if (!active) return; void createTransactionService(getSupabaseBrowserClient).get(active.id, transaction.id).then(setDetail).catch(() => setError('Detail transaksi gagal dimuat.')); }}><span><span className="block font-medium">{transaction.type === 'income' ? 'Pemasukan' : transaction.type === 'expense' ? 'Pengeluaran' : transaction.type === 'reversal' ? 'Pembatalan' : transaction.type === 'adjustment' ? 'Penyesuaian saldo' : 'Transfer'}</span><span className="text-xs text-muted-foreground">{transaction.date}{transaction.splits.length ? ` · ${transaction.splits.map((split) => split.itemName ? `${split.itemName} · ${split.categoryName}` : split.categoryName).join(', ')}` : transaction.type === 'expense' ? ' · Tanpa budget' : ''}</span></span><strong className={`tabular-nums ${transaction.type === 'income' ? 'text-emerald-600' : transaction.type === 'expense' ? 'text-red-600' : ''}`}>{transaction.type === 'income' ? '+' : transaction.type === 'expense' ? '−' : ''}Rp {Math.abs(transaction.amount).toLocaleString('id-ID')}</strong></button>)}</div>{!transactions.length && !error ? <p className="py-4 text-sm text-muted-foreground">Tidak ada transaksi untuk filter ini.</p> : null}{hasMore ? <Button variant="secondary" className="mt-3 w-full" disabled={loadingMore} onClick={() => void loadOlderTransactions()}>{loadingMore ? 'Memuat...' : 'Muat transaksi sebelumnya'}</Button> : null}</Card>}
      {session?.user.id ? <GuidedTour page="reports" userId={session.user.id} ready={Boolean(periodId && !loading)} /> : null}
    </div>
    <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title="Detail transaksi">{detail ? <div className="flex flex-col gap-3 text-sm"><div className="flex justify-between"><span>{detail.type}</span><strong>Rp {detail.amount.toLocaleString('id-ID')}</strong></div><div className="flex justify-between"><span>Tanggal</span><span>{detail.date}</span></div>{detail.note ? <p>{detail.note}</p> : null}{detail.splits.map((split, index) => <div key={`${split.budgetId}-${split.categoryId}-${index}`} className="flex justify-between border-t pt-2"><span>{split.itemName ? `${split.itemName} · ${split.categoryName}` : split.categoryName}</span><span>Rp {split.amount.toLocaleString('id-ID')}</span></div>)}</div> : null}</Dialog>
  </AppShell></RequireAuth>;
}

export default function ReportsPage() {
  return <Suspense fallback={<LoadingState label="Memuat laporan..." />}><ReportsContent /></Suspense>;
}
