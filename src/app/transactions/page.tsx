'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  AppShell,
  Button,
  Card,
  DatePicker,
  Dialog,
  Input,
  LoadingState,
  Select,
  Toast,
} from '@/shared';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createAccountService, type Account } from '@/features/account';
import { createCategoryService, type Category } from '@/features/category';
import { createPeriodService } from '@/features/period';
import { useWorkspace } from '@/features/workspace';
import {
  createTransactionService,
  hasDuplicateSplitCategory,
  humanizeTransactionError,
} from '@/features/transaction';

interface SplitDraft {
  categoryId: string;
  amount: string;
}

const emptySplit = (): SplitDraft => ({ categoryId: '', amount: '0' });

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

export default function TransactionsPage() {
  const { profile, session } = useAuth();
  const { active, workspaces, select } = useWorkspace();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [periodAvailable, setPeriodAvailable] = useState(false);
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('0');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [splits, setSplits] = useState<SplitDraft[]>([emptySplit()]);
  const [saving, setSaving] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | undefined>();
  const [categorySaving, setCategorySaving] = useState(false);

  const activeAccounts = useMemo(
    () => accounts.filter((account) => !account.archivedAt),
    [accounts],
  );
  const total = splitTotal(splits);
  const amountTotal = toBigInt(amount);
  const hasDuplicateCategory = hasDuplicateSplitCategory(splits);
  const hasInvalidSplit =
    splits.some((split) => !split.categoryId || toBigInt(split.amount) <= 0) || hasDuplicateCategory;
  const canSubmit = Boolean(
    active &&
      periodAvailable &&
      accountId &&
      amountTotal > 0n &&
      !saving &&
      !hasInvalidSplit && total === amountTotal,
  );

  function resetForm() {
    setType('expense');
    setAccountId('');
    setAmount('0');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setSplits([emptySplit()]);
  }

  const loadData = async (workspaceId: string) => {
    const [nextAccounts, nextCategories, nextPeriods] = await Promise.all([
      createAccountService(getSupabaseBrowserClient).list(workspaceId),
      createCategoryService(getSupabaseBrowserClient).list(workspaceId),
      createPeriodService(getSupabaseBrowserClient).list(workspaceId),
    ]);
    setAccounts(nextAccounts);
    setCategories(nextCategories);
    setPeriodAvailable(nextPeriods.some((period) => period.status === 'open'));
  };

  useEffect(() => {
    if (!active) {
      setAccounts([]);
      setCategories([]);
      setPeriodAvailable(false);
      setDataLoading(false);
      return;
    }
    resetForm();
    setAccounts([]);
    setCategories([]);
    setDataLoading(true);
    void loadData(active.id)
      .catch(() => setError('Data transaksi belum dapat dimuat.'))
      .finally(() => setDataLoading(false));
  }, [active]);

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
      setError('Pastikan rekening, kategori, nominal, dan pembagian sudah lengkap.');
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
        splits: splits.map((split) => ({
          categoryId: split.categoryId,
          budgetId: null,
          amount: split.amount,
        })),
      })
      .then(() => loadData(active.id))
      .then(() => {
        resetForm();
        setSuccess(true);
      })
      .catch((cause) => setError(humanizeTransactionError(cause)))
      .finally(() => setSaving(false));
  };

  const saveCategory = () => {
    if (!active || !categoryName.trim()) {
      setError('Nama kategori wajib diisi.');
      return;
    }
    setCategorySaving(true);
    void createCategoryService(getSupabaseBrowserClient)
      .save(active.id, { id: editingCategoryId, name: categoryName })
      .then(() => loadData(active.id))
      .then(() => {
        setCategoryDialogOpen(false);
        setCategoryName('');
        setEditingCategoryId(undefined);
        setSuccess(true);
      })
      .catch(() => setError('Kategori gagal disimpan. Gunakan nama kategori lain.'))
      .finally(() => setCategorySaving(false));
  };

  return (
    <RequireAuth>
      <AppShell
        title="Catat transaksi"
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
            <h2 className="text-lg font-semibold">Catat transaksi</h2>
            <div className="mt-4 flex flex-col gap-4">
              <div className="inline-flex w-fit gap-1 rounded-xl bg-muted p-1">
                {(['expense', 'income'] as const).map((kind) => (
                  <Button
                    type="button"
                    key={kind}
                    size="sm"
                    variant="ghost"
                    aria-pressed={kind === type}
                    onClick={() => setType(kind)}
                    className="px-4 text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
                  >
                    {kind === 'expense' ? 'Pengeluaran' : 'Pemasukan'}
                  </Button>
                ))}
              </div>
              <Select
                label="Workspace aktif"
                value={active?.id ?? ''}
                onValueChange={(workspaceId) => void select(workspaceId)}
                placeholder="Pilih workspace"
                options={workspaces.map((workspace) => ({
                  value: workspace.id,
                  label: `${workspace.name}${workspace.archivedAt ? ' (diarsipkan)' : ''}`,
                }))}
              />
              {active && !dataLoading && activeAccounts.length === 0 ? (
                <Alert title="Rekening belum tersedia">
                  Tambahkan rekening terlebih dahulu sebelum mencatat transaksi.{' '}
                  <Link
                    href={`/workspace/?id=${active.id}`}
                    className="font-semibold underline underline-offset-2"
                  >
                    Buka detail workspace
                  </Link>
                </Alert>
              ) : null}
              {active && !dataLoading && !periodAvailable ? (
                <Alert title="Periode belum diatur">
                  Atur periode terlebih dahulu sebelum mencatat transaksi.{' '}
                  <Link
                    href={`/workspace/?id=${active.id}`}
                    className="font-semibold underline underline-offset-2"
                  >
                    Buka detail workspace
                  </Link>
                </Alert>
              ) : null}
              <Select
                label="Rekening"
                value={accountId}
                onValueChange={setAccountId}
                placeholder="Pilih rekening"
                options={activeAccounts.map((item) => ({ value: item.id, label: item.name }))}
              />
              <Input
                label="Nominal transaksi"
                inputMode="numeric"
                value={formatAmount(amount)}
                onChange={(event) => setAmount(cleanAmount(event.target.value))}
              />
              <DatePicker label="Tanggal transaksi" value={date} onChange={setDate} />
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">Pembagian kategori</h3>
                <Button type="button" size="sm" variant="secondary" onClick={() => setCategoryDialogOpen(true)}>
                  Kelola kategori
                </Button>
              </div>
              {splits.map((split, index) => (
                <div key={index} className="rounded-xl bg-muted/50 p-3">
                  <div className="flex flex-col gap-3">
                    <Select
                      label={`Kategori ${index + 1}`}
                      value={split.categoryId}
                      onValueChange={(value) =>
                        setSplits((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, categoryId: value } : item,
                          ),
                        )
                      }
                      placeholder={categories.length ? 'Pilih kategori' : 'Buat kategori dahulu'}
                      options={categories
                        .filter(
                          (item) =>
                            item.id === split.categoryId ||
                            !splits.some(
                              (other, otherIndex) =>
                                otherIndex !== index && other.categoryId === item.id,
                            ),
                        )
                        .map((item) => ({ value: item.id, label: item.name }))}
                    />
                    {hasDuplicateCategory ? (
                      <p role="alert" className="text-xs text-destructive">
                        Satu kategori hanya boleh dipakai sekali dalam transaksi.
                      </p>
                    ) : null}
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
                    {splits.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="self-start text-destructive"
                        onClick={() => setSplits((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        Hapus bagian
                      </Button>
                    ) : null}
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
                disabled={splits.length >= categories.length}
                onClick={() => setSplits((current) => [...current, emptySplit()])}
              >
                Tambah pembagian
              </Button>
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

      <Dialog
        open={categoryDialogOpen}
        onClose={() => {
          setCategoryDialogOpen(false);
          setCategoryName('');
          setEditingCategoryId(undefined);
        }}
        title="Kelola kategori"
      >
        <div className="flex flex-col gap-4">
          <Input
            label={editingCategoryId ? 'Ubah nama kategori' : 'Nama kategori baru'}
            value={categoryName}
            onChange={(event) => setCategoryName(event.target.value)}
            placeholder="Contoh: Makanan"
          />
          <Button disabled={categorySaving || !categoryName.trim()} onClick={saveCategory}>
            {categorySaving ? 'Menyimpan...' : editingCategoryId ? 'Simpan perubahan' : 'Tambah kategori'}
          </Button>
          <div className="flex flex-col gap-1">
            {categories.map((category) => (
              <Button
                key={category.id}
                type="button"
                variant="ghost"
                className="justify-between"
                onClick={() => {
                  setEditingCategoryId(category.id);
                  setCategoryName(category.name);
                }}
              >
                <span>{category.name}</span>
                <span className="text-xs text-muted-foreground">Edit</span>
              </Button>
            ))}
          </div>
        </div>
      </Dialog>

    </RequireAuth>
  );
}
