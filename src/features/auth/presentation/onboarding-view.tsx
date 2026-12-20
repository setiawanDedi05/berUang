'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Ticket } from 'lucide-react';
import { Card, AppShell, Dialog, useTheme, Button } from '@/shared';
import { useAuth } from './auth-context';
import { RequireAuth } from './auth-guard';
import { useWorkspace } from '@/features/workspace';
import { useState } from 'react';

export function OnboardingView() {
  const { profile, session } = useAuth();
  const {
    workspaces,
    active,
    select,
    loading,
    error,
    transferOwnership,
    revokeMember,
  } = useWorkspace();
  const [memberAction, setMemberAction] = useState<{
    type: 'transfer' | 'revoke' | 'leave' | 'archive';
    userId?: string;
    name?: string;
  } | null>(null);
  const [workspacePage, setWorkspacePage] = useState(1);
  const workspacePageSize = 5;
  const workspacePageCount = Math.max(1, Math.ceil(workspaces.length / workspacePageSize));
  const visibleWorkspaces = workspaces.slice(
    (workspacePage - 1) * workspacePageSize,
    workspacePage * workspacePageSize,
  );
  const { resolvedTheme } = useTheme();
  const displayName = profile?.displayName ?? session?.user.email ?? 'Pengguna';

  const mascotSrc =
    resolvedTheme === 'dark' ? '/mascot/onboarding-dark.svg' : '/mascot/onboarding-light.svg';

  return (
    <RequireAuth>
      <AppShell title="Mulai bersama berUang" userLabel={displayName}>
        <div className="mx-auto flex max-w-[520px] flex-col gap-6">
          {workspaces.length === 0 ? (
            <Card className="flex flex-col items-center gap-4 text-center">
              <Image
                src={mascotSrc}
                alt="Maskot beruang berUang menyambut onboarding"
                width={96}
                height={96}
                className="h-24 w-24"
              />
              <div className="flex flex-col gap-1">
                <h2 className="text-[20px] font-semibold text-[var(--ink)]">Halo, {displayName}</h2>
                <p className="text-[14px] text-[var(--sub)]">
                  Pisahkan uang pribadi dan keluarga. Pilih tempat untuk mulai mencatat.
                </p>
              </div>

              {workspaces.length === 0 ? (
                <div className="flex w-full flex-col gap-3 pt-2">
                  <p className="text-sm text-[var(--sub)]">Menyiapkan ruang keuangan Anda...</p>
                  <Button
                    type="button"
                    disabled
                    aria-describedby="bu02-hint"
                    variant="secondary"
                    fullWidth
                  >
                    <Ticket className="h-4 w-4" aria-hidden="true" />
                    <span>Pakai kode undangan (hadir di BU-03)</span>
                  </Button>
                  {error ? (
                    <p role="alert" className="text-[12px] text-destructive">
                      {error}
                    </p>
                  ) : null}
                  {loading ? (
                    <p className="text-[12px] text-[var(--sub)]">Memuat workspace...</p>
                  ) : null}
                </div>
              ) : null}
            </Card>
          ) : null}

          {workspaces.length > 0 ? (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[16px] font-semibold">Ruang keuangan Anda</h2>
              </div>
              <div className="mt-3 flex flex-col gap-2">
                {visibleWorkspaces.map((workspace) => (
                  <Link
                    key={workspace.id}
                    href="/"
                    onClick={() => void select(workspace.id)}
                    className={`relative rounded-xl border px-3 py-1 ${active?.id === workspace.id ? 'border-[var(--ink)] bg-[var(--soft)]' : 'border-[var(--line)]'}`}
                  >
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 shrink flex-1 py-2 text-left">
                        <span className="block font-medium">{workspace.name}</span>
                        <span className="text-[12px] text-[var(--sub)]">
                          {workspace.type === 'personal' ? 'Pribadi' : 'Bersama'} ·{' '}
                          {workspace.archivedAt ? 'Diarsipkan' : workspace.role}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
              {workspacePageCount > 1 ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <Button
                    type="button"
                    aria-label="Halaman sebelumnya"
                    disabled={workspacePage === 1}
                    onClick={() => setWorkspacePage((page) => Math.max(1, page - 1))}
                    variant="secondary"
                    size="icon"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <span className="text-[12px] text-[var(--sub)]">
                    Halaman {workspacePage} dari {workspacePageCount}
                  </span>
                  <Button
                    type="button"
                    aria-label="Halaman berikutnya"
                    disabled={workspacePage === workspacePageCount}
                    onClick={() =>
                      setWorkspacePage((page) => Math.min(workspacePageCount, page + 1))
                    }
                    variant="secondary"
                    size="icon"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </Card>
          ) : null}
          {memberAction ? (
            <Dialog
              open
              onClose={() => setMemberAction(null)}
              title={
                memberAction.type === 'transfer' ? 'Jadikan owner utama?' : 'Revoke akses anggota?'
              }
            >
              <p className="mt-3 text-[14px] text-[var(--sub)]">
                {memberAction.type === 'transfer'
                  ? `${memberAction.name} akan menjadi owner utama.`
                  : `Akses ${memberAction.name} ke workspace ini akan dicabut.`}
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setMemberAction(null)}>
                  Batal
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    const action =
                      memberAction.type === 'transfer'
                        ? transferOwnership(memberAction.userId!)
                        : revokeMember(memberAction.userId!);
                    void action.finally(() => setMemberAction(null));
                  }}
                >
                  {memberAction.type === 'transfer' ? 'Jadikan owner' : 'Revoke akses'}
                </Button>
              </div>
            </Dialog>
          ) : null}

        </div>
      </AppShell>
    </RequireAuth>
  );
}
