'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, CheckCircle2, LoaderCircle, Paperclip, Plus, ReceiptText, Trash2 } from 'lucide-react';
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
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createAccountService, type Account } from '@/features/account';
import { createBudgetService, type Budget } from '@/features/budget';
import { createPeriodService } from '@/features/period';
import { useWorkspace } from '@/features/workspace';
import { usePwa } from '@/features/pwa';
import { createTransactionService } from '@/features/transaction';
import { sumReceiptItems, validateReceiptDraft, type ReceiptDraft, type ReceiptItemDraft } from '../domain/receipt-rules';

function cleanAmount(value: string): string {
  return value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '') || '0';
}

function money(value: string | bigint): string {
  try {
    return `Rp ${BigInt(value).toLocaleString('id-ID')}`;
  } catch {
    return 'Rp 0';
  }
}

const today = () => new Date().toISOString().slice(0, 10);
const makeItem = (item: Partial<ReceiptItemDraft> = {}): ReceiptItemDraft => ({
  id: crypto.randomUUID(),
  label: item.label ?? '',
  quantity: item.quantity ?? '1',
  amount: item.amount ?? '0',
  budgetId: item.budgetId ?? '',
});

export function ReceiptChatView({ readImage }: {
  readImage: (file: File, onProgress: (progress: number) => void) => Promise<{
    merchant: string;
    date: string;
    total: string;
    items: { label: string; quantity: string; amount: string }[];
    rawText: string;
  }>;
}) {
  const { profile, session } = useAuth();
  const { active } = useWorkspace();
  const { online } = usePwa();
  const inputRef = useRef<HTMLInputElement>(null);
  const postKey = useRef<string>(crypto.randomUUID());
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [periodReady, setPeriodReady] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [draft, setDraft] = useState<ReceiptDraft>({ merchant: '', date: today(), total: '', items: [] });
  const [accountId, setAccountId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retryPending, setRetryPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rawOcr, setRawOcr] = useState('');

  const activeAccounts = useMemo(() => accounts.filter((item) => !item.archivedAt), [accounts]);
  const itemTotal = sumReceiptItems(draft.items);
  const validationErrors = validateReceiptDraft(draft, accountId);
  const previewUrl = useMemo(() => file ? URL.createObjectURL(file) : null, [file]);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const loadOptions = useCallback(async () => {
    if (!active) return;
    const requestDate = draft.date || today();
    setLoadingOptions(true);
    setError(null);
    try {
      const periods = await createPeriodService(getSupabaseBrowserClient).list(active.id);
      const period = periods.find((item) => item.status === 'open' && item.startDate <= requestDate && item.endDate >= requestDate);
      if (!period) {
        setAccounts([]);
        setBudgets([]);
        setPeriodReady(false);
        return;
      }
      const [nextAccounts, overview] = await Promise.all([
        createAccountService(getSupabaseBrowserClient).list(active.id, period.id),
        createBudgetService(getSupabaseBrowserClient).overview(active.id, period.id),
      ]);
      setAccounts(nextAccounts);
      setBudgets(overview.budgets);
      setPeriodReady(true);
      setAccountId((current) => nextAccounts.some((item) => item.id === current && !item.archivedAt) ? current : '');
    } catch {
      setError('Rekening dan budget gagal dimuat. Coba muat ulang halaman.');
    } finally {
      setLoadingOptions(false);
    }
  }, [active, draft.date]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);

  function updateItem(itemId: string, update: Partial<ReceiptItemDraft>) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) => item.id === itemId ? { ...item, ...update } : item),
    }));
  }

  async function scan(selectedFile: File) {
    if (retryPending) return;
    if (selectedFile.size > 20 * 1024 * 1024) {
      setError('Ukuran foto maksimal 20 MB. Pilih foto yang lebih kecil.');
      return;
    }
    setFile(selectedFile);
    setScanning(true);
    setProgress(0);
    setSaved(false);
    setRetryPending(false);
    setError(null);
    setDraft({ merchant: '', date: today(), total: '', items: [] });
    setAccountId('');
    setRawOcr('');
    postKey.current = crypto.randomUUID();
    try {
      const parsed = await readImage(selectedFile, setProgress);
      const inferredTotal = parsed.total || '';
      setDraft({
        merchant: parsed.merchant,
        date: parsed.date || today(),
        total: inferredTotal,
        items: parsed.items.map((item) => makeItem(item)),
      });
      setRawOcr(parsed.rawText);
      setError(parsed.items.length ? null : 'Teks struk terbaca, tetapi item produk belum terdeteksi. Tambahkan atau koreksi item secara manual.');
    } catch {
      setError('Struk belum berhasil dibaca. Coba foto yang lebih terang atau tambahkan produknya secara manual. Foto diproses di perangkat.');
      setDraft((current) => ({ ...current, items: [] }));
    } finally {
      setScanning(false);
    }
  }

  async function save() {
    if (!active || !online || loadingOptions || validationErrors.length || saving) return;
    setSaving(true);
    setError(null);
    try {
      await createTransactionService(getSupabaseBrowserClient).postReceipt(active.id, {
        accountId,
        amount: draft.total,
        date: draft.date,
        key: postKey.current,
        merchant: draft.merchant,
        items: draft.items.map((item) => ({
          label: item.label.trim(),
          quantity: item.quantity,
          amount: item.amount,
          budgetId: item.budgetId,
        })),
      });
      setSaved(true);
      setRetryPending(false);
      setDraft({ merchant: '', date: today(), total: '', items: [] });
      setFile(null);
      setRawOcr('');
      setAccountId('');
      postKey.current = crypto.randomUUID();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message.toLowerCase() : '';
      if (message.includes('idempotency_conflict')) {
        setRetryPending(true);
        setError('Kunci simpan dipakai untuk isi struk yang berbeda. Muat ulang halaman lalu pindai kembali.');
      } else {
        const status = cause && typeof cause === 'object' ? (cause as { status?: unknown }).status : undefined;
        const definiteRejection = typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429;
        if (definiteRejection) {
          postKey.current = crypto.randomUUID();
          setRetryPending(false);
          setError('Struk belum tersimpan. Perbaiki data atau cek rekening, lalu coba lagi.');
        } else {
          setRetryPending(true);
          setError('Hasil penyimpanan belum pasti. Ulangi kirim data yang sama dengan tombol simpan; jangan ubah isi atau pindai ulang dulu.');
        }
      }
    } finally {
      setSaving(false);
    }
  }

  const chatPrompt = scanning
    ? 'Saya sedang membaca teks struk. Setelah selesai, periksa setiap nama dan nominal produk.'
    : draft.items.length
      ? 'Saya menemukan beberapa produk. Periksa hasilnya, pilih satu budget wajib untuk tiap produk, lalu cocokkan total sebelum menyimpan.'
      : 'Kirim foto struk untuk mulai. Foto diproses di perangkat dan belum menjadi transaksi sebelum Anda meninjau lalu menyimpan.';

  return (
    <RequireAuth>
      <AppShell title="Catat dari struk" userLabel={profile?.displayName ?? session?.user.email ?? 'Pengguna'}>
        <main className="mx-auto flex max-w-3xl flex-col gap-5 pb-8">
          <div className="flex items-center gap-3">
            <Link href="/transactions/" aria-label="Kembali ke catat pengeluaran" className="inline-flex size-11 items-center justify-center rounded-lg border border-transparent hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
              <ArrowLeft aria-hidden="true" />
            </Link>
            <div>
              <p className="text-sm text-muted-foreground">BU-28 · Chat pencatatan</p>
              <h1 className="text-xl font-semibold">Scan struk</h1>
            </div>
          </div>

          <Card aria-label="Percakapan pencatatan struk" className="flex flex-col gap-3">
            <div className="flex max-w-[90%] items-start gap-3 self-start rounded-2xl rounded-tl-sm bg-muted/50 p-3">
              <ReceiptText className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold">Asisten pencatatan</p>
                <p className="mt-1 text-sm leading-6">{chatPrompt}</p>
              </div>
            </div>
            {file ? <div className="max-w-[85%] self-end rounded-2xl rounded-tr-sm border px-4 py-3 text-sm">Saya mengirim foto struk: {file.name}</div> : null}
            {draft.items.length ? <div className="max-w-[90%] self-start rounded-2xl rounded-tl-sm bg-muted/50 px-4 py-3 text-sm">Saya menemukan {draft.items.length} produk. Silakan koreksi hasil dan tentukan budget tiap produk.</div> : null}
            <p className="text-xs text-muted-foreground">OCR membaca gambar di perangkat. Hasilnya bisa keliru, jadi semua data harus Anda tinjau.</p>
          </Card>

          {!online ? <Alert title="Perlu koneksi internet">Struk dan hasil OCR belum disimpan. Sambungkan internet sebelum menyimpan transaksi.</Alert> : null}
          {loadingOptions ? <LoadingState label="Memuat rekening dan budget..." /> : null}
          {!loadingOptions && active && !periodReady ? <Alert title="Periode belum siap">Atur periode aktif sebelum mencatat transaksi struk.</Alert> : null}
          {!loadingOptions && periodReady && !activeAccounts.length ? <Alert title="Rekening belum tersedia">Tambahkan rekening aktif untuk menyimpan transaksi pengeluaran.</Alert> : null}
          {!loadingOptions && periodReady && !budgets.length ? <Alert title="Budget belum tersedia">Buat budget terlebih dahulu. Setiap produk dari struk wajib masuk ke satu budget.</Alert> : null}

          {!draft.items.length && !scanning ? (
            <Card className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex items-center gap-3 border shadow-lg lg:bottom-4">
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label="Pilih atau ambil foto struk"
                onChange={(event) => {
                  const selected = event.currentTarget.files?.[0];
                  if (selected) void scan(selected);
                  event.currentTarget.value = '';
                }}
              />
              <Button type="button" variant="secondary" size="icon" disabled={!online || retryPending} aria-label="Lampirkan foto struk" title="Lampirkan foto struk" onClick={() => inputRef.current?.click()}>
                <Paperclip aria-hidden="true" />
              </Button>
              <button type="button" disabled={!online || retryPending} onClick={() => inputRef.current?.click()} className="min-w-0 flex-1 text-left text-sm text-muted-foreground disabled:opacity-60">
                {file ? `Foto dipilih: ${file.name}` : 'Kirim foto struk dari kamera atau galeri'}
              </button>
              <Button type="button" disabled={!online || retryPending} onClick={() => inputRef.current?.click()}>
                {file ? 'Pilih foto lain' : 'Kirim foto'}
              </Button>
              {file ? <Button type="button" variant="ghost" size="sm" disabled={retryPending} onClick={() => setDraft((current) => ({ ...current, items: [...current.items, makeItem()] }))}>Tambah produk manual</Button> : null}
            </Card>
          ) : null}

          {scanning ? (
            <Card aria-live="polite" aria-busy="true">
              <div className="flex items-center gap-3">
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Membaca struk</p>
                  <p className="text-sm text-muted-foreground">{progress}% · Proses awal mungkin lebih lama saat model OCR dimuat.</p>
                  <progress className="mt-3 h-2 w-full" value={progress} max={100}>{progress}%</progress>
                </div>
              </div>
            </Card>
          ) : null}

          {previewUrl && !scanning ? (
            <Card>
              <div className="relative mx-auto h-80 w-full max-w-xl">
                <Image src={previewUrl} alt="Pratinjau foto struk yang dipilih" fill unoptimized sizes="(max-width: 640px) 100vw, 576px" className="rounded-xl object-contain" />
              </div>
            </Card>
          ) : null}

          {draft.items.length > 0 ? (
            <section aria-labelledby="receipt-review-title" className="flex flex-col gap-4">
              <Card className="flex flex-col gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tinjau hasil scan</p>
                  <h2 id="receipt-review-title" className="mt-1 text-lg font-semibold">Periksa merchant, tanggal, total, dan produk</h2>
                </div>
                <Input disabled={retryPending} label="Toko / merchant" value={draft.merchant} maxLength={160} onChange={(event) => setDraft((current) => ({ ...current, merchant: event.target.value }))} placeholder="Nama toko" />
                {retryPending
                  ? <Input disabled label="Tanggal transaksi" value={draft.date} />
                  : <DatePicker label="Tanggal transaksi" value={draft.date} onChange={(date) => setDraft((current) => ({ ...current, date }))} />}
                <Input disabled={retryPending} label="Total struk" inputMode="numeric" value={money(draft.total || '0')} onChange={(event) => setDraft((current) => ({ ...current, total: cleanAmount(event.target.value) }))} />
                <Select disabled={retryPending} label="Rekening pembayaran" value={accountId} onValueChange={setAccountId} placeholder="Pilih rekening" options={activeAccounts.map((item) => ({ value: item.id, label: item.name }))} />
              </Card>

              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">Produk ({draft.items.length})</h3>
                <Button type="button" variant="secondary" size="sm" disabled={retryPending} onClick={() => setDraft((current) => ({ ...current, items: [...current.items, makeItem()] }))}>
                  <Plus aria-hidden="true" /> Tambah produk
                </Button>
              </div>
              {draft.items.map((item, index) => (
                <Card key={item.id} className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <h4 className="text-sm font-semibold">Produk {index + 1}</h4>
                    <Button type="button" variant="ghost" size="sm" disabled={retryPending} aria-label={`Hapus produk ${index + 1}`} onClick={() => setDraft((current) => ({ ...current, items: current.items.filter((candidate) => candidate.id !== item.id) }))}>
                      <Trash2 aria-hidden="true" /> Hapus
                    </Button>
                  </div>
                  <Input disabled={retryPending} label="Nama produk" value={item.label} maxLength={120} onChange={(event) => updateItem(item.id, { label: event.target.value })} placeholder="Nama barang" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input disabled={retryPending} label="Kuantitas" inputMode="decimal" value={item.quantity} onChange={(event) => updateItem(item.id, { quantity: event.target.value.replace(',', '.') })} />
                    <Input disabled={retryPending} label="Nominal produk" inputMode="numeric" value={money(item.amount)} onChange={(event) => updateItem(item.id, { amount: cleanAmount(event.target.value) })} />
                  </div>
                  <Select disabled={retryPending} label="Budget wajib" value={item.budgetId} onValueChange={(budgetId) => updateItem(item.id, { budgetId })} placeholder="Pilih satu budget" options={budgets.map((budget) => ({ value: budget.id, label: budget.name }))} />
                </Card>
              ))}

              <Card className="flex flex-col gap-3">
                <h3 className="font-semibold">Cocokkan jumlah</h3>
                <dl className="flex flex-col gap-2 text-sm">
                  <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Jumlah produk</dt><dd className="font-medium tabular-nums">{money(itemTotal)}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Total struk</dt><dd className="font-medium tabular-nums">{money(draft.total || '0')}</dd></div>
                </dl>
                {itemTotal === BigInt(draft.total || '0') && itemTotal > 0n
                  ? <p className="flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 className="size-4" aria-hidden="true" /> Jumlah sudah cocok.</p>
                  : <Alert title="Jumlah belum cocok">Koreksi nilai produk dan total struk sampai sama. Simpan akan aktif setelah selisih menjadi Rp 0.</Alert>}
                {draft.items.some((item) => !item.budgetId) ? <Alert title="Budget produk belum lengkap">Pilih satu budget untuk setiap produk sebelum menyimpan.</Alert> : null}
                {activeAccounts.length && budgets.length ? (
                  <Button disabled={!online || loadingOptions || saving || validationErrors.length > 0} onClick={() => void save()}>
                    {saving ? 'Menyimpan transaksi...' : retryPending ? 'Coba ulang simpan data yang sama' : 'Konfirmasi dan simpan transaksi'}
                  </Button>
                ) : null}
                <p className="text-xs text-muted-foreground">Semua produk akan masuk sebagai satu transaksi pengeluaran. Budget setiap produk dicatat sesuai pilihan di atas.</p>
              </Card>
            </section>
          ) : null}

          {rawOcr ? (
            <details className="rounded-xl border p-4 text-sm">
              <summary className="cursor-pointer font-medium">Lihat teks OCR untuk membantu koreksi</summary>
              <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">{rawOcr}</pre>
            </details>
          ) : null}

          {saved ? (
            <Card className="flex flex-col gap-3" role="status">
              <p className="font-semibold">Transaksi struk tersimpan.</p>
              <p className="text-sm text-muted-foreground">Satu transaksi pengeluaran dibuat dengan item dan budget pilihan Anda.</p>
              <Link className="font-medium underline underline-offset-4" href="/transactions/">Lihat data transaksi</Link>
              <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()}>Scan struk lain</Button>
            </Card>
          ) : null}

          {error ? <Toast message={error} /> : null}
          {validationErrors.length && draft.items.length ? <p className="sr-only" role="status">{validationErrors[0]}</p> : null}
        </main>
      </AppShell>
    </RequireAuth>
  );
}
