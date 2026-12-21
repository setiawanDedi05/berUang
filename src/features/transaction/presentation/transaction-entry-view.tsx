'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  AppShell,
  Button,
  Card,
  DatePicker,
  Input,
  LoadingState,
  Select,
  Toast,
} from '@/shared';
import { Trash2 } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createAccountService, type Account } from '@/features/account';
import { createBudgetService, type Budget } from '@/features/budget';
import { createPeriodService } from '@/features/period';
import { useWorkspace } from '@/features/workspace';
import { createTransactionService } from '../transaction-service';
import { humanizeTransactionError } from '../transaction-errors';

interface SplitDraft {
  itemName: string;
  budgetId: string;
  amount: string;
}

const emptySplit = (): SplitDraft => ({ itemName: '', budgetId: '', amount: '0' });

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
  const dataRequestSequence = useRef(0);
  const loadedPeriodId = useRef<string | null>(null);

  const activeAccounts = useMemo(
    () => accounts.filter((account) => !account.archivedAt),
    [accounts],
  );
  const total = splitTotal(splits);
  const amountTotal = toBigInt(amount);
  const hasInvalidSplit = type === 'expense'
    ? splits.some((split) => !split.budgetId || !split.itemName.trim() || toBigInt(split.amount) <= 0)
    : false;
  const canSubmit = Boolean(
    active &&
      periodAvailable &&
      accountId &&
      amountTotal > 0n &&
      !saving &&
      !hasInvalidSplit && (type === 'income' || total === amountTotal),
  );

  function resetForm() {
    setAccountId('');
    setAmount('0');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setSplits([emptySplit()]);
  }

  const loadData = useCallback(async (workspaceId: string, selectedDate: string) => {
    const requestId = ++dataRequestSequence.current;
    const nextPeriods = await createPeriodService(getSupabaseBrowserClient).list(workspaceId);
    if (requestId !== dataRequestSequence.current) return;
    const selectedPeriod = nextPeriods.find(
      (period) => period.status === 'open' && period.startDate <= selectedDate && period.endDate >= selectedDate,
    );
    const [nextAccounts, nextOverview] = selectedPeriod
      ? await Promise.all([
          createAccountService(getSupabaseBrowserClient).list(workspaceId, selectedPeriod.id),
          createBudgetService(getSupabaseBrowserClient).overview(workspaceId, selectedPeriod.id),
        ])
      : [[], null];
    if (requestId !== dataRequestSequence.current) return;
    if (loadedPeriodId.current !== (selectedPeriod?.id ?? null)) {
      setAccountId('');
      loadedPeriodId.current = selectedPeriod?.id ?? null;
    }
    setAccounts(nextAccounts);
    setBudgets(nextOverview?.budgets ?? []);
    setPeriodAvailable(Boolean(selectedPeriod));
  }, []);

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
    const request = loadData(active.id, date);
    const requestId = dataRequestSequence.current;
    void request
      .catch(() => {
        if (requestId === dataRequestSequence.current) setError('Data transaksi belum dapat dimuat.');
      })
      .finally(() => {
        if (requestId === dataRequestSequence.current) setDataLoading(false);
      });
  }, [active, date, loadData]);

  useEffect(() => {
    setAccountId('');
    setAmount('0');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setSplits([emptySplit()]);
  }, [active?.id]);

  useEffect(() => {
    if (!error && !success) return;
    const timer = window.setTimeout(() => {
      setError(null);
      setSuccess(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [error, success]);

  const submit = () => {
    if (!active || !canSubmit) {
      setError('Pastikan rekening dan nominal sudah lengkap.');
      return;
    }
    setSaving(true);
    setError(null);
    const service = createTransactionService(getSupabaseBrowserClient);
    void service
      .post(active.id, {
        accountId,
        type,
        amount,
        date,
        key: crypto.randomUUID(),
        note,
        splits: type === 'income'
          ? []
          : splits.map((split) => ({
              itemName: split.itemName.trim(),
              categoryId: null,
              budgetId: split.budgetId,
              amount: split.amount,
            })),
      })
      .then(() => loadData(active.id, date))
      .then(() => {
        resetForm();
        setSuccess(true);
      })
      .catch((cause) => setError(humanizeTransactionError(cause)))
      .finally(() => setSaving(false));
  };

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
          <Card>
            <h2 className="text-lg font-semibold">
              {type === 'income' ? 'Catat pemasukan' : 'Catat pengeluaran'}
            </h2>
            <div className="mt-4 flex flex-col gap-4">
              {active && !dataLoading && activeAccounts.length === 0 ? (
                <Alert title="Rekening belum tersedia">
                  Tambahkan rekening terlebih dahulu sebelum mencatat transaksi.{' '}
                  <Link
                    href="/accounts/"
                    className="font-semibold underline underline-offset-2"
                  >
                    Buka halaman rekening
                  </Link>
                </Alert>
              ) : null}
              {active && !dataLoading && !periodAvailable ? (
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
              <Select
                label={type === 'expense' ? 'Rekening pembayaran' : 'Rekening penerima'}
                value={accountId}
                onValueChange={setAccountId}
                placeholder="Pilih rekening"
                options={activeAccounts.map((item) => ({ value: item.id, label: item.name }))}
              />
              {type === 'expense' ? (
                <p className="-mt-3 text-xs text-muted-foreground">
                  Saldo rekening pembayaran berkurang sebesar total transaksi. Budget pada pembagian
                  di bawah juga berkurang sesuai nominal bagiannya.
                </p>
              ) : null}
              <Input
                label="Nominal transaksi"
                inputMode="numeric"
                value={formatAmount(amount)}
                onChange={(event) => setAmount(cleanAmount(event.target.value))}
              />
              <DatePicker label="Tanggal transaksi" value={date} onChange={setDate} />
              {type === 'expense' ? (
                <>
                  <h3 className="text-sm font-semibold">Pembagian budget</h3>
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
              <Button disabled={!canSubmit} onClick={submit}>
                {saving ? 'Menyimpan...' : 'Simpan transaksi'}
              </Button>
            </div>
          </Card>

          {error ? (
            <Toast message={error} />
          ) : null}
          {success ? (
            <Toast message="Berhasil disimpan" tone="success" />
          ) : null}

        </div>
      </AppShell>

    </RequireAuth>
  );
}
