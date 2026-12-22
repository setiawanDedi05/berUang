'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CalendarDays, LogOut, Plus, Trash2, Users } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/core';
import { RequireAuth, useAuth } from '@/features/auth';
import { createPeriodService, type Period } from '@/features/period';
import { AppShell, Button, Card, DateRangePicker, Dialog, formatDisplayDate, formatDisplayDateRange, Input, LoadingState, Toast } from '@/shared';
import { useWorkspace } from './workspace-context';

function localDate(timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function humanize(cause: unknown, fallback: string): string {
  const message = cause instanceof Error ? cause.message : String(cause ?? '');
  if (message.includes('FORBIDDEN')) return 'Anda tidak memiliki izin untuk melakukan aksi ini.';
  if (message.includes('INVALID_REQUEST')) return 'Masukkan alamat email penerima yang valid.';
  if (message.includes('INVITE_SELF')) return 'Gunakan email anggota lain untuk undangan.';
  if (message.includes('STALE_VERSION')) return 'Workspace sudah berubah. Muat ulang lalu coba lagi.';
  if (message.includes('PERIOD_IN_USE')) return 'Periode ini sudah memiliki transaksi atau alokasi budget, jadi tidak dapat dihapus.';
  if (message.includes('PERIOD_NOT_FUTURE')) return 'Hanya periode mendatang yang dapat dihapus.';
  if (message.includes('PERIOD_OVERLAP')) return 'Rentang periode bertabrakan dengan periode yang sudah ada. Pilih tanggal lain.';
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
    leaveWorkspace,
    renameWorkspace,
  } = useWorkspace();
  const [periods, setPeriods] = useState<Period[]>([]);
  const [periodPage, setPeriodPage] = useState(1);
  const [periodsLoading, setPeriodsLoading] = useState(false);
  const [periodFormOpen, setPeriodFormOpen] = useState(false);
  const [periodDetail, setPeriodDetail] = useState<Period | null>(null);
  const [periodDeleteTarget, setPeriodDeleteTarget] = useState<Period | null>(null);
  const [periodStartDate, setPeriodStartDate] = useState('');
  const [periodEndDate, setPeriodEndDate] = useState('');
  const [periodSaving, setPeriodSaving] = useState(false);
  const [periodDeleteSaving, setPeriodDeleteSaving] = useState(false);
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMailto, setInviteMailto] = useState<string | null>(null);
  const [inviteSaving, setInviteSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'leave' | null>(null);
  const [actionSaving, setActionSaving] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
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
    setWorkspaceName(active?.name ?? '');
  }, [active?.id, active?.name]);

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

  async function sendInviteEmail() {
    const email = inviteEmail.trim().toLowerCase();
    if (!email || inviteSaving) return;
    setInviteSaving(true);
    try {
      await createInvite(email);
      const subject = 'Undangan bergabung ke workspace berUang';
      const body = `Kamu diundang untuk bergabung ke workspace berUang${active?.name ? ` “${active.name}”` : ''}.\n\nBuka ${window.location.origin}, lalu masuk dengan Google menggunakan alamat email ini. Undangan akan muncul setelah kamu masuk.\n\nUndangan berlaku selama 24 jam.`;
      setInviteMailto(`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
      setSuccess('Undangan dibuat. Buka draf email untuk mengirim pemberitahuan kepada penerima.');
      setError(null);
    } catch (cause) {
      setError(humanize(cause, 'Undangan email gagal dibuat.'));
    } finally {
      setInviteSaving(false);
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

  async function deleteFuturePeriod() {
    if (!active || !periodDeleteTarget || periodDeleteSaving) return;
    setPeriodDeleteSaving(true);
    try {
      await createPeriodService(getSupabaseBrowserClient).deleteFuture(
        active.id,
        periodDeleteTarget.id,
      );
      setPeriodDeleteTarget(null);
      setPeriodPage(1);
      setSuccess('Periode mendatang berhasil dihapus');
      setError(null);
      await loadPeriods();
    } catch (cause) {
      setError(humanize(cause, 'Periode gagal dihapus.'));
    } finally {
      setPeriodDeleteSaving(false);
    }
  }

  async function saveWorkspaceName() {
    const nextName = workspaceName.trim();
    if (!active || !nextName || nextName.length > 120 || workspaceSaving || nextName === active.name) return;
    setWorkspaceSaving(true);
    try {
      await renameWorkspace(nextName);
      setSuccess('Nama workspace berhasil diubah');
      setError(null);
    } catch (cause) {
      setError(humanize(cause, 'Nama workspace gagal diubah.'));
    } finally {
      setWorkspaceSaving(false);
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
            {active ? (
              <>
                <p className="mt-1 text-sm text-muted-foreground">{active.role}{active.archivedAt ? ' · Diarsipkan' : ''}</p>
                {canManage ? (
                  <form className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); void saveWorkspaceName(); }}>
                    <Input label="Nama workspace" value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} maxLength={120} required />
                    <Button type="submit" disabled={workspaceSaving || !workspaceName.trim() || workspaceName.trim() === active.name}>{workspaceSaving ? 'Menyimpan...' : 'Simpan nama'}</Button>
                  </form>
                ) : <p className="mt-1 font-medium">{active.name}</p>}
              </>
            ) : <p className="mt-1 font-medium">Memuat workspace...</p>}
          </Card>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2"><CalendarDays className="h-5 w-5" aria-hidden="true" /><h2 className="text-lg font-semibold">Periode</h2></div>
              {canManage ? <Button type="button" size="sm" onClick={() => setPeriodFormOpen(true)}><Plus className="h-4 w-4" aria-hidden="true" />Buat periode</Button> : null}
            </div>
            {activePeriod ? <p className="mt-3 rounded-lg bg-muted/50 p-3 text-sm">Periode aktif: <strong>{formatDisplayDateRange(activePeriod.startDate, activePeriod.endDate)}</strong></p> : null}
            {periodsLoading ? <div className="mt-3"><LoadingState label="Memuat periode..." /></div> : periods.length ? (
              <div className="mt-3 divide-y">
                {visiblePeriods.map((period) => {
                  const status = period.startDate > today ? 'Akan datang' : period.endDate < today ? 'Selesai' : 'Berjalan';
                  return <div key={period.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3"><div className="min-w-0"><p className="font-medium">{formatDisplayDateRange(period.startDate, period.endDate)}</p><p className="text-xs text-muted-foreground">{status}{period.startDate > today ? ' · Belum dimulai' : ' · Hanya lihat'}</p></div><div className="flex shrink-0 items-center justify-end gap-1"><Button type="button" size="sm" variant="ghost" onClick={() => setPeriodDetail(period)}>Lihat detail</Button>{canManage && period.status === 'open' && period.startDate > today ? <Button type="button" size="icon" variant="ghost" aria-label={`Hapus periode ${formatDisplayDateRange(period.startDate, period.endDate)}`} onClick={() => setPeriodDeleteTarget(period)}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button> : null}</div></div>;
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
                {canManage ? <Button type="button" size="sm" disabled={inviteSaving} onClick={() => setInviteDialogOpen(true)}>Undang Member</Button> : null}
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
            <p className="text-sm text-muted-foreground">Periode berikutnya bisa disiapkan sebelum periode aktif berakhir. Setup dompet disalin dengan saldo baru Rp0. Rentang periode yang sudah dibuat tidak dapat diedit dan tidak boleh bertabrakan.</p>
            <DateRangePicker label="Rentang periode" startDate={periodStartDate} endDate={periodEndDate} onChange={({ startDate, endDate }) => { setPeriodStartDate(startDate); setPeriodEndDate(endDate); }} />
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={periodSaving} onClick={() => setPeriodFormOpen(false)}>Batal</Button><Button type="button" disabled={!periodStartDate || !periodEndDate || periodSaving} onClick={() => void savePeriod()}>{periodSaving ? 'Menyimpan...' : 'Simpan periode'}</Button></div>
          </div>
        </Dialog>

        <Dialog open={periodDetail !== null} onClose={() => setPeriodDetail(null)} title="Detail periode">
          {periodDetail ? <div className="flex flex-col gap-3 text-sm"><div className="flex justify-between gap-3"><span className="text-muted-foreground">Tanggal mulai</span><span>{formatDisplayDate(periodDetail.startDate)}</span></div><div className="flex justify-between gap-3"><span className="text-muted-foreground">Tanggal selesai</span><span>{formatDisplayDate(periodDetail.endDate)}</span></div><div className="flex justify-between gap-3"><span className="text-muted-foreground">Versi</span><span>{periodDetail.version}</span></div><p className="pt-2 text-xs text-muted-foreground">Periode hanya dapat dilihat dan tidak dapat diedit.</p></div> : null}
        </Dialog>

        <Dialog open={periodDeleteTarget !== null} onClose={() => { if (!periodDeleteSaving) setPeriodDeleteTarget(null); }} title="Hapus periode mendatang?">
          {periodDeleteTarget ? <div className="flex flex-col gap-4"><p className="text-sm text-muted-foreground">Periode {formatDisplayDateRange(periodDeleteTarget.startDate, periodDeleteTarget.endDate)} akan dihapus beserta setup dompet kosong yang disalin untuk periode ini. Periode yang sudah memiliki transaksi atau alokasi budget tidak dapat dihapus.</p><div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={periodDeleteSaving} onClick={() => setPeriodDeleteTarget(null)}>Batal</Button><Button type="button" variant="destructive" disabled={periodDeleteSaving} onClick={() => void deleteFuturePeriod()}>{periodDeleteSaving ? 'Menghapus...' : 'Hapus periode'}</Button></div></div> : null}
        </Dialog>

        <Dialog open={inviteDialogOpen} onClose={() => { if (!inviteSaving) { setInviteDialogOpen(false); setInviteMailto(null); } }} title={inviteMailto ? 'Undangan siap dikirim' : 'Undang lewat email'}>
          {inviteMailto ? (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">Undangan untuk {inviteEmail.trim().toLowerCase()} sudah aktif selama 24 jam. Kirim draf email agar penerima tahu untuk masuk dengan Google memakai alamat email tersebut.</p>
              <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => { setInviteDialogOpen(false); setInviteMailto(null); setInviteEmail(''); }}>Selesai</Button><Button type="button" onClick={() => { window.location.href = inviteMailto; }}>Buka aplikasi email</Button></div>
            </div>
          ) : <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">Undangan akan terikat ke email ini. Penerima perlu masuk dengan Google memakai email yang sama, lalu menerima undangan di berUang.</p>
            <Input label="Email penerima" type="email" autoComplete="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="nama@example.com" required />
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={inviteSaving} onClick={() => setInviteDialogOpen(false)}>Batal</Button><Button type="button" disabled={!inviteEmail.trim() || inviteSaving} onClick={() => void sendInviteEmail()}>{inviteSaving ? 'Menyiapkan...' : 'Buat email undangan'}</Button></div>
          </div>}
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
