'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BellRing, Pencil, Plus } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth } from '@/features/auth';
import { useWorkspace } from '@/features/workspace';
import { AppShell, Button, Card, Dialog, Input, LoadingState } from '@/shared';
import { createReminderService, type MonthlyReminder } from '../reminder-service';

const currency = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric',
  });
}

function formatAmount(value: string) {
  try { return `Rp ${currency.format(BigInt(value))}`; } catch { return 'Nominal tidak valid'; }
}

export function RemindersView() {
  const { active, loading: workspaceLoading } = useWorkspace();
  const [items, setItems] = useState<MonthlyReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<MonthlyReminder | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [day, setDay] = useState('1');
  const requestSequence = useRef(0);
  const loadedWorkspace = useRef<string | null>(null);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (!active) { loadedWorkspace.current = null; setItems([]); setLoading(false); return; }
    if (loadedWorkspace.current !== active.id) {
      loadedWorkspace.current = active.id;
      setItems([]);
      setError(null);
    }
    setLoading(true);
    try {
      const next = await createReminderService(getSupabaseBrowserClient).list(active.id);
      if (requestId !== requestSequence.current) return;
      setItems(next);
      setError(null);
    } catch {
      if (requestId === requestSequence.current) setError('Daftar tagihan gagal dimuat. Periksa koneksi lalu coba lagi.');
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [active]);

  useEffect(() => { void load(); }, [load]);

  function openCreate() {
    setEditing(null); setName(''); setAmount(''); setNote(''); setDay('1'); setDialogOpen(true);
  }

  function openEdit(item: MonthlyReminder) {
    setEditing(item); setName(item.template.name); setAmount(item.template.amount ?? '');
    setNote(item.template.note ?? ''); setDay(String(item.dayOfMonth)); setDialogOpen(true);
  }

  async function save() {
    if (!active) return;
    const amountDigits = amount.replace(/[^0-9]/g, '');
    if (!name.trim() || !/^(?:[1-9]|[12][0-9]|3[01])$/.test(day)
      || (amountDigits && BigInt(amountDigits) <= 0n)) {
      setError('Isi nama, tanggal 1–31, dan nominal yang lebih dari nol bila ada.');
      return;
    }
    setSaving(true); setError(null);
    try {
      await createReminderService(getSupabaseBrowserClient).save(active.id, {
        id: editing?.id,
        dayOfMonth: Number(day),
        template: { name: name.trim(), amount: amountDigits || null, note: note.trim() || null, budgetId: null },
      });
      setDialogOpen(false);
      await load();
    } catch {
      setError('Tagihan gagal disimpan. Muat ulang workspace lalu coba lagi.');
    } finally { setSaving(false); }
  }

  return (
    <RequireAuth>
      <AppShell title="Tagihan bulanan">
        <div className="mx-auto flex max-w-[800px] flex-col gap-4">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">Pengingat tagihan</h2><p className="mt-1 text-sm text-muted-foreground">Pengingat membuka formulir Catat. Transaksi hanya disimpan setelah Anda mengonfirmasi.</p></div>
              <Button type="button" disabled={!active || Boolean(active.archivedAt)} onClick={openCreate}><Plus className="mr-2 h-4 w-4" aria-hidden="true" />Tambah tagihan</Button>
            </div>
          </Card>
          {workspaceLoading || (active && loading) ? <LoadingState label="Memuat tagihan..." /> : null}
          {error ? <Card><p role="alert" className="text-sm text-destructive">{error}</p></Card> : null}
          {!workspaceLoading && !active ? <Card><h3 className="font-semibold">Pilih workspace terlebih dahulu</h3><p className="mt-1 text-sm text-muted-foreground">Pilih workspace untuk melihat tagihan bulanan.</p></Card> : null}
          {!workspaceLoading && !loading && active && !items.length ? <Card><h3 className="font-semibold">Belum ada tagihan bulanan</h3><p className="mt-1 text-sm text-muted-foreground">Tambahkan nama, nominal opsional dan hari jatuh tempo.</p></Card> : null}
          {!loading ? items.map((item) => {
            const params = new URLSearchParams({ note: item.template.name });
            if (item.template.amount) params.set('amount', item.template.amount);
            if (item.template.budgetId) params.set('budget_id', item.template.budgetId);
            return <Card key={item.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1"><h3 className="font-semibold">{item.template.name}</h3><p className="mt-1 text-sm text-muted-foreground">Jatuh tempo {formatDate(item.nextDueDate)} · setiap tanggal {item.dayOfMonth}</p>{item.template.amount ? <p className="mt-1 text-sm tabular-nums">{formatAmount(item.template.amount)}</p> : <p className="mt-1 text-sm text-muted-foreground">Nominal belum diatur</p>}{item.template.note ? <p className="mt-1 text-sm text-muted-foreground">{item.template.note}</p> : null}</div>
                <Button type="button" size="icon" variant="ghost" disabled={Boolean(active?.archivedAt)} aria-label={`Ubah tagihan ${item.template.name}`} onClick={() => openEdit(item)}><Pencil className="h-4 w-4" aria-hidden="true" /></Button>
              </div>
              <Link className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-accent" href={`/transactions/?${params.toString()}`}><BellRing className="h-4 w-4" aria-hidden="true" />Buka Catat</Link>
            </Card>;
          }) : null}
          <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? 'Ubah tagihan' : 'Tambah tagihan'}>
            <div className="flex flex-col gap-4">
              <Input label="Nama tagihan" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} autoFocus />
              <Input label="Nominal (opsional)" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^0-9]/g, ''))} hint="Nominal akan terisi di formulir dan masih bisa diubah." />
              <Input label="Tanggal bulanan" type="number" min={1} max={31} value={day} onChange={(event) => setDay(event.target.value)} hint="Tanggal 29–31 bergeser ke hari terakhir bulan yang lebih pendek." />
              <Input label="Catatan untuk formulir (opsional)" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
              <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>Batal</Button><Button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'Menyimpan...' : 'Simpan'}</Button></div>
            </div>
          </Dialog>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
