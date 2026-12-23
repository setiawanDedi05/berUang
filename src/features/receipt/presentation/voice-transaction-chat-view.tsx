'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Mic, MicOff, Plus, Send, Trash2 } from 'lucide-react';
import { Alert, AppShell, Button, Card, DatePicker, Input, LoadingState, Select, Toast } from '@/shared';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createAccountService, type Account } from '@/features/account';
import { createBudgetService, type Budget } from '@/features/budget';
import { createPeriodService } from '@/features/period';
import { useWorkspace } from '@/features/workspace';
import { usePwa } from '@/features/pwa';
import { createTransactionService } from '@/features/transaction';
import { parseSpokenItems } from '../application/parse-voice-items';
import type { SpokenItem } from '../application/parse-voice-items';
import type { StartLocalVoice } from '../domain/voice-speech-port';

interface VoiceItemDraft extends SpokenItem {
  id: string;
}

const currentDate = () => new Date().toLocaleDateString('sv-SE');

function formatMoney(amount: string | bigint): string {
  try {
    return `Rp ${BigInt(amount).toLocaleString('id-ID')}`;
  } catch {
    return 'Rp 0';
  }
}

function amountFromInput(value: string): string {
  return value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '') || '0';
}

function toDraft(item: SpokenItem): VoiceItemDraft {
  return { ...item, id: crypto.randomUUID() };
}

export function VoiceTransactionChatView({ startVoice }: { startVoice: StartLocalVoice }) {
  const { profile, session } = useAuth();
  const { active } = useWorkspace();
  const { online } = usePwa();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [periodReady, setPeriodReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(currentDate());
  const [items, setItems] = useState<VoiceItemDraft[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [pendingMessages, setPendingMessages] = useState<{ id: string; text: string }[]>([]);
  const [conversation, setConversation] = useState<{ role: 'assistant' | 'user'; text: string }[]>([
    { role: 'assistant', text: 'Sebut satu atau beberapa barang dalam satu rekaman. Ulangi pola “nama barang, nominal, dari nama budget” untuk setiap barang. Kata “budget” boleh disebut atau dihilangkan. Contoh: “indomie goreng sepuluh ribu dari makan, minyak goreng dua puluh ribu dari dapur”.' },
  ]);
  const [speechStatus, setSpeechStatus] = useState('');
  const [speechError, setSpeechError] = useState('');
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retryPending, setRetryPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopSpeech = useRef<(() => void) | null>(null);
  const idempotencyKey = useRef(crypto.randomUUID());

  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archivedAt), [accounts]);
  const total = useMemo(() => items.reduce((sum, item) => /^\d+$/.test(item.amount) ? sum + BigInt(item.amount) : sum, 0n), [items]);
  const invalidItems = items.some((item) => !item.label.trim() || !/^\d+$/.test(item.amount) || BigInt(item.amount || '0') <= 0n);

  const loadOptions = useCallback(async () => {
    if (!active) return;
    setLoading(true);
    setError(null);
    try {
      const periods = await createPeriodService(getSupabaseBrowserClient).list(active.id);
      const period = periods.find((candidate) => candidate.status === 'open' && candidate.startDate <= date && candidate.endDate >= date);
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
      setAccountId((current) => nextAccounts.some((account) => account.id === current && !account.archivedAt) ? current : '');
    } catch {
      setError('Rekening dan budget gagal dimuat. Coba muat ulang halaman.');
    } finally {
      setLoading(false);
    }
  }, [active, date]);

  useEffect(() => { void loadOptions(); }, [loadOptions]);
  useEffect(() => () => stopSpeech.current?.(), []);

  function processUtterance(text: string, fromSpeech: boolean, addUserMessage = true) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const result = parseSpokenItems(trimmed, budgets);
    if (addUserMessage) setConversation((messages) => [...messages, { role: 'user', text: trimmed }]);
    setSpeechError('');
    if (result.errors.length) {
      setSpeechError(result.errors.join(' '));
      setConversation((messages) => [...messages, { role: 'assistant', text: 'Saya belum menambahkan item. Periksa nama budget dan nominal, lalu ulangi atau koreksi kalimatnya.' }]);
      return;
    }
    setItems((current) => [...current, ...result.items.map(toDraft)]);
    setSaved(false);
    setRetryPending(false);
    setConversation((messages) => [...messages, {
      role: 'assistant',
      text: `Saya tambahkan ${result.items.length} item. Periksa nama dan nominal sebelum menyimpan satu transaksi.${result.warnings.length ? ` ${result.warnings.join(' ')}` : ''}`,
    }]);
    if (fromSpeech) setSpeechStatus('Ucapan sudah diproses di perangkat.');
  }

  async function recordVoice() {
    if (retryPending || saving) return;
    if (listening) {
      setSpeechStatus('Mengakhiri rekaman suara...');
      stopSpeech.current?.();
      return;
    }
    setSpeechError('');
    setSpeechStatus('Memeriksa dukungan suara lokal...');
    try {
      stopSpeech.current = await startVoice({
        onTranscript: (text) => {
          setConversation((messages) => [...messages, { role: 'user', text: text.trim() }]);
          if (!periodReady) {
            setPendingMessages((messages) => [...messages, { id: crypto.randomUUID(), text }]);
            setConversation((messages) => [...messages, { role: 'assistant', text: 'Pesan tetap terlihat di percakapan. Atur periode aktif, lalu proses pesan ini.' }]);
            setSpeechStatus('Ucapan dikenali dan ditampilkan di percakapan. Pesan bisa diproses setelah periode aktif tersedia.');
            return;
          }
          processUtterance(text, true, false);
        },
        onStatus: setSpeechStatus,
        onError: setSpeechError,
        onEnd: () => {
          setListening(false);
          stopSpeech.current = null;
        },
      });
      setListening(true);
    } catch (cause) {
      setSpeechStatus('');
      setSpeechError(cause instanceof Error ? cause.message : 'Suara belum tersedia. Pastikan browser mendukung pengenalan suara.');
    }
  }

  function sendChatMessage() {
    const text = chatDraft.trim();
    if (!text || retryPending) return;
    setChatDraft('');
    if (!periodReady) {
      setConversation((messages) => [...messages, { role: 'user', text }]);
      setPendingMessages((messages) => [...messages, { id: crypto.randomUUID(), text }]);
      setConversation((messages) => [...messages, { role: 'assistant', text: 'Pesan tetap terlihat di percakapan. Atur periode aktif, lalu proses pesan ini.' }]);
      return;
    }
    processUtterance(text, false);
  }

  async function saveTransaction() {
    if (!active || !online || !accountId || !periodReady || !items.length || invalidItems || saving) return;
    setSaving(true);
    setError(null);
    try {
      await createTransactionService(getSupabaseBrowserClient).postVoice(active.id, {
        accountId,
        amount: total.toString(),
        date,
        key: idempotencyKey.current,
        items: items.map((item) => ({ label: item.label.trim(), amount: item.amount, budgetId: item.budgetId })),
      });
      setSaved(true);
      setRetryPending(false);
      setItems([]);
      setConversation((messages) => [...messages, { role: 'assistant', text: 'Transaksi tersimpan. Anda bisa mencatat item lain.' }]);
      idempotencyKey.current = crypto.randomUUID();
    } catch (cause) {
      const status = cause && typeof cause === 'object' ? (cause as { status?: unknown }).status : undefined;
      const message = cause instanceof Error ? cause.message.toLowerCase() : '';
      if (message.includes('idempotency_conflict')) {
        setRetryPending(true);
        setError('Hasil transaksi belum bisa dipastikan. Muat ulang histori transaksi sebelum mencoba lagi.');
      } else if (typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429) {
        idempotencyKey.current = crypto.randomUUID();
        setRetryPending(false);
        setError('Transaksi belum tersimpan. Periksa rekening dan pemetaan budget lalu coba lagi.');
      } else {
        setRetryPending(true);
        setError('Hasil simpan belum pasti. Coba ulang dengan tombol yang sama; jangan ubah item dulu.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <RequireAuth>
      <AppShell title="Catat lewat suara" userLabel={profile?.displayName ?? session?.user.email ?? 'Pengguna'}>
        <main className="mx-auto flex max-w-2xl flex-col gap-4 pb-8">
          <div className="flex items-center gap-3">
            <Link href="/transactions/" aria-label="Kembali ke transaksi" className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"><ArrowLeft aria-hidden="true" /></Link>
            <div><p className="text-sm text-muted-foreground">Chat pencatatan transaksi</p><h2 className="text-xl font-semibold">Catat beberapa item</h2></div>
          </div>

          <Card aria-label="Percakapan pencatatan transaksi" className="flex min-h-48 flex-col gap-3">
            {conversation.map((message, index) => (
              <div key={`${index}-${message.role}`} className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'user' ? 'self-end rounded-tr-sm border' : 'self-start rounded-tl-sm bg-muted/50'}`}>
                {message.role === 'assistant' ? <p className="mb-1 text-xs font-semibold">Asisten pencatatan</p> : null}
                {message.text}
              </div>
            ))}
            {pendingMessages.map((message) => (
              <div key={message.id} className="flex flex-col gap-2 self-start rounded-xl border bg-card p-3">
                {periodReady ? (
                  <Button type="button" size="sm" disabled={retryPending} onClick={() => {
                    setPendingMessages((current) => current.filter((candidate) => candidate.id !== message.id));
                    processUtterance(message.text, false, false);
                  }}>Proses pesan</Button>
                ) : <p className="text-xs text-muted-foreground">Menunggu periode aktif agar pesan bisa dipetakan.</p>}
              </div>
            ))}
            {speechStatus ? <p className="text-xs text-muted-foreground" aria-live="polite">{speechStatus}</p> : null}
            <div className="mt-2 flex items-end gap-2 border-t pt-3">
              <textarea
                aria-label="Tulis item transaksi"
                value={chatDraft}
                disabled={retryPending}
                onChange={(event) => setChatDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    sendChatMessage();
                  }
                }}
                placeholder="produk a - 5000 - makan"
                rows={1}
                className="field-control min-h-11 min-w-0 flex-1 resize-y"
              />
              {chatDraft.trim() ? <Button type="button" size="icon" aria-label="Kirim pesan" title="Kirim pesan" disabled={retryPending} onClick={sendChatMessage}><Send aria-hidden="true" /></Button> : null}
              {listening ? <span className="sr-only" aria-live="polite">Merekam... tekan mikrofon lagi untuk mengakhiri.</span> : null}
              <Button
                type="button"
                size="icon"
                className="size-14 rounded-full"
                variant={listening ? 'destructive' : 'primary'}
                aria-label={listening ? 'Akhiri rekaman suara' : 'Mulai rekaman suara'}
                aria-pressed={listening}
                title={listening ? 'Akhiri rekaman suara' : 'Mulai rekaman suara'}
                disabled={retryPending || loading || saving}
                onClick={() => void recordVoice()}
              >
                {listening ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Jika mode lokal tidak tersedia, browser dapat memproses audio secara online.</p>
            {speechError ? <Alert title="Ucapan belum diproses">{speechError}</Alert> : null}
          </Card>

          {!online ? <Alert title="Perlu koneksi internet">Item belum menjadi transaksi. Sambungkan internet sebelum menyimpan.</Alert> : null}
          {loading ? <LoadingState label="Memuat rekening dan budget..." /> : null}
          {!loading && active && !periodReady ? <Alert title="Periode belum siap">Atur periode aktif sebelum mencatat transaksi.</Alert> : null}
          {!loading && periodReady && !budgets.length ? <Alert title="Belum ada budget">Item tetap bisa dicatat tanpa budget. Budget bisa dipilih jika tersedia.</Alert> : null}

          {items.length ? (
            <section className="flex flex-col gap-3" aria-labelledby="voice-items-title">
              <div className="flex items-center justify-between gap-3">
                <h3 id="voice-items-title" className="font-semibold">Item transaksi ({items.length})</h3>
                <Button type="button" variant="secondary" size="sm" disabled={retryPending} onClick={() => setItems((current) => [...current, { id: crypto.randomUUID(), label: '', amount: '0', budgetId: '' }])}><Plus aria-hidden="true" /> Tambah item</Button>
              </div>
              {items.map((item, index) => (
                <Card key={item.id} className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-semibold">Item {index + 1}</h4><Button type="button" variant="ghost" size="sm" disabled={retryPending} aria-label={`Hapus item ${index + 1}`} onClick={() => setItems((current) => current.filter((candidate) => candidate.id !== item.id))}><Trash2 aria-hidden="true" /> Hapus</Button></div>
                  <Input disabled={retryPending} label="Nama barang" value={item.label} maxLength={120} onChange={(event) => setItems((current) => current.map((candidate) => candidate.id === item.id ? { ...candidate, label: event.target.value } : candidate))} />
                  <Input disabled={retryPending} label="Harga" inputMode="numeric" value={formatMoney(item.amount)} onChange={(event) => setItems((current) => current.map((candidate) => candidate.id === item.id ? { ...candidate, amount: amountFromInput(event.target.value), amountWarning: amountFromInput(event.target.value) === '0' ? candidate.amountWarning : undefined } : candidate))} />
                  <Select disabled={retryPending} label="Budget item (opsional)" value={item.budgetId ?? ''} onValueChange={(budgetId) => setItems((current) => current.map((candidate) => candidate.id === item.id ? { ...candidate, budgetId: budgetId || null, budgetWarning: undefined } : candidate))} placeholder="Tanpa budget" options={budgets.map((budget) => ({ value: budget.id, label: budget.name }))} />
                  {item.amountWarning ? <p role="status" className="text-sm text-muted-foreground">{item.amountWarning}</p> : null}
                  {item.budgetWarning && !item.budgetId ? <p role="status" className="text-sm text-muted-foreground">{item.budgetWarning}</p> : null}
                </Card>
              ))}

              <Card className="flex flex-col gap-3">
                <Select disabled={retryPending} label="Rekening pembayaran" value={accountId} onValueChange={setAccountId} placeholder="Pilih rekening" options={activeAccounts.map((account) => ({ value: account.id, label: account.name }))} />
                {retryPending ? <Input disabled label="Tanggal transaksi" value={date} /> : <DatePicker label="Tanggal transaksi" value={date} onChange={setDate} />}
                <div className="flex justify-between gap-3 border-t pt-3 text-sm"><span className="text-muted-foreground">Total satu transaksi</span><strong className="tabular-nums">{formatMoney(total)}</strong></div>
                <Button disabled={!online || loading || saving || !accountId || invalidItems || !items.length || retryPending} onClick={() => void saveTransaction()}>
                  {saving ? 'Menyimpan...' : retryPending ? 'Coba ulang simpan item yang sama' : 'Konfirmasi dan simpan transaksi'}
                </Button>
                <p className="text-xs text-muted-foreground">Semua item menjadi satu transaksi. Budget disimpan per item; rekaman audio dan teks ucapan tidak disimpan.</p>
              </Card>
            </section>
          ) : null}

          {saved ? <Card role="status" className="flex flex-col gap-2"><div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-5" aria-hidden="true" /> Transaksi tersimpan</div><Link className="text-sm font-medium underline underline-offset-4" href="/transactions/">Lihat transaksi</Link></Card> : null}
          {error ? <Toast message={error} /> : null}
        </main>
      </AppShell>
    </RequireAuth>
  );
}
