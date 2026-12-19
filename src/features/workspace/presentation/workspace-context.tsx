'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Workspace } from '../domain/entities';
import type { WorkspaceService } from '../application/workspace-service';

interface WorkspaceContextValue {
  workspaces: Workspace[];
  active: Workspace | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  create: (name: string, type: 'personal' | 'shared') => Promise<Workspace>;
  select: (id: string) => void;
  createInvite: () => Promise<string>;
  replaceInvite: () => Promise<string>;
  previewInvite: (token: string) => Promise<string>;
  acceptInvite: (token: string) => Promise<Workspace>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
const ACTIVE_KEY = 'beruang:active-workspace';

export function WorkspaceProvider({ service, children }: { service: WorkspaceService; children: ReactNode }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [inviteId, setInviteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const next = await service.list();
      setWorkspaces(next);
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem(ACTIVE_KEY) : null;
      const selected = next.find((item) => item.id === stored) ?? next[0] ?? null;
      setActiveId(selected?.id ?? null);
      if (selected) window.localStorage.setItem(ACTIVE_KEY, selected.id);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat workspace.');
    } finally { setLoading(false); }
  }, [service]);

  useEffect(() => { void reload(); }, [reload]);

  const value = useMemo<WorkspaceContextValue>(() => {
    const active = workspaces.find((item) => item.id === activeId) ?? null;
    return ({
    workspaces,
    active: workspaces.find((item) => item.id === activeId) ?? null,
    loading,
    error,
    reload,
    async create(name, type) {
      const created = await service.create({ name, type });
      setWorkspaces((current) => [...current, created]);
      setActiveId(created.id);
      window.localStorage.setItem(ACTIVE_KEY, created.id);
      return created;
    },
    select(id) { setActiveId(id); window.localStorage.setItem(ACTIVE_KEY, id); },
    async createInvite() { if (!active) throw new Error('Pilih workspace dahulu.'); const invite = await service.createInvite(active.id); setInviteId(invite.id); return invite.token; },
    async replaceInvite() { if (!active) throw new Error('Pilih workspace dahulu.'); const invite = await service.createInvite(active.id, inviteId ?? undefined); setInviteId(invite.id); return invite.token; },
    previewInvite: (token) => service.previewInvite(token),
    async acceptInvite(token) { const joined = await service.acceptInvite(token); setWorkspaces((current) => [...current.filter((item) => item.id !== joined.id), joined]); setActiveId(joined.id); window.localStorage.setItem(ACTIVE_KEY, joined.id); return joined; },
    });
  }, [activeId, error, inviteId, loading, reload, service, workspaces]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return value;
}
