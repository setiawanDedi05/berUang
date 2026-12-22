'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { Button } from '@/shared';
import type { PendingWorkspaceInvite, Workspace, WorkspaceMember } from '../domain/entities';
import type { WorkspaceService } from '../application/workspace-service';
import { clearEncryptedOfflineWorkspace, clearOfflineWorkspace, listEncryptedOfflineRecords, putEncryptedOfflineRecord } from '@/core';
import { JoinOnlyWorkspaceState, PrimaryWorkspaceSetup } from './primary-workspace-setup';

interface WorkspaceContextValue {
  workspaces: Workspace[];
  active: Workspace | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  select: (id: string) => Promise<void>;
  createPrimaryWorkspace: (name: string) => Promise<void>;
  members: WorkspaceMember[];
  membersLoading: boolean;
  renameWorkspace: (name: string) => Promise<void>;
  transferOwnership: (userId: string) => Promise<void>;
  revokeMember: (userId: string) => Promise<void>;
  leaveWorkspace: () => Promise<void>;
  archiveWorkspace: () => Promise<void>;
  createInvite: (email: string) => Promise<void>;
  pendingInvites: PendingWorkspaceInvite[];
  acceptInvite: (inviteId: string) => Promise<Workspace>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
const ACTIVE_KEY = 'beruang:active-workspace';
const JOIN_ONLY_KEY = 'beruang:join-only-workspace';

function canUseCachedWorkspaces(cause: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const message = cause instanceof Error ? cause.message.toLowerCase() : String(cause ?? '').toLowerCase();
  return message.includes('network') || message.includes('fetch') || message.includes('timeout');
}

export function WorkspaceProvider({ service, enabled, userId, offlineEncryptionKey, children }: { service: WorkspaceService; enabled: boolean; userId: string | null; offlineEncryptionKey: CryptoKey | null; children: ReactNode }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingInvites, setPendingInvites] = useState<PendingWorkspaceInvite[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [joinOnlyPreference, setJoinOnlyPreference] = useState<{ userId: string; enabled: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setJoinOnlyPreference(null);
      return;
    }
    try {
      setJoinOnlyPreference({ userId, enabled: window.localStorage.getItem(`${JOIN_ONLY_KEY}:${userId}`) === 'true' });
    } catch {
      setJoinOnlyPreference({ userId, enabled: false });
    }
  }, [userId]);

  const reload = useCallback(async () => {
    if (!enabled) {
      setWorkspaces([]);
      setActiveId(null);
      setMembers([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const next = await service.list();
      const nextInvites = await service.listPendingInvites();
      setPendingInvites(nextInvites);
      const cachedRecord = userId && offlineEncryptionKey
        ? (await listEncryptedOfflineRecords<Workspace[]>(userId, '_account', 'workspace-list', offlineEncryptionKey)).find((record) => record.id === 'list')
        : undefined;
      if (userId && offlineEncryptionKey) {
        const cached = cachedRecord?.value ?? [];
        const activeIds = new Set(next.map((item) => item.id));
        await Promise.all(cached.filter((item) => !activeIds.has(item.id)).map(async (item) => {
          clearOfflineWorkspace(userId, item.id);
          await clearEncryptedOfflineWorkspace(userId, item.id);
        }));
        await putEncryptedOfflineRecord(userId, '_account', 'workspace-list', 'list', next, offlineEncryptionKey);
      }
      setWorkspaces(next);
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem(ACTIVE_KEY) : null;
      const selected = next.find((item) => item.id === stored) ?? next[0] ?? null;
      setActiveId(selected?.id ?? null);
      if (selected) window.localStorage.setItem(ACTIVE_KEY, selected.id);
      if (selected) {
        setMembersLoading(true);
        try { setMembers(await service.listMembers(selected.id)); } catch { setMembers([]); }
        finally { setMembersLoading(false); }
      } else setMembers([]);
      setError(null);
    } catch (cause) {
      let cached = userId && offlineEncryptionKey
        ? (await listEncryptedOfflineRecords<Workspace[]>(userId, '_account', 'workspace-list', offlineEncryptionKey).catch(() => [])).find((record) => record.id === 'list')?.value ?? []
        : [];
      if (!cached.length && userId && offlineEncryptionKey) {
        const legacyKey = `beruang:offline:${userId}:_account:workspaces`;
        const legacy = window.sessionStorage.getItem(legacyKey);
        if (legacy) {
          try {
            const parsed = JSON.parse(legacy) as Workspace[];
            if (Array.isArray(parsed)) {
              cached = parsed;
              await putEncryptedOfflineRecord(userId, '_account', 'workspace-list', 'list', parsed, offlineEncryptionKey);
              window.sessionStorage.removeItem(legacyKey);
            }
          } catch { /* Ignore malformed legacy cache. */ }
        }
      }
      if (cached.length && canUseCachedWorkspaces(cause)) {
        setWorkspaces(cached);
        const stored = window.localStorage.getItem(ACTIVE_KEY);
        const selected = cached.find((item) => item.id === stored) ?? cached[0];
        if (selected) {
          setActiveId(selected.id);
          window.localStorage.setItem(ACTIVE_KEY, selected.id);
          setMembers([]);
          setMembersLoading(false);
          setError(null);
        } else {
          setWorkspaces([]);
          setActiveId(null);
          setError(cause instanceof Error ? cause.message : 'Gagal memuat workspace.');
        }
      } else {
        setWorkspaces([]);
        setActiveId(null);
        setMembers([]);
        setPendingInvites([]);
        setMembersLoading(false);
        setError(cause instanceof Error ? cause.message : 'Gagal memuat workspace.');
      }
    } finally { setLoading(false); }
  }, [enabled, offlineEncryptionKey, service, userId]);

  useEffect(() => { void reload(); }, [reload]);

  const value = useMemo<WorkspaceContextValue>(() => {
    const active = workspaces.find((item) => item.id === activeId) ?? null;
    return ({
    workspaces,
    active: workspaces.find((item) => item.id === activeId) ?? null,
    members,
    membersLoading,
    async renameWorkspace(name) { if (!active) throw new Error('Pilih workspace dahulu.'); await service.renameWorkspace(active.id, name); await reload(); },
    async transferOwnership(userId) { if (!active) throw new Error('Pilih workspace dahulu.'); await service.transferOwnership(active.id, userId); await reload(); },
    async revokeMember(userId) { if (!active) throw new Error('Pilih workspace dahulu.'); await service.revokeMember(active.id, userId); await reload(); },
    async leaveWorkspace() { if (!active) throw new Error('Pilih workspace dahulu.'); await service.leaveWorkspace(active.id); await reload(); },
    async archiveWorkspace() { if (!active) throw new Error('Pilih workspace dahulu.'); await service.archiveWorkspace(active.id); await reload(); },
    loading,
    error,
    reload,
    async select(id) {
      setActiveId(id);
      window.localStorage.setItem(ACTIVE_KEY, id);
      setMembersLoading(true);
      try { setMembers(await service.listMembers(id)); } catch { setMembers([]); } finally { setMembersLoading(false); }
    },
    async createPrimaryWorkspace(name) {
      const normalizedName = name.trim();
      if (!normalizedName || normalizedName.length > 120) throw new Error('Nama workspace harus 1–120 karakter.');
      setCreatingWorkspace(true);
      try {
        await service.createPrimaryWorkspace(normalizedName);
        await reload();
      } finally {
        setCreatingWorkspace(false);
      }
    },
    async createInvite(email) {
      if (!active) throw new Error('Pilih workspace dahulu.');
      await service.createInvite(active.id, email);
    },
    pendingInvites,
    async acceptInvite(inviteId) {
      const joined = await service.acceptInvite(inviteId);
      setPendingInvites((current) => current.filter((invite) => invite.id !== inviteId));
      setWorkspaces((current) => [...current.filter((item) => item.id !== joined.id), joined]);
      setActiveId(joined.id);
      window.localStorage.setItem(ACTIVE_KEY, joined.id);
      return joined;
    },
    });
  }, [activeId, error, loading, members, membersLoading, pendingInvites, reload, service, workspaces]);

  const joinOnly = joinOnlyPreference?.userId === userId && joinOnlyPreference.enabled;
  const chooseJoinOnly = () => {
    if (!userId) return;
    try { window.localStorage.setItem(`${JOIN_ONLY_KEY}:${userId}`, 'true'); } catch { /* Keep the choice for this session. */ }
    setJoinOnlyPreference({ userId, enabled: true });
  };
  const chooseCreateWorkspace = () => {
    if (userId) {
      try { window.localStorage.removeItem(`${JOIN_ONLY_KEY}:${userId}`); } catch { /* Continue for this session. */ }
      setJoinOnlyPreference({ userId, enabled: false });
    }
  };
  const showJoinOnly = enabled && !error && workspaces.length === 0 && (joinOnly || pendingInvites.length > 0);
  const needsPrimaryWorkspace = enabled && !error && workspaces.length === 0 && pendingInvites.length === 0 && !joinOnly && (creatingWorkspace || !loading);
  const preparingFirstWorkspace = enabled && loading && workspaces.length === 0 && pendingInvites.length === 0 && !joinOnly && !creatingWorkspace;
  const failedToLoadFirstWorkspace = enabled && !loading && Boolean(error) && workspaces.length === 0 && pendingInvites.length === 0;
  return (
    <WorkspaceContext.Provider value={value}>
      {showJoinOnly ? <JoinOnlyWorkspaceState onRefresh={reload} onCreateWorkspace={chooseCreateWorkspace} /> : needsPrimaryWorkspace ? <PrimaryWorkspaceSetup onCreate={value.createPrimaryWorkspace} onJoinOnly={chooseJoinOnly} /> : preparingFirstWorkspace ? (
        <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4 py-8">
          <p role="status" aria-live="polite" className="text-sm text-[var(--sub)]">Memeriksa workspace…</p>
        </main>
      ) : failedToLoadFirstWorkspace ? (
        <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4 py-8">
          <div className="flex max-w-[420px] flex-col items-center gap-3 text-center">
            <p role="alert" className="text-sm text-[var(--sub)]">Workspace belum dapat dimuat. Periksa koneksi lalu coba lagi.</p>
            <Button type="button" variant="secondary" onClick={() => void reload()}>
              <RefreshCw aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        </main>
      ) : children}
      {!needsPrimaryWorkspace && !preparingFirstWorkspace && !failedToLoadFirstWorkspace ? <PendingInviteNotice /> : null}
    </WorkspaceContext.Provider>
  );
}

function PendingInviteNotice() {
  const { pendingInvites, acceptInvite } = useWorkspace();
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissedInviteIds, setDismissedInviteIds] = useState<string[]>([]);
  const visibleInvites = pendingInvites.filter((invite) => !dismissedInviteIds.includes(invite.id));
  if (!visibleInvites.length) return null;
  return (
    <aside className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-[560px] rounded-xl border bg-background p-4 shadow-lg" aria-label="Undangan workspace">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold">Undangan workspace menunggu Anda</h2>
        <button
          type="button"
          className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Tutup pemberitahuan undangan"
          onClick={() => setDismissedInviteIds((current) => [...new Set([...current, ...visibleInvites.map((invite) => invite.id)])])}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">Login dengan alamat email yang menerima undangan untuk bergabung.</p>
      {visibleInvites.map((invite) => (
        <div key={invite.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
          <span className="font-medium">{invite.workspaceName}</span>
          <button
            type="button"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
            disabled={workingId !== null}
            onClick={() => {
              setWorkingId(invite.id);
              setError(null);
              void acceptInvite(invite.id).catch(() => setError('Undangan tidak tersedia, kedaluwarsa, atau sudah dipakai.')).finally(() => setWorkingId(null));
            }}
          >
            {workingId === invite.id ? 'Bergabung...' : 'Terima undangan'}
          </button>
        </div>
      ))}
      {error ? <p role="alert" className="mt-2 text-sm text-destructive">{error}</p> : null}
    </aside>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return value;
}
