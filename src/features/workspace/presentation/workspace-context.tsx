'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Workspace, WorkspaceMember } from '../domain/entities';
import type { WorkspaceService } from '../application/workspace-service';

interface WorkspaceContextValue {
  workspaces: Workspace[];
  active: Workspace | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  select: (id: string) => Promise<void>;
  members: WorkspaceMember[];
  membersLoading: boolean;
  renameWorkspace: (name: string) => Promise<void>;
  transferOwnership: (userId: string) => Promise<void>;
  revokeMember: (userId: string) => Promise<void>;
  leaveWorkspace: () => Promise<void>;
  archiveWorkspace: () => Promise<void>;
  createInvite: () => Promise<string>;
  replaceInvite: () => Promise<string>;
  previewInvite: (token: string) => Promise<string>;
  acceptInvite: (token: string) => Promise<Workspace>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
const ACTIVE_KEY = 'beruang:active-workspace';

export function WorkspaceProvider({ service, enabled, children }: { service: WorkspaceService; enabled: boolean; children: ReactNode }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [inviteId, setInviteId] = useState<string | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      setWorkspaces(next);
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem(ACTIVE_KEY) : null;
      const selected = next.find((item) => item.id === stored) ?? next[0] ?? null;
      setActiveId(selected?.id ?? null);
      if (selected) window.localStorage.setItem(ACTIVE_KEY, selected.id);
      if (selected) { setMembersLoading(true); setMembers(await service.listMembers(selected.id)); setMembersLoading(false); } else setMembers([]);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat workspace.');
    } finally { setLoading(false); }
  }, [enabled, service]);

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
    async select(id) { setActiveId(id); window.localStorage.setItem(ACTIVE_KEY, id); setMembersLoading(true); try { setMembers(await service.listMembers(id)); } finally { setMembersLoading(false); } },
    async createInvite() { if (!active) throw new Error('Pilih workspace dahulu.'); const invite = await service.createInvite(active.id); setInviteId(invite.id); return invite.token; },
    async replaceInvite() { if (!active) throw new Error('Pilih workspace dahulu.'); const invite = await service.createInvite(active.id, inviteId ?? undefined); setInviteId(invite.id); return invite.token; },
    previewInvite: (token) => service.previewInvite(token),
    async acceptInvite(token) { const joined = await service.acceptInvite(token); setWorkspaces((current) => [...current.filter((item) => item.id !== joined.id), joined]); setActiveId(joined.id); window.localStorage.setItem(ACTIVE_KEY, joined.id); return joined; },
    });
  }, [activeId, error, inviteId, loading, members, membersLoading, reload, service, workspaces]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return value;
}
