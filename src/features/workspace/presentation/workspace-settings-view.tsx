'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CalendarDays, Copy, LogOut, Plus, Users } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createPeriodService, type Period } from '@/features/period';
import { AppShell, Button, Card, DateRangePicker, Dialog, LoadingState, Toast } from '@/shared';
import { useWorkspace } from './workspace-context';

function localDate(timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function humanize(cause: unknown, fallback: string): string {
  const message = cause instanceof Error ? cause.message : String(cause ?? '');
  if (message.includes('FORBIDDEN')) return 'Anda tidak memiliki izin untuk melakukan aksi ini.';
  if (message.includes('PERIOD_OVERLAP')) return 'Rentang periode bertabrakan dengan periode yang sudah ada. Pilih tanggal lain.';
  if (message.includes('PERIOD_ACTIVE')) return 'Periode aktif belum berakhir. Buat periode baru setelah tanggal selesai.';
  if (message.toLowerCase().includes('network') || message.toLowerCase().includes('fetch')) {
    return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  }
  return fallback;
}

export function WorkspaceSettingsView() {
  const router = useRouter();
  const { profile, session } = useAuth();
  const {
    active,
    members,
    membersLoading,
    createInvite,
    replaceInvite,
    leaveWorkspace,
  } = useWorkspace();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [periodPage, setPeriodPage] = useState(1);
  const [periodsLoading, setPeriodsLoading] = useState(false);
  const [periodFormOpen, setPeriodFormOpen] = useState(false);
  const [periodDetail, setPeriodDetail] = useState<Period | null>(null);
  const [periodStartDate, setPeriodStartDate] = useState('');
  const [periodEndDate, setPeriodEndDate] = useState('');
  const [periodSaving, setPeriodSaving] = useState(false);
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteSaving, setInviteSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'leave' | null>(null);
  const [actionSaving, setActionSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const periodRequestSequence = useRef(0);

  const loadPeriods = useCallback(async () => {
    const requestId = ++periodRequestSequence.current;
    if (!active) {
      setPeriods([]);
      setPeriodsLoading(false);
      return;
    }
    setPeriodsLoading(true);
    try {
      const nextPeriods = await createPeriodService(getSupabaseBrowserClient).list(active.id);
      if (requestId !== periodRequestSequence.current) return;
      setPeriods(nextPeriods);
      setError(null);
    } catch (cause) {
      if (requestId === periodRequestSequence.current) setError(humanize(cause, 'Periode gagal dimuat.'));
    } finally {
      if (requestId === periodRequestSequence.current) setPeriodsLoading(false);
    }
  }, [active]);

  useEffect(() => {
    setPeriodPage(1);
    setPeriodStartDate('');
    setPeriodEndDate('');
    void loadPeriods();
  }, [loadPeriods]);

  useEffect(() => {
    if (!error && !success) return;
    const timer = window.setTimeout(() => {
      setError(null);
      setSuccess(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [error, success]);

  const today = active ? localDate(active.timezone) : '';
  const activePeriod = useMemo(
    () => periods.find((period) => period.status === 'open' && period.startDate <= today && period.endDate >= today) ?? null,
    [periods, today],
  );
  const periodPageSize = 5;
  const periodPageCount = Math.max(1, Math.ceil(periods.length / periodPageSize));
  const visiblePeriods = periods.slice((periodPage - 1) * periodPageSize, periodPage * periodPageSize);
  const canManage = Boolean(active && active.role === 'owner' && !active.archivedAt);

  async function createInviteLink(replace = false) {
    setInviteSaving(true);
    try {
      const token = replace ? await replaceInvite() : await createInvite();
      setInviteLink(`${window.location.origin}/join/?token=${encodeURIComponent(token)}`);
      setInviteDialogOpen(true);
      setSuccess(replace ? 'Tautan undangan dibuat ulang' : 'Tautan undangan dibuat');
      setError(null);
    } catch (cause) {
      setError(humanize(cause, 'Tautan undangan gagal dibuat.'));
    } finally {
      setInviteSaving(false);
    }
  }

  async function copyInviteLink() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setSuccess('Tautan disalin');
      setError(null);
    } catch {
      setError('Tautan tidak dapat disalin. Salin manual dari teks yang tampil.');
    }
  }

  async function savePeriod() {
    if (!active || !periodStartDate || !periodEndDate || periodSaving) return;
    if (periodEndDate < periodStartDate) {
      setError('Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    if (periods.some((period) => period.startDate <= periodEndDate && period.endDate >= periodStartDate)) {
      setError('Rentang periode bertabrakan dengan periode yang sudah ada. Pilih tanggal lain.');
      return;
    }
    setPeriodSaving(true);
    try {
      await createPeriodService(getSupabaseBrowserClient).define(active.id, {
        startDate: periodStartDate,
        endDate: periodEndDate,
      });
      setPeriodFormOpen(false);
      setPeriodPage(1);
      setSuccess('Periode berhasil dibuat');
      await loadPeriods();
    } catch (cause) {
      setError(humanize(cause, 'Periode gagal disimpan.'));
    } finally {
      setPeriodSaving(false);
    }
  }

  async function confirmWorkspaceAction() {
    if (!confirmAction || actionSaving) return;
    setActionSaving(true);
    try {
      await leaveWorkspace();
      setConfirmAction(null);
      await router.replace('/');
    } catch (cause) {
      setError(humanize(cause, 'Gagal keluar dari workspace.'));
    } finally {
      setActionSaving(false);
    }
  }

  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';

  return (
    <RequireAuth>
      <AppShell title="Pengaturan workspace" userLabel={displayName}>
      <div className="mx-auto flex max-w-[800px] flex-col gap-5">
        <Card>
          <h2 className="text-lg font-semibold">Ruang aktif</h2>
          <p className="mt-1 font-medium">{active?.name ?? 'Memuat workspace...'}</p>
          {active ? <p className="text-sm text-muted-foreground">{active.role}{active.archivedAt ? ' · Diarsipkan' : ''}</p> : null}
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2"><CalendarDays className="h-5 w-5" aria-hidden="true" /><h2 className="text-lg font-semibold">Periode</h2></div>
            {canManage && !activePeriod ? <Button type="button" size="sm" onClick={() => setPeriodFormOpen(true)}><Plus className="h-4 w-4" aria-hidden="true" />Buat periode</Button> : null}
          </div>
          {activePeriod ? <p className="mt-3 rounded-lg bg-muted/50 p-3 text-sm">Periode aktif: <strong>{activePeriod.startDate} – {activePeriod.endDate}</strong></p> : null}
          {periodsLoading ? <div className="mt-3"><LoadingState label="Memuat periode..." /></div> : periods.length ? (
            <div className="mt-3 divide-y">
              {visiblePeriods.map((period) => {
                const status = period.startDate > today ? 'Akan datang' : period.endDate < today ? 'Selesai' : 'Berjalan';
                return <div key={period.id} className="flex items-center justify-between gap-3 py-3"><div><p className="font-medium">{period.startDate} – {period.endDate}</p><p className="text-xs text-muted-foreground">{status} · Hanya lihat</p></div><Button type="button" size="sm" variant="ghost" onClick={() => setPeriodDetail(period)}>Lihat detail</Button></div>;
              })}
            </div>
          ) : !periodsLoading ? <p className="mt-3 text-sm text-muted-foreground">Belum ada periode yang diatur.</p> : null}
          {!periodsLoading && periodPageCount > 1 ? (
            <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3">
              <Button type="button" size="icon" variant="secondary" aria-label="Halaman periode sebelumnya" disabled={periodPage === 1} onClick={() => setPeriodPage((page) => Math.max(1, page - 1))}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <span className="text-sm text-muted-foreground">Halaman {periodPage} dari {periodPageCount}</span>
              <Button type="button" size="icon" variant="secondary" aria-label="Halaman periode berikutnya" disabled={periodPage === periodPageCount} onClick={() => setPeriodPage((page) => Math.min(periodPageCount, page + 1))}>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          {!canManage && !active?.archivedAt && !activePeriod ? <p className="mt-2 text-sm text-muted-foreground">Hubungi owner untuk mengatur periode.</p> : null}
        </Card>

        {active?.type === 'shared' ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2"><Users className="h-5 w-5" aria-hidden="true" /><h2 className="text-lg font-semibold">Anggota workspace</h2></div>
              {canManage ? <Button type="button" size="sm" disabled={inviteSaving} onClick={() => void createInviteLink()}>{inviteSaving ? 'Membuat...' : 'Buat tautan undangan'}</Button> : null}
            </div>
            {membersLoading ? <div className="mt-3"><LoadingState label="Memuat anggota..." /></div> : (
              <div className="mt-3 divide-y">
                {members.map((member) => <div key={member.userId} className="py-3"><p className="font-medium">{member.displayName}</p><p className="text-sm text-muted-foreground">{member.isPrimaryOwner ? 'Owner utama' : member.role === 'owner' ? 'Owner' : 'Anggota'}</p></div>)}
              </div>
            )}
          </Card>
        ) : null}

        {active?.type === 'shared' && active.role === 'member' && !active.archivedAt ? (
          <Card>
            <h2 className="text-lg font-semibold">Keluar dari workspace</h2>
            <p className="mt-1 text-sm text-muted-foreground">Anda akan kehilangan akses ke anggota, transaksi, dan budget bersama.</p>
            <Button type="button" className="mt-3" variant="destructive" onClick={() => setConfirmAction('leave')}><LogOut className="h-4 w-4" aria-hidden="true" />Keluar workspace</Button>
          </Card>
        ) : null}
      </div>

      <Dialog open={periodFormOpen} onClose={() => { if (!periodSaving) setPeriodFormOpen(false); }} title="Buat periode">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Periode yang sudah dibuat tidak dapat diedit. Pastikan rentang tanggal benar dan tidak bertabrakan.</p>
          <DateRangePicker label="Rentang periode" startDate={periodStartDate} endDate={periodEndDate} onChange={({ startDate, endDate }) => { setPeriodStartDate(startDate); setPeriodEndDate(endDate); }} />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={periodSaving} onClick={() => setPeriodFormOpen(false)}>Batal</Button><Button type="button" disabled={!periodStartDate || !periodEndDate || periodSaving} onClick={() => void savePeriod()}>{periodSaving ? 'Menyimpan...' : 'Simpan periode'}</Button></div>
        </div>
      </Dialog>

      <Dialog open={periodDetail !== null} onClose={() => setPeriodDetail(null)} title="Detail periode">
        {periodDetail ? <div className="flex flex-col gap-3 text-sm"><div className="flex justify-between gap-3"><span className="text-muted-foreground">Tanggal mulai</span><span>{periodDetail.startDate}</span></div><div className="flex justify-between gap-3"><span className="text-muted-foreground">Tanggal selesai</span><span>{periodDetail.endDate}</span></div><div className="flex justify-between gap-3"><span className="text-muted-foreground">Versi</span><span>{periodDetail.version}</span></div><p className="pt-2 text-xs text-muted-foreground">Periode hanya dapat dilihat dan tidak dapat diedit.</p></div> : null}
      </Dialog>

      <Dialog open={inviteDialogOpen} onClose={() => setInviteDialogOpen(false)} title="Tautan undangan">
        {inviteLink ? <p className="break-all rounded-lg bg-muted/50 p-3 text-sm">{inviteLink}</p> : null}
        <div className="mt-4 flex flex-col gap-2"><Button type="button" onClick={() => void copyInviteLink()}><Copy className="h-4 w-4" aria-hidden="true" />Salin tautan</Button><Button type="button" variant="secondary" disabled={inviteSaving} onClick={() => void createInviteLink(true)}>{inviteSaving ? 'Membuat ulang...' : 'Buat ulang tautan'}</Button></div>
      </Dialog>

      <Dialog open={confirmAction !== null} onClose={() => { if (!actionSaving) setConfirmAction(null); }} title="Keluar workspace?">
        <p className="text-sm text-muted-foreground">Anda akan kehilangan akses ke workspace ini.</p>
        <div className="mt-5 flex justify-end gap-2"><Button type="button" variant="secondary" disabled={actionSaving} onClick={() => setConfirmAction(null)}>Batal</Button><Button type="button" variant="destructive" disabled={actionSaving} onClick={() => void confirmWorkspaceAction()}>{actionSaving ? 'Memproses...' : 'Keluar'}</Button></div>
      </Dialog>

      {error ? <Toast message={error} tone="error" /> : null}
      {success ? <Toast message={success} tone="success" /> : null}
      </AppShell>
    </RequireAuth>
  );
}
