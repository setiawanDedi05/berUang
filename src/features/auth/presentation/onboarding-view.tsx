'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Plus, Ticket, Settings } from 'lucide-react';
import { AppShell, useTheme } from '@/shared';
import { useAuth } from './auth-context';
import { RequireAuth } from './auth-guard';
import { useWorkspace } from '@/features/workspace';
import { useState } from 'react';

export function OnboardingView() {
  const { profile, session } = useAuth();
  const { workspaces, active, loading, error, create, select, createInvite, replaceInvite } = useWorkspace();
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<'personal' | 'shared'>('personal');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { resolvedTheme } = useTheme();
  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';

  const mascotSrc =
    resolvedTheme === 'dark'
      ? '/mascot/onboarding-dark.svg'
      : '/mascot/onboarding-light.svg';

  return (
    <RequireAuth>
      <AppShell title="Mulai bersama berUang" userLabel={displayName}>
        <div className="mx-auto flex max-w-[520px] flex-col gap-6">
          <section className="flex flex-col items-center gap-4 rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-6 text-center">
            <Image
              src={mascotSrc}
              alt="Maskot beruang berUang menyambut onboarding"
              width={96}
              height={96}
              className="h-24 w-24"
            />
            <div className="flex flex-col gap-1">
              <h2 className="text-[20px] font-semibold text-[var(--ink)]">
                Halo, {displayName}
              </h2>
              <p className="text-[14px] text-[var(--sub)]">
                Pisahkan uang pribadi dan keluarga. Pilih tempat untuk mulai mencatat.
              </p>
            </div>

            <div className="flex w-full flex-col gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--ink)] px-4 text-[14px] font-medium text-[var(--paper)] transition-opacity hover:opacity-85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Buat workspace</span>
              </button>
              <button
                type="button"
                disabled
                aria-describedby="bu02-hint"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] opacity-55"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                <span>Pakai kode undangan (hadir di BU-03)</span>
              </button>
              {error ? <p role="alert" className="text-[12px] text-red-700">{error}</p> : null}
              {loading ? <p className="text-[12px] text-[var(--sub)]">Memuat workspace...</p> : null}
            </div>
          </section>

          {workspaces.length > 0 ? <section className="rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-5">
            <h2 className="text-[16px] font-semibold">Workspace Anda</h2>
            <div className="mt-3 flex flex-col gap-2">{workspaces.map((workspace) => <button key={workspace.id} type="button" onClick={() => select(workspace.id)} className={`rounded-[12px] border px-4 py-3 text-left ${active?.id === workspace.id ? 'border-[var(--ink)] bg-[var(--soft)]' : 'border-[var(--line)]'}`}><span className="block font-medium">{workspace.name}</span><span className="text-[12px] text-[var(--sub)]">{workspace.type === 'personal' ? 'Pribadi' : 'Bersama'} · {workspace.role}</span></button>)}</div>
            {active?.type === 'shared' && active.role === 'owner' ? <button type="button" disabled={creatingInvite} className="mt-3 min-h-[44px] rounded-[12px] border border-[var(--field)] px-4 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-50" onClick={() => { setCreatingInvite(true); setInviteError(null); void createInvite().then((token) => setInviteLink(`${window.location.origin}/join/?token=${encodeURIComponent(token)}`)).catch((cause) => setInviteError(cause instanceof Error ? cause.message : 'Undangan gagal dibuat.')).finally(() => setCreatingInvite(false)); }}>{creatingInvite ? 'Membuat undangan...' : 'Buat tautan undangan'}</button> : null}
            {inviteError ? <p role="alert" className="mt-3 text-[12px] text-red-700">{inviteError}</p> : null}
            {inviteLink ? <div className="mt-3 flex flex-col gap-2"><p className="break-all text-[12px] text-[var(--sub)]">{inviteLink}</p><button type="button" className="min-h-[40px] rounded-[10px] border border-[var(--field)] text-[13px] font-medium" onClick={() => { void navigator.clipboard.writeText(inviteLink).then(() => { setCopiedInvite(true); window.setTimeout(() => setCopiedInvite(false), 2000); }).catch(() => setInviteError('Tautan tidak dapat disalin. Salin manual dari teks di atas.')); }}>{copiedInvite ? 'Tautan tersalin' : 'Salin tautan'}</button><button type="button" disabled={creatingInvite} className="min-h-[40px] rounded-[10px] border border-red-300 text-[13px] font-medium text-red-700 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => { setCreatingInvite(true); setInviteError(null); void replaceInvite().then((token) => setInviteLink(`${window.location.origin}/join/?token=${encodeURIComponent(token)}`)).catch((cause) => setInviteError(cause instanceof Error ? cause.message : 'Undangan gagal dibuat ulang.')).finally(() => setCreatingInvite(false)); }}>{creatingInvite ? 'Membuat ulang...' : 'Buat ulang tautan'}</button></div> : null}
            {copiedInvite ? <div role="status" aria-live="polite" className="toast-enter fixed right-4 top-20 z-40 rounded-full bg-emerald-600 px-3 py-1.5 text-[12px] font-medium text-white shadow-md lg:top-24">Tautan disalin</div> : null}
          </section> : null}

          {showCreate ? <section className="rounded-[16px] border border-[var(--line)] bg-[var(--paper)] p-5">
            <h2 className="text-[16px] font-semibold">Buat workspace</h2>
            <label className="mt-4 block text-[14px] font-medium" htmlFor="workspace-name">Nama workspace</label>
            <input id="workspace-name" value={name} onChange={(event) => setName(event.target.value)} className="mt-2 min-h-[48px] w-full rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4" placeholder="Contoh: Rumah Tangga" />
            <label className="mt-4 block text-[14px] font-medium" htmlFor="workspace-type">Jenis workspace</label>
            <select id="workspace-type" value={type} onChange={(event) => setType(event.target.value as 'personal' | 'shared')} className="mt-2 min-h-[48px] w-full rounded-[12px] border border-[var(--field)] bg-[var(--paper)] px-4"><option value="personal">Pribadi</option><option value="shared">Bersama</option></select>
            {createError ? <p role="alert" className="mt-3 text-[13px] text-red-700">{createError}</p> : null}
            <button
              type="button"
              disabled={creating}
              className="mt-4 min-h-[48px] w-full rounded-[12px] bg-[var(--ink)] text-[14px] font-medium text-[var(--paper)] transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                if (creating) return;
                setCreating(true);
                void create(name, type)
                  .then(() => { setShowCreate(false); setName(''); setCreateError(null); })
                  .catch((cause) => setCreateError(cause instanceof Error ? cause.message : 'Workspace gagal dibuat.'))
                  .finally(() => setCreating(false));
              }}
            >
              {creating ? 'Menyimpan...' : 'Simpan workspace'}
            </button>
          </section> : null}

          <div className="flex justify-center">
            <Link
              href="/settings/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--soft)]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>Kelola akun & keluar</span>
            </Link>
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
