import type { SupabaseClient } from '@supabase/supabase-js';
import type { WorkspaceRepository } from '../domain/ports';
import type { CreateWorkspaceInput, Workspace, WorkspaceInvite } from '../domain/entities';

function mapWorkspace(row: Record<string, unknown>): Workspace {
  return {
    id: String(row.workspace_id),
    name: String(row.name),
    type: row.type === 'shared' ? 'shared' : 'personal',
    role: String(row.my_role),
    timezone: String(row.timezone ?? 'Asia/Jakarta'),
    periodRule: (row.period_rule as { kind: string } | null) ?? { kind: 'monthly' },
    version: Number(row.workspace_version ?? 1),
    archivedAt: row.archived_at ? String(row.archived_at) : null,
  };
}

export function createSupabaseWorkspaceRepository(
  getClient: () => SupabaseClient | null
): WorkspaceRepository {
  return {
    async list() {
      const client = getClient();
      if (!client) return [];
      const { data, error } = await client.from('v_my_workspaces').select(
        'workspace_id, name, type, my_role, timezone, period_rule, workspace_version, archived_at'
      );
      if (error) throw error;
      return (data ?? []).map((row) => mapWorkspace(row as Record<string, unknown>));
    },
    async create(input: CreateWorkspaceInput) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('create_workspace', {
        p_request: { name: input.name, type: input.type },
      });
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      return mapWorkspace({
        ...((result as Record<string, unknown>) ?? {}),
        name: input.name,
        type: input.type,
      });
    },
    async createInvite(workspaceId, replaceInviteId): Promise<WorkspaceInvite> {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('create_invite', { p_request: { workspace_id: workspaceId, replace_invite_id: replaceInviteId } });
      if (error) throw error; const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
      return { id: String(row.invite_id), token: String(row.token), expiresAt: String(row.expires_at) };
    },
    async revokeInvite(inviteId) {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('revoke_invite', { p_request: { invite_id: inviteId } });
      if (error) throw error;
    },
    async previewInvite(token) {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('preview_invite', { p_request: { token } });
      if (error) throw error; const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
      if (!row?.workspace_name) throw new Error('Undangan tidak tersedia.'); return String(row.workspace_name);
    },
    async acceptInvite(token) {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('accept_invite', { p_request: { token } });
      if (error) throw error; await new Promise((resolve) => setTimeout(resolve, 0));
      const rows = await this.list(); const row = rows.find((item) => item.id === String((Array.isArray(data) ? data[0] : data)?.workspace_id));
      if (!row) throw new Error('Workspace berhasil dimasuki, tetapi belum dapat dimuat.'); return row;
    },
  };
}
