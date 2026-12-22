'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Eye, EyeOff, Plus, RefreshCw } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { useWorkspace } from '@/features/workspace';
import type { Account } from '@/features/account';

const accountTypeLabel: Record<string, string> = {
  cash: 'Tunai',
  bank: 'Rekening bank',
  e_wallet: 'E-wallet',
  credit: 'Kartu kredit',
};
import type { Budget } from '@/features/budget';
import { createPeriodService, type Period } from '@/features/period';
import { createTransactionService, TransferDialog, type Transaction } from '@/features/transaction';
import { AppShell, Button, Card, Dialog, formatDisplayDateRange, LoadingState, Toast } from '@/shared';
import { GuidedTour } from '@/features/onboarding';
import { createDashboardService, type DashboardSnapshot } from '../dashboard-service';

function idr(value: number): string {
  return `Rp ${Math.abs(value).toLocaleString('id-ID')}`;
}

function localDate(timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function transactionLabel(transaction: Transaction): string {
  if (transaction.type === 'income') return 'Pemasukan';
  if (transaction.type === 'expense') return 'Pengeluaran';
  if (transaction.type === 'transfer') return 'Transfer';
  if (transaction.type === 'adjustment') return 'Penyesuaian saldo';
  if (transaction.type === 'reversal') return 'Pembatalan';
  return 'Saldo awal';
}

export function DashboardView() {
  const { profile, session } = useAuth();
  const { active, loading: workspaceLoading, error: workspaceError } = useWorkspace();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [summary, setSummary] = useState<DashboardSnapshot | null>(null);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [detail, setDetail] = useState<Transaction | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const detailSequence = useRef(0);
  const reload = useCallback(async () => {
    if (!active) return;
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const nextPeriods = await createPeriodService(getSupabaseBrowserClient).list(active.id);
      if (requestId !== requestSequence.current) return;
      setPeriods(nextPeriods);
      const today = localDate(active.timezone);
      const period = nextPeriods.find((item) => item.status === 'open' && item.startDate <= today && item.endDate >= today);
      if (!period) {
        setSummary(null);
        setBudgets([]);
        setAccounts([]);
        setTransactions([]);
        return;
      }
      const next = await createDashboardService(getSupabaseBrowserClient).load(active.id, period.id);
      if (requestId !== requestSequence.current) return;
      setSummary(next.summary);
      setBudgets(next.budget.budgets);
      setAccounts(next.accounts.filter((item) => !item.archivedAt));
      setTransactions(next.transactions.filter((item) => item.status === 'active' && item.type !== 'opening'));
    } catch (cause) {
      if (requestId !== requestSequence.current) return;
      setError(cause instanceof Error && cause.message.includes('FORBIDDEN')
        ? 'Akses ruang keuangan sudah berubah. Muat ulang akun Anda.'
        : 'Ringkasan keuangan gagal dimuat. Periksa koneksi lalu coba lagi.');
      setSummary(null);
      setBudgets([]);
      setAccounts([]);
      setTransactions([]);
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [active]);
  useEffect(() => { void reload(); }, [reload, refreshVersion]);
  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setSuccess(null), 3000);
    return () => window.clearTimeout(timer);
  }, [success]);
  useEffect(() => {
    detailSequence.current += 1;
    setPeriods([]);
    setSummary(null);
    setBudgets([]);
    setAccounts([]);
    setTransactions([]);
    setDetail(null);
  }, [active?.id]);
  const currentPeriod = useMemo(() => {
    if (!active) return null;
    const today = localDate(active.timezone);
    return periods.find((item) => item.status === 'open' && item.startDate <= today && item.endDate >= today) ?? null;
  }, [active, periods]);
  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';
  const sortedBudgets = [...budgets].sort((a, b) => {
    const deficit = Number(a.balance < 0) - Number(b.balance < 0);
    if (deficit) return -deficit;
    const aBase = a.allocated + a.opening;
    const bBase = b.allocated + b.opening;
    return (bBase > 0 ? b.spent / bBase : b.balance < 0 ? 1 : 0) - (aBase > 0 ? a.spent / aBase : a.balance < 0 ? 1 : 0);
  }).slice(0, 4);
  const latest = transactions.slice(0, 5);
  function amountText(value: number) { return hidden ? '••••••' : idr(value); }
  const quickActions = [
    { label: 'Pemasukan', href: '/income/', icon: ArrowDownLeft },
    { label: 'Pengeluaran', href: '/transactions/', icon: ArrowUpRight },
    { label: 'Transfer', onClick: () => setTransferOpen(true), icon: ArrowRightLeft },
    { label: 'Alokasi budget', href: '/budget/', icon: Plus },
  ];
  return <RequireAuth><AppShell title="Beranda" userLabel={displayName}>
    <div className="mx-auto flex max-w-[1040px] flex-col gap-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm text-muted-foreground">Halo, {displayName}</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">{active?.name ?? 'Ruang keuangan'}</h2><p className="mt-1 text-sm text-muted-foreground">{currentPeriod ? formatDisplayDateRange(currentPeriod.startDate, currentPeriod.endDate) : 'Ringkasan keuangan keluarga'}</p></div>
        <Button variant="secondary" size="icon" aria-label={hidden ? 'Tampilkan nominal' : 'Sembunyikan nominal'} onClick={() => setHidden((value) => !value)}>{hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}</Button>
      </section>
      {workspaceLoading || loading ? <LoadingState label="Memuat ringkasan keuangan..." /> : null}
      {workspaceError || error ? <Card><p role="alert" className="text-sm text-destructive">{workspaceError ? 'Ruang keuangan gagal dimuat.' : error}</p><Button className="mt-3" variant="secondary" onClick={() => setRefreshVersion((v) => v + 1)}><RefreshCw aria-hidden="true" />Coba lagi</Button></Card> : null}
      {!workspaceLoading && active?.archivedAt ? <Card><h3 className="font-semibold">Ruang ini diarsipkan</h3><p className="mt-1 text-sm text-muted-foreground">Data tersedia untuk dilihat. Aksi pencatatan dinonaktifkan.</p></Card> : null}
      {!workspaceLoading && active && !active.archivedAt && !loading && !error && !currentPeriod ? <Card><h3 className="font-semibold">Belum ada periode aktif</h3><p className="mt-1 text-sm text-muted-foreground">Atur periode terlebih dahulu agar ringkasan dan pencatatan tersedia.</p>{active.role === 'owner' ? <Link className="mt-3 inline-flex text-sm font-medium underline" href="/settings/workspace/">Atur periode</Link> : <p className="mt-3 text-sm">Hubungi owner ruang untuk mengatur periode.</p>}</Card> : null}
      {summary && currentPeriod ? <>
        <Card data-tour="summary" className="overflow-hidden bg-foreground text-background">
          <p className="text-sm opacity-75">Total saldo kas</p><p className="mt-2 text-3xl font-semibold tabular-nums">{amountText(summary.cash)}</p>
          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-background/15 pt-4 sm:grid-cols-4">
            <div><p className="text-xs opacity-70">Pemasukan</p><p className="mt-1 font-semibold text-emerald-400">{hidden ? '••••••' : `+${idr(summary.income)}`}</p></div>
            <div><p className="text-xs opacity-70">Pengeluaran</p><p className="mt-1 font-semibold text-red-400">{hidden ? '••••••' : `−${idr(summary.expense)}`}</p></div>
            <div><p className="text-xs opacity-70">Belum dialokasikan</p><p className="mt-1 font-semibold">{hidden ? '••••••' : `${summary.unallocated < 0 ? '−' : ''}${idr(summary.unallocated)}`}</p></div>
            <div><p className="text-xs opacity-70">Defisit budget</p><p className="mt-1 font-semibold">{amountText(summary.deficit)}</p></div>
          </div>
        </Card>
        {!active?.archivedAt ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{quickActions.map((action) => { const Icon = action.icon; const className = 'flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border bg-card p-3 text-center text-sm font-medium transition-colors hover:bg-accent'; if ('onClick' in action) return <button key={action.label} type="button" onClick={action.onClick} className={className}><Icon className="h-5 w-5" aria-hidden="true" />{action.label}</button>; return <Link key={action.label} href={action.href} className={className}><Icon className="h-5 w-5" aria-hidden="true" />{action.label}</Link>; })}</div> : null}
        <Card>
          <div className="flex items-center justify-between"><h3 className="text-lg font-semibold">Budget</h3><Link className="text-sm font-medium underline" href="/budget/">Lihat semua</Link></div>
          {sortedBudgets.length ? <div className="mt-4 grid gap-4 sm:grid-cols-2">{sortedBudgets.map((budget) => { const base = Math.max(0, budget.allocated + budget.opening); const percent = base > 0 ? Math.max(0, Math.min(100, Math.round(budget.spent / base * 100))) : 0; return <Link key={budget.id} href={`/reports/?period=${currentPeriod.id}&budget=${budget.id}`} className="rounded-xl bg-muted/50 p-3 hover:bg-muted"><div className="flex justify-between gap-2"><span className="font-medium">{budget.name}</span><span className="text-sm tabular-nums">{budget.balance < 0 ? 'Defisit' : `${percent}%`}</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${budget.balance < 0 ? 'bg-destructive' : 'bg-foreground'}`} style={{ width: `${budget.balance < 0 ? 100 : percent}%` }} /></div><div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground"><span>{amountText(budget.spent)} dari {amountText(base)}</span><span>{budget.balance < 0 ? `Defisit ${amountText(budget.balance)}` : `Sisa ${amountText(budget.balance)}`}</span></div></Link>; })}</div> : <p className="mt-3 text-sm text-muted-foreground">Belum ada budget.{!active?.archivedAt ? <> <Link className="underline" href="/budget/">Buat budget</Link></> : ''}</p>}
        </Card>
        <Card>
          <div className="flex items-center justify-between"><h3 className="text-lg font-semibold">Dompet</h3><Link className="text-sm font-medium underline" href="/accounts/">Lihat semua</Link></div>
          {accounts.length ? <div className="mt-3 divide-y">{[...accounts].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 3).map((account) => <Link key={account.id} href="/accounts/" className="flex items-center justify-between gap-3 py-3"><span><span className="block font-medium">{account.name}</span><span className="text-xs text-muted-foreground">{accountTypeLabel[account.type] ?? account.type}</span></span><span className="font-semibold tabular-nums">{amountText(account.balance)}</span></Link>)}</div> : <p className="mt-3 text-sm text-muted-foreground">Belum ada dompet aktif.{!active?.archivedAt ? active?.role === 'owner' ? <> <Link className="underline" href="/accounts/">Tambah dompet</Link></> : ' Hubungi owner untuk menambahkan dompet.' : ''}</p>}
        </Card>
        <Card>
          <div className="flex items-center justify-between"><h3 className="text-lg font-semibold">Transaksi terbaru</h3><Link className="text-sm font-medium underline" href={`/reports/?period=${currentPeriod.id}`}>Lihat semua</Link></div>
          {latest.length ? <div className="mt-3 divide-y">{latest.map((item) => <button type="button" key={item.id} className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => { if (!active) return; const requestId = ++detailSequence.current; setDetailLoading(true); void createTransactionService(getSupabaseBrowserClient).get(active.id, item.id).then((result) => { if (requestId === detailSequence.current) setDetail(result); }).catch(() => { if (requestId === detailSequence.current) setError('Detail transaksi gagal dimuat.'); }).finally(() => { if (requestId === detailSequence.current) setDetailLoading(false); }); }}><span className="min-w-0"><span className={`block truncate font-medium ${item.type === 'income' ? 'text-emerald-600' : item.type === 'expense' ? 'text-red-600' : ''}`}>{transactionLabel(item)}{item.splits.length ? ` · ${item.splits.map((split) => split.itemName ? `${split.itemName} · ${split.categoryName}` : split.categoryName).slice(0, 2).join(', ')}` : ''}</span><span className="text-xs text-muted-foreground">{item.date}{item.memberId && active?.type === 'shared' ? ` · ${item.memberId === session?.user.id ? 'Anda' : item.memberName ?? 'Anggota'}` : ''}</span></span><span className={`shrink-0 font-semibold tabular-nums ${item.type === 'income' ? 'text-emerald-600' : item.type === 'expense' ? 'text-red-600' : ''}`}>{item.type === 'income' ? '+' : item.type === 'expense' ? '−' : ''}{amountText(item.amount)}</span></button>)}</div> : <p className="mt-3 text-sm text-muted-foreground">Belum ada transaksi periode ini.{!active?.archivedAt ? <> <Link className="underline" href="/transactions/">Catat transaksi</Link></> : ''}</p>}
        </Card>
      </> : null}
    </div>
    {error ? <Toast message={error} /> : null}
    <Dialog open={detailLoading || Boolean(detail)} onClose={() => { setDetail(null); setDetailLoading(false); }} title="Detail transaksi">
      {detailLoading ? <LoadingState label="Memuat detail transaksi..." /> : detail ? <div className="flex flex-col gap-3 text-sm"><div className="flex justify-between"><span>{transactionLabel(detail)}</span><strong>{detail.type === 'income' ? '+' : detail.type === 'expense' ? '−' : ''}{amountText(detail.amount)}</strong></div><div className="flex justify-between"><span>Tanggal</span><span>{detail.date}</span></div>{detail.note ? <p>{detail.note}</p> : null}{detail.splits.map((split, index) => <div key={`${split.budgetId}-${split.categoryId}-${index}`} className="flex justify-between border-t pt-2"><span>{split.itemName ? `${split.itemName} · ${split.categoryName}` : split.categoryName}</span><span>{amountText(split.amount)}</span></div>)}</div> : null}
    </Dialog>
    {active ? <TransferDialog open={transferOpen} workspaceId={active.id} accounts={accounts} onClose={() => setTransferOpen(false)} onSuccess={() => { setTransferOpen(false); setSuccess('Transfer berhasil'); void reload(); }} /> : null}
    {session?.user.id ? <GuidedTour page="home" userId={session.user.id} ready={Boolean(summary && currentPeriod)} /> : null}
    {success ? <Toast message={success} tone="success" /> : null}
  </AppShell></RequireAuth>;
}
