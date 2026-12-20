'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { Card, AppShell, DateRangePicker, Dialog, Input, LoadingState, Select, Button, Toast } from '@/shared';
import { getSupabaseBrowserClient } from '@/core';
import { createAccountService, type Account } from '@/features/account';
import { createPeriodService, type Period } from '@/features/period';
import { RequireAuth, useAuth } from '@/features/auth';
import { useWorkspace } from '@/features/workspace';
import { createTransactionService, TransferDialog, type Transaction } from '@/features/transaction';

export default function WorkspaceDetailPage() {
  return (
    <Suspense fallback={null}>
      <WorkspaceDetail />
    </Suspense>
  );
}
function WorkspaceDetail() {
  const params = useSearchParams();
  const workspaceId = params.get('id');
  const { profile, session } = useAuth();
  const {
    workspaces,
    active,
    select,
    members,
    membersLoading,
    createInvite,
    replaceInvite,
    leaveWorkspace,
    archiveWorkspace,
  } = useWorkspace();
  const workspace = workspaces.find((item) => item.id === workspaceId) ?? active;
  const formatRupiah = (value: string) => `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState('cash');
  const [amount, setAmount] = useState('0');
  const [ownerLabel, setOwnerLabel] = useState('');
  const [editAccountId, setEditAccountId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [accountActionError, setAccountActionError] = useState<string | null>(null);
  const [accountToArchive, setAccountToArchive] = useState<Account | null>(null);
  const [accountToReconcile, setAccountToReconcile] = useState<Account | null>(null);
  const [observedBalance, setObservedBalance] = useState('0');
  const [reconcileReason, setReconcileReason] = useState('');
  const [reconciling, setReconciling] = useState(false);
  const [periodLabel, setPeriodLabel] = useState<string | null>(null);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [periodFormOpen, setPeriodFormOpen] = useState(false);
  const [periodDetail, setPeriodDetail] = useState<Period | null>(null);
  const [periodStartDate, setPeriodStartDate] = useState('');
  const [periodEndDate, setPeriodEndDate] = useState('');
  const [periodSaving, setPeriodSaving] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionDetail, setTransactionDetail] = useState<Transaction | null>(null);
  const [transactionDetailLoading, setTransactionDetailLoading] = useState(false);
  const [transactionToReverse, setTransactionToReverse] = useState<Transaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);
  const [actionMenuOpen, setActionMenuOpen] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [workspaceAction, setWorkspaceAction] = useState<'leave' | 'archive' | null>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const activeAccounts = useMemo(
    () => accounts.filter((account) => !account.archivedAt),
    [accounts],
  );
  const visibleTransactions = useMemo(() => {
    const accountIds = new Set(activeAccounts.map((account) => account.id));
    return transactions.filter(
      (item) =>
        item.type !== 'opening' &&
        item.status === 'active' &&
        item.accountIds.some((accountId) => accountIds.has(accountId)),
    );
  }, [activeAccounts, transactions]);
  const transactionPageSize = 10;
  const transactionPageCount = Math.max(
    1,
    Math.ceil(visibleTransactions.length / transactionPageSize),
  );
  const paginatedTransactions = visibleTransactions.slice(
    (transactionPage - 1) * transactionPageSize,
    transactionPage * transactionPageSize,
  );

  function formatTransactionAmount(value: number): string {
    return `Rp ${value.toLocaleString('id-ID')}`;
  }

  function transactionAmountPrefix(transaction: Transaction): string {
    if (transaction.type === 'expense') return '-';
    if (transaction.type === 'income') return '+';
    if (transaction.type === 'adjustment' || transaction.type === 'reversal') {
      return transaction.signedAmount < 0 ? '-' : transaction.signedAmount > 0 ? '+' : '';
    }
    return '';
  }

  function transactionSplitLabel(transaction: Transaction): string {
    if (transaction.type === 'transfer') return 'Antar rekening';
    if (transaction.type === 'adjustment') return 'Rekonsiliasi saldo';
    if (!transaction.splits.length) return 'Tanpa kategori';
    const names = transaction.splits.map((split) => split.categoryName);
    return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
  }

  function transactionLabel(type: Transaction['type']): string {
    if (type === 'income') return 'Pemasukan';
    if (type === 'expense') return 'Pengeluaran';
    if (type === 'transfer') return 'Transfer';
    if (type === 'reversal') return 'Pembatalan';
    if (type === 'adjustment') return 'Penyesuaian saldo';
    return 'Saldo awal';
  }

  function transactionTitleTone(type: Transaction['type']): string {
    if (type === 'income') return 'text-emerald-600';
    if (type === 'expense') return 'text-red-600';
    if (type === 'transfer') return 'text-sky-600';
    if (type === 'reversal') return 'text-slate-600';
    if (type === 'adjustment') return 'text-amber-600';
    return 'text-foreground';
  }

  function transactionAmountTone(transaction: Transaction): string {
    if (transaction.type === 'adjustment' || transaction.type === 'reversal') {
      return transaction.signedAmount < 0 ? 'text-red-600' : 'text-emerald-600';
    }
    return transactionTitleTone(transaction.type);
  }

  function humanizeError(cause: unknown, fallback: string) {
    const message = cause instanceof Error ? cause.message : String(cause ?? '');
    if (message.includes('FORBIDDEN')) return 'Anda tidak memiliki izin untuk melakukan aksi ini.';
    if (message.includes('INVALID_REQUEST'))
      return 'Data rekening tidak valid atau rekening sudah tidak tersedia.';
    if (message.includes('PERIOD_OVERLAP'))
      return 'Rentang periode bertabrakan dengan periode yang sudah ada. Pilih tanggal lain.';
    if (message.includes('PERIOD_ACTIVE'))
      return 'Periode saat ini belum berakhir. Atur periode baru setelah tanggal selesai terlewati.';
    if (message.includes('STALE_VERSION'))
      return 'Data sudah berubah. Muat ulang halaman lalu coba lagi.';
    if (message.includes('network') || message.includes('fetch'))
      return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
    return fallback;
  }

  function humanizeWorkspaceError(cause: unknown): string {
    const message = cause instanceof Error ? cause.message : String(cause ?? '');
    if (message.includes('OWNER_REQUIRED'))
      return 'Alihkan kepemilikan ke anggota lain sebelum keluar dari workspace.';
    if (message.includes('FORBIDDEN')) return 'Anda tidak memiliki izin untuk melakukan aksi ini.';
    if (message.includes('INVALID_REQUEST'))
      return 'Aksi tidak dapat dilakukan pada workspace ini.';
    return 'Aksi workspace gagal. Coba lagi beberapa saat kemudian.';
  }

  function localDateInTimezone(timezone: string): string {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }

  useEffect(() => {
    if (!errorToast) return;
    const timeout = window.setTimeout(() => setErrorToast(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [errorToast]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!actionMenuRef.current?.contains(event.target as Node)) setActionMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  useEffect(() => {
    if (workspace && workspace.id !== active?.id) void select(workspace.id);
  }, [active?.id, select, workspace]);

  useEffect(() => {
    if (!workspace?.id) return;
    setAccountsLoading(true);
    setAccountsError(null);
    void createAccountService(getSupabaseBrowserClient)
      .list(workspace.id)
      .then(setAccounts)
      .catch((cause) => {
        setAccountsError('Rekening gagal dimuat.');
        setErrorToast(humanizeError(cause, 'Rekening gagal dimuat.'));
      })
      .finally(() => setAccountsLoading(false));
  }, [workspace?.id]);

  useEffect(() => {
    if (!workspace?.id) {
      setTransactions([]);
      setTransactionPage(1);
      setTransactionsLoading(false);
      return;
    }
    setTransactions([]);
    setTransactionPage(1);
    setTransactionDetail(null);
    setTransactionsLoading(true);
    void createTransactionService(getSupabaseBrowserClient)
      .list(workspace.id)
      .then(setTransactions)
      .catch((cause) => setErrorToast(humanizeError(cause, 'Histori transaksi gagal dimuat.')))
      .finally(() => setTransactionsLoading(false));
  }, [workspace?.id]);

  useEffect(() => {
    if (!workspace?.id) return;
    setPeriodLabel(null);
    setPeriods([]);
    setPeriodStartDate('');
    setPeriodEndDate('');
    void createPeriodService(getSupabaseBrowserClient)
      .list(workspace.id)
      .then((periods) => {
        setPeriods(periods);
        const today = localDateInTimezone(workspace.timezone);
        const current = periods.find(
          (period) =>
            period.status === 'open' &&
            period.startDate <= today &&
            period.endDate >= today,
        );
        if (current) {
          setPeriodLabel(`${current.startDate} – ${current.endDate}`);
          setPeriodStartDate(current.startDate);
          setPeriodEndDate(current.endDate);
        }
      })
      .catch((cause) => setErrorToast(humanizeError(cause, 'Periode gagal dimuat.')));
  }, [workspace?.id, workspace?.timezone]);

  function closeAccountForm() {
    setShowCreate(false);
    setEditAccountId(null);
    setName('');
    setOwnerLabel('');
    setType('cash');
    setAmount('0');
  }

  function reloadAccounts() {
    if (!workspace?.id) return Promise.resolve();
    return createAccountService(getSupabaseBrowserClient).list(workspace.id).then(setAccounts);
  }

  function reloadTransactions() {
    if (!workspace?.id) return Promise.resolve();
    return createTransactionService(getSupabaseBrowserClient)
      .list(workspace.id)
      .then((nextTransactions) => {
        setTransactions(nextTransactions);
        setTransactionPage(1);
      });
  }

  function reloadPeriods() {
    if (!workspace?.id) return Promise.resolve();
    return createPeriodService(getSupabaseBrowserClient)
      .list(workspace.id)
      .then((nextPeriods) => {
        setPeriods(nextPeriods);
        const today = localDateInTimezone(workspace.timezone);
        const current = nextPeriods.find(
          (period) =>
            period.status === 'open' &&
            period.startDate <= today &&
            period.endDate >= today,
        );
        setPeriodLabel(current ? `${current.startDate} – ${current.endDate}` : null);
      });
  }

  const latestPeriod = periods[0] ?? null;
  const periodDisplayLabel = periodLabel ?? (latestPeriod
    ? `${latestPeriod.startDate} – ${latestPeriod.endDate}`
    : null);
  const periodToday = workspace ? localDateInTimezone(workspace.timezone) : null;

  return (
    <RequireAuth>
      <AppShell
        title={workspace?.name ?? 'Detail workspace'}
        userLabel={profile?.displayName ?? session?.user.email ?? 'Pengguna'}
      >
        <div className="mx-auto flex max-w-[520px] flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/onboarding/"
              className="text-[13px] font-medium text-[var(--sub)] hover:text-[var(--ink)]"
            >
              ← Kembali ke workspace
            </Link>
            {workspace && !workspace.archivedAt ? (
              <div ref={actionMenuRef} className="relative order-3 ml-auto">
                <Button
                  type="button"
                  aria-label="Aksi workspace"
                  aria-expanded={actionMenuOpen}
                  variant="secondary"
                  size="icon"
                  onClick={() => setActionMenuOpen((open) => !open)}
                >
                  <MoreVertical className="h-5 w-5" aria-hidden="true" />
                </Button>
                {actionMenuOpen ? (
                  <div className="absolute right-0 top-12 z-20 flex min-w-[210px] flex-col gap-1 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-2 shadow-lg">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="justify-start"
                      onClick={() => {
                        setActionMenuOpen(false);
                        setTransferDialogOpen(true);
                      }}
                    >
                      Transfer antar rekening
                    </Button>
                    {workspace.type === 'shared' && workspace.role === 'owner' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="justify-start"
                        onClick={() => {
                          setActionMenuOpen(false);
                          setInviteError(null);
                          setCreatingInvite(true);
                          void createInvite()
                            .then((token) =>
                              setInviteLink(
                                `${window.location.origin}/join/?token=${encodeURIComponent(token)}`,
                              ),
                            )
                            .catch((cause) =>
                              setInviteError(humanizeWorkspaceError(cause)),
                            )
                            .finally(() => setCreatingInvite(false));
                        }}
                      >
                        {creatingInvite ? 'Membuat tautan...' : 'Buat tautan undangan'}
                      </Button>
                    ) : null}
                    {workspace.type === 'shared' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="justify-start text-destructive"
                        onClick={() => {
                          setActionMenuOpen(false);
                          setWorkspaceAction('leave');
                        }}
                      >
                        Keluar workspace
                      </Button>
                    ) : null}
                    {workspace.role === 'owner' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="justify-start text-destructive"
                        onClick={() => {
                          setActionMenuOpen(false);
                          setWorkspaceAction('archive');
                        }}
                      >
                        Arsipkan workspace
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          {workspace ? (
            <Card className="flex items-center gap-3 rounded-[16px] border border-[var(--line)] bg-[var(--paper)] px-4 py-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--soft)]">
                <CalendarDays className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[12px] text-[var(--sub)]">
                  {periodLabel ? 'Periode aktif' : latestPeriod ? 'Periode tersimpan' : 'Periode workspace'}
                </p>
                <p className="text-[14px] font-semibold">{periodDisplayLabel ?? 'Belum diatur'}</p>
              </div>
              {workspace?.role === 'owner' && !workspace.archivedAt && !periodLabel ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  onClick={() => {
                    setPeriodFormOpen(true);
                  }}
                >
                  Atur periode
                </Button>
              ) : null}
            </Card>
          ) : null}
          {periodLabel ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[18px] font-semibold">Rekening</h2>
              {accounts.length > 0 && workspace?.role === 'owner' && !workspace.archivedAt ? (
                <Button type="button" onClick={() => setShowCreate(true)} size="sm">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Tambah rekening
                </Button>
              ) : null}
            </div>
            {accountsLoading ? (
              <div
                className="mt-3 h-16 animate-pulse rounded-[12px] bg-[var(--soft)]"
                role="status"
                aria-label="Memuat rekening"
              />
            ) : accountsError ? (
              <p role="alert" className="mt-3 text-[13px] text-destructive">
                {accountsError}
              </p>
            ) : accounts.length === 0 ? (
              <div className="mt-4 rounded-[12px] border border-dashed border-[var(--field)] p-4 text-center">
                <p className="text-[14px] text-[var(--sub)]">Belum ada rekening.</p>
                {!workspace?.archivedAt ? (
                  <Button
                    type="button"
                    disabled={workspace?.role !== 'owner'}
                    onClick={() => setShowCreate(true)}
                    size="sm"
                    className="mt-3"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Tambah rekening pertama
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {accounts.map((account) => (
                  <div
                    key={account.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2 [overflow-wrap:anywhere]"
                  >
                    <div>
                      <p className="font-medium">{account.name}</p>
                      <p className="text-[12px] text-[var(--sub)]">
                        {account.type}
                        {account.ownerLabel ? ` · ${account.ownerLabel}` : ''}
                      </p>
                    </div>
                    <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
                      <p className="mr-1 text-sm font-medium">
                        Rp {account.balance.toLocaleString('id-ID')}
                      </p>
                      {!workspace?.archivedAt ? (
                        <Button
                          type="button"
                          aria-label={`Edit label pemilik ${account.name}`}
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setEditAccountId(account.id);
                            setName(account.name);
                            setType(account.type);
                            setOwnerLabel(account.ownerLabel ?? '');
                            setAmount(String(account.balance));
                            setShowCreate(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                      {!account.archivedAt && workspace?.role === 'owner' && !workspace.archivedAt ? (
                        <Button
                          type="button"
                          aria-label={`Hapus rekening ${account.name}`}
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => {
                            setAccountActionError(null);
                            setAccountToArchive(account);
                          }}
                        >
                          <Archive className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                      {!account.archivedAt && !workspace?.archivedAt ? (
                        <Button
                          type="button"
                          aria-label={`Rekonsiliasi ${account.name}`}
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setAccountToReconcile(account);
                            setObservedBalance(String(account.balance));
                            setReconcileReason('');
                          }}
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {accountActionError ? (
              <p role="alert" className="mt-3 text-[13px] text-destructive">
                {accountActionError}
              </p>
            ) : null}
          </Card>
          ) : null}
          {!periodLabel ? (
            <Card>
              <h2 className="text-[18px] font-semibold">Workspace belum siap digunakan</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Atur periode terlebih dahulu untuk mulai melihat rekening, histori transaksi, dan anggota workspace.
              </p>
            </Card>
          ) : null}
          {periodLabel ? (
          <Card>
            <h2 className="text-[18px] font-semibold">Histori transaksi</h2>
            {transactionsLoading ? (
              <div className="mt-4">
                <LoadingState label="Memuat histori transaksi..." />
              </div>
            ) : !visibleTransactions.length ? (
              <p className="mt-3 text-sm text-muted-foreground">Belum ada transaksi.</p>
            ) : (
              <div className="mt-3 flex flex-col gap-1">
                {paginatedTransactions.map((transaction) => (
                  <Button
                    key={transaction.id}
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-between rounded-xl px-2 py-3 text-left hover:bg-muted"
                    onClick={() => {
                      if (!workspace) return;
                      setTransactionDetailLoading(true);
                      setTransactionDetail(null);
                      void createTransactionService(getSupabaseBrowserClient)
                        .get(workspace.id, transaction.id)
                        .then(setTransactionDetail)
                        .catch((cause) =>
                          setErrorToast(humanizeError(cause, 'Detail transaksi gagal dimuat.')),
                        )
                        .finally(() => setTransactionDetailLoading(false));
                    }}
                  >
                    <span>
                      <span className={`block font-medium ${transactionTitleTone(transaction.type)}`}>
                        {transactionLabel(transaction.type)}
                      </span>
                      <small className="block text-xs text-muted-foreground">
                        {transaction.date} · {transactionSplitLabel(transaction)}
                      </small>
                    </span>
                    <b className={`shrink-0 ${transactionAmountTone(transaction)}`}>
                      {transactionAmountPrefix(transaction)}
                      {formatTransactionAmount(
                        transaction.type === 'adjustment' || transaction.type === 'reversal'
                          ? Math.abs(transaction.signedAmount)
                          : transaction.amount,
                      )}
                    </b>
                  </Button>
                ))}
                {transactionPageCount > 1 ? (
                  <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3">
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      aria-label="Histori transaksi sebelumnya"
                      disabled={transactionPage === 1}
                      onClick={() => setTransactionPage((page) => Math.max(1, page - 1))}
                    >
                      <ArrowLeft aria-hidden="true" />
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      Halaman {transactionPage} dari {transactionPageCount}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      aria-label="Histori transaksi berikutnya"
                      disabled={transactionPage === transactionPageCount}
                      onClick={() =>
                        setTransactionPage((page) => Math.min(transactionPageCount, page + 1))
                      }
                    >
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </Card>
          ) : null}
          <Dialog
            open={transactionDetailLoading || transactionDetail !== null}
            onClose={() => {
              setTransactionDetail(null);
              setTransactionDetailLoading(false);
            }}
            title="Detail transaksi"
          >
            {transactionDetailLoading ? (
              <LoadingState label="Memuat detail transaksi..." />
            ) : transactionDetail ? (
              <div className="flex flex-col gap-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className={transactionTitleTone(transactionDetail.type)}>{transactionLabel(transactionDetail.type)}</span>
                  <strong className={transactionAmountTone(transactionDetail)}>
                    {transactionAmountPrefix(transactionDetail)}
                    {formatTransactionAmount(
                      transactionDetail.type === 'adjustment' || transactionDetail.type === 'reversal'
                        ? Math.abs(transactionDetail.signedAmount)
                        : transactionDetail.amount,
                    )}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Tanggal</span>
                  <span>{transactionDetail.date}</span>
                </div>
                {transactionDetail.type === 'transfer' ? (
                  <div>
                    <p className="mb-2 text-muted-foreground">Rekening</p>
                    <div className="flex flex-col gap-2">
                      {transactionDetail.accountIds.map((accountId, index) => (
                        <div key={accountId} className="flex justify-between gap-3">
                          <span>{index === 0 ? 'Sumber' : 'Tujuan'}</span>
                          <span>{accounts.find((account) => account.id === accountId)?.name ?? 'Rekening'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : transactionDetail.type === 'adjustment' ? (
                  <div>
                    <p className="mb-1 text-muted-foreground">Jenis</p>
                    <p>Penyesuaian dari rekonsiliasi saldo</p>
                  </div>
                ) : (
                  <div>
                    <p className="mb-2 text-muted-foreground">Pembagian</p>
                    <div className="flex flex-col gap-2">
                      {transactionDetail.splits.map((split) => (
                        <div
                          key={`${split.categoryId}-${split.amount}`}
                          className="flex justify-between gap-3"
                        >
                          <span>{split.categoryName}</span>
                          <span>{formatTransactionAmount(split.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {transactionDetail.note ? (
                  <div>
                    <p className="mb-1 text-muted-foreground">Catatan</p>
                    <p>{transactionDetail.note}</p>
                  </div>
                ) : null}
                {transactionDetail.status === 'active' &&
                !['opening', 'reversal'].includes(transactionDetail.type) ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      setTransactionToReverse(transactionDetail);
                      setReverseReason('');
                      setTransactionDetail(null);
                    }}
                  >
                    Batalkan transaksi
                  </Button>
                ) : null}
              </div>
            ) : null}
          </Dialog>
          <Dialog
            open={transactionToReverse !== null}
            onClose={() => setTransactionToReverse(null)}
            title="Batalkan transaksi?"
          >
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                Pembatalan membuat jurnal pembalik dan histori transaksi tetap dapat ditelusuri.
              </p>
              <Input
                label="Alasan pembatalan"
                value={reverseReason}
                maxLength={500}
                onChange={(event) => setReverseReason(event.target.value)}
                placeholder="Contoh: transaksi salah dicatat"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setTransactionToReverse(null)}>
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!reverseReason.trim() || reversing}
                  onClick={() => {
                    if (!workspace || !transactionToReverse || !reverseReason.trim()) return;
                    setReversing(true);
                    void createTransactionService(getSupabaseBrowserClient)
                      .reverse(workspace.id, {
                        rootId: transactionToReverse.rootId,
                        reason: reverseReason,
                      })
                      .then(() => Promise.all([reloadAccounts(), reloadTransactions()]))
                      .then(() => {
                        setTransactionToReverse(null);
                        setReverseReason('');
                      })
                      .catch((cause) =>
                        setErrorToast(humanizeError(cause, 'Transaksi gagal dibatalkan.')),
                      )
                      .finally(() => setReversing(false));
                  }}
                >
                  {reversing ? 'Membatalkan...' : 'Batalkan transaksi'}
                </Button>
              </div>
            </div>
          </Dialog>
          {workspace ? (
            <TransferDialog
              open={transferDialogOpen}
              workspaceId={workspace.id}
              accounts={accounts}
              onClose={() => setTransferDialogOpen(false)}
              onSuccess={() => {
                void reloadAccounts();
                void createTransactionService(getSupabaseBrowserClient)
                  .list(workspace.id)
                  .then(setTransactions)
                  .catch((cause) =>
                    setErrorToast(humanizeError(cause, 'Histori transaksi gagal dimuat.')),
                  );
              }}
            />
          ) : null}
          <Dialog
            open={accountToArchive !== null}
            onClose={() => setAccountToArchive(null)}
            title="Hapus rekening?"
          >
            <p className="text-[14px] text-[var(--sub)]">
              Rekening {accountToArchive?.name} akan diarsipkan. Histori transaksi tetap aman,
              tetapi rekening tidak dapat menerima transaksi baru.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setAccountToArchive(null)}>
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  if (!workspace || !accountToArchive) return;
                  setCreating(true);
                  void createAccountService(getSupabaseBrowserClient)
                    .archive(workspace.id, accountToArchive.id)
                    .then(reloadAccounts)
                    .then(() => setAccountToArchive(null))
                    .catch((cause) => {
                      setAccountActionError('Rekening gagal dihapus.');
                      setErrorToast(humanizeError(cause, 'Rekening gagal dihapus.'));
                    })
                    .finally(() => setCreating(false));
                }}
              >
                {creating ? 'Menghapus...' : 'Hapus rekening'}
              </Button>
            </div>
          </Dialog>
          <Dialog
            open={accountToReconcile !== null}
            onClose={() => setAccountToReconcile(null)}
            title="Rekonsiliasi rekening"
          >
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                Masukkan saldo yang terlihat saat ini. Server akan menghitung dan mencatat selisihnya.
              </p>
              <Input
                label="Saldo observasi"
                inputMode="numeric"
                value={formatRupiah(observedBalance)}
                onChange={(event) =>
                  setObservedBalance(event.target.value.replaceAll('Rp ', '').replaceAll('.', '') || '0')
                }
              />
              <Input
                label="Alasan rekonsiliasi"
                value={reconcileReason}
                maxLength={500}
                onChange={(event) => setReconcileReason(event.target.value)}
                placeholder="Contoh: hasil cek saldo bank"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setAccountToReconcile(null)}>
                  Batal
                </Button>
                <Button
                  type="button"
                  disabled={!accountToReconcile || !reconcileReason.trim() || reconciling}
                  onClick={() => {
                    if (!workspace || !accountToReconcile || !reconcileReason.trim()) return;
                    setReconciling(true);
                    void createAccountService(getSupabaseBrowserClient)
                      .reconcile(workspace.id, {
                        accountId: accountToReconcile.id,
                        expectedVersion: accountToReconcile.version,
                        observedBalance,
                        reason: reconcileReason,
                        key: crypto.randomUUID(),
                      })
                      .then(() => Promise.all([reloadAccounts(), reloadTransactions()]))
                      .then(() => setAccountToReconcile(null))
                      .catch((cause) =>
                        setErrorToast(humanizeError(cause, 'Rekonsiliasi rekening gagal.')),
                      )
                      .finally(() => setReconciling(false));
                  }}
                >
                  {reconciling ? 'Menyimpan...' : 'Simpan rekonsiliasi'}
                </Button>
              </div>
            </div>
          </Dialog>
          {errorToast ? <Toast message={errorToast} /> : null}
          <Dialog
            open={Boolean(inviteLink)}
            onClose={() => {
              setInviteLink(null);
              setInviteError(null);
            }}
            title="Tautan undangan"
          >
            <p className="break-all rounded-[10px] bg-[var(--soft)] p-3 text-[13px] text-[var(--ink)]">
              {inviteLink}
            </p>
            {inviteError ? (
              <p role="alert" className="mt-3 text-[12px] text-destructive">
                {inviteError}
              </p>
            ) : null}
            <div className="mt-4 flex flex-col gap-2">
              <Button
                type="button"
                onClick={() => {
                  if (!inviteLink) return;
                  void navigator.clipboard
                    .writeText(inviteLink)
                    .then(() => {
                      setCopiedInvite(true);
                      window.setTimeout(() => setCopiedInvite(false), 2000);
                    })
                    .catch(() =>
                      setInviteError('Tautan tidak dapat disalin. Salin manual dari teks di atas.'),
                    );
                }}
              >
                {copiedInvite ? 'Tautan tersalin' : 'Salin tautan'}
              </Button>
              <Button
                type="button"
                disabled={creatingInvite}
                variant="secondary"
                onClick={() => {
                  setCreatingInvite(true);
                  setInviteError(null);
                  void replaceInvite()
                    .then((token) =>
                      setInviteLink(
                        `${window.location.origin}/join/?token=${encodeURIComponent(token)}`,
                      ),
                    )
                    .catch((cause) => setInviteError(humanizeWorkspaceError(cause)))
                    .finally(() => setCreatingInvite(false));
                }}
              >
                {creatingInvite ? 'Membuat ulang...' : 'Buat ulang tautan'}
              </Button>
            </div>
          </Dialog>
          {copiedInvite ? (
            <Toast message="Tautan disalin" tone="success" />
          ) : null}
          <Dialog
            open={workspaceAction !== null}
            onClose={() => setWorkspaceAction(null)}
            title={workspaceAction === 'leave' ? 'Keluar workspace?' : 'Arsipkan workspace?'}
          >
            <p className="text-[14px] text-[var(--sub)]">
              {workspaceAction === 'leave'
                ? 'Anda akan kehilangan akses ke workspace ini.'
                : 'Workspace akan diarsipkan dan invite aktif akan dicabut.'}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setWorkspaceAction(null)}>
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  const action =
                    workspaceAction === 'leave' ? leaveWorkspace() : archiveWorkspace();
                  void action
                    .then(() => {
                      setWorkspaceAction(null);
                      window.location.assign('/onboarding/');
                    })
                    .catch((cause) => {
                      setWorkspaceAction(null);
                      setErrorToast(humanizeWorkspaceError(cause));
                    });
                }}
              >
                {workspaceAction === 'leave' ? 'Keluar' : 'Arsipkan'}
              </Button>
            </div>
          </Dialog>
          <Dialog
            open={showCreate}
            onClose={closeAccountForm}
            title={editAccountId ? 'Edit rekening' : 'Tambah rekening'}
          >
            <div className="flex flex-col gap-4">
              <Input
                label="Nama rekening"
                id="detail-account-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Contoh: Dompet"
              />
              <Select
                label="Jenis rekening"
                id="detail-account-type"
                value={type}
                onValueChange={setType}
                options={[
                  { value: 'cash', label: 'Tunai' },
                  { value: 'bank', label: 'Bank' },
                  { value: 'e_wallet', label: 'E-wallet' },
                ]}
              />
              <Input
                label="Label pemilik (opsional)"
                id="detail-account-owner"
                value={ownerLabel}
                onChange={(event) => setOwnerLabel(event.target.value)}
                placeholder="Contoh: Dedi"
              />
              <Input
                label={editAccountId ? 'Saldo saat ini' : 'Saldo awal'}
                id="detail-account-amount"
                disabled={Boolean(editAccountId)}
                inputMode="numeric"
                value={formatRupiah(amount)}
                onChange={(event) =>
                  setAmount(event.target.value.replaceAll('Rp ', '').replaceAll('.', '') || '0')
                }
              />
              <Button
                type="button"
                disabled={creating || !workspace}
                onClick={() => {
                  if (!workspace) return;
                  setCreating(true);
                  void createAccountService(getSupabaseBrowserClient)
                    .create(workspace.id, {
                      name,
                      type,
                      ownerLabel,
                      accountId: editAccountId ?? undefined,
                      amount: amount || '0',
                      key: crypto.randomUUID(),
                    })
                    .then(reloadAccounts)
                    .then(closeAccountForm)
                    .finally(() => setCreating(false));
                }}
                fullWidth
              >
                {creating ? 'Menyimpan...' : 'Simpan rekening'}
              </Button>
            </div>
          </Dialog>
          <Dialog
            open={periodFormOpen}
            onClose={() => setPeriodFormOpen(false)}
            title="Atur periode"
          >
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                Periode hanya dapat ditetapkan sekali dan tidak dapat diedit setelah disimpan. Pastikan
                rentang tanggal sudah benar.
              </p>
              <DateRangePicker
                label="Rentang periode"
                startDate={periodStartDate}
                endDate={periodEndDate}
                onChange={({ startDate, endDate }) => {
                  setPeriodStartDate(startDate);
                  setPeriodEndDate(endDate);
                }}
              />
              <Button
                type="button"
                disabled={!workspace || !periodStartDate || !periodEndDate || periodSaving}
                onClick={() => {
                  if (!workspace || !periodStartDate || !periodEndDate) return;
                  if (periodEndDate < periodStartDate) {
                    setErrorToast('Tanggal selesai tidak boleh sebelum tanggal mulai.');
                    return;
                  }
                  const hasOverlap = periods.some(
                    (period) =>
                      period.startDate <= periodEndDate && period.endDate >= periodStartDate,
                  );
                  if (hasOverlap) {
                    setErrorToast(
                      'Rentang periode bertabrakan dengan periode yang sudah ada. Pilih tanggal lain.',
                    );
                    return;
                  }
                  setPeriodSaving(true);
                  void createPeriodService(getSupabaseBrowserClient)
                    .define(workspace.id, {
                      startDate: periodStartDate,
                      endDate: periodEndDate,
                    })
                    .then(() => {
                      setPeriodFormOpen(false);
                      return reloadPeriods();
                    })
                    .catch((cause) =>
                      setErrorToast(humanizeError(cause, 'Periode gagal disimpan.')),
                    )
                    .finally(() => setPeriodSaving(false));
                }}
              >
                {periodSaving ? 'Menyimpan...' : 'Simpan periode'}
              </Button>
            </div>
          </Dialog>
          <Dialog
            open={periodDetail !== null}
            onClose={() => setPeriodDetail(null)}
            title="Detail periode"
          >
            {periodDetail ? (
              <div className="flex flex-col gap-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Tanggal mulai</span>
                  <span>{periodDetail.startDate}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Tanggal selesai</span>
                  <span>{periodDetail.endDate}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Versi</span>
                  <span>{periodDetail.version}</span>
                </div>
                <p className="pt-2 text-xs text-muted-foreground">
                  Periode hanya dapat dilihat dan tidak dapat diedit.
                </p>
              </div>
            ) : null}
          </Dialog>
          {periodLabel ? (
          <Card>
            <h2 className="text-[18px] font-semibold">Anggota workspace</h2>
            {workspace?.type === 'shared' ? (
              membersLoading ? (
                <div
                  className="mt-3 flex flex-col gap-2"
                  role="status"
                  aria-label="Memuat anggota workspace"
                >
                  <div className="h-16 animate-pulse rounded-[12px] bg-[var(--soft)]" />
                  <div className="h-16 animate-pulse rounded-[12px] bg-[var(--soft)]" />
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-2">
                  {members.map((member) => (
                    <div
                      key={member.userId}
                      className="rounded-[12px] border border-[var(--line)] px-4 py-3"
                    >
                      <p className="font-medium">{member.displayName}</p>
                      <p className="text-[12px] text-[var(--sub)]">
                        {member.isPrimaryOwner
                          ? 'Owner utama'
                          : member.role === 'owner'
                            ? 'Owner'
                            : 'Anggota'}
                      </p>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <p className="mt-3 text-[14px] text-[var(--sub)]">
                Workspace pribadi tidak memiliki anggota lain.
              </p>
            )}
          </Card>
          ) : null}
          {periods.length > 0 ? (
            <Card>
              <h2 className="text-[18px] font-semibold">Daftar periode</h2>
              <div className="mt-3 divide-y divide-border">
                {periods.map((period) => {
                  const status =
                    periodToday && period.startDate > periodToday
                      ? 'Akan datang'
                      : periodToday && period.endDate < periodToday
                        ? 'Selesai'
                        : 'Berjalan';
                  return (
                    <div
                      key={period.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium">
                          {period.startDate} – {period.endDate}
                        </p>
                        <p className="text-[12px] text-muted-foreground">{status} · Read-only</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setPeriodDetail(period)}
                      >
                        Lihat detail
                      </Button>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}
        </div>
      </AppShell>
    </RequireAuth>
  );
}
