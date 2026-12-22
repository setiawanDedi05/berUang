import type { SupabaseClient } from '@supabase/supabase-js';
import type { WorkspaceRepository } from '../domain/ports';
import type { PendingWorkspaceInvite, Workspace, WorkspaceInvite, WorkspaceMember } from '../domain/entities';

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
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError || !authData.user) return [];
      const { data, error } = await client.from('v_my_workspaces').select(
        'workspace_id, name, type, my_role, timezone, period_rule, workspace_version, archived_at, created_at'
      ).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => mapWorkspace(row as Record<string, unknown>));
    },
    async createPrimaryWorkspace(name) {
      const client = getClient();
      if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('ensure_primary_workspace', {
        p_request: { name },
      });
      if (error) throw error;
    },
    async renameWorkspace(workspaceId, name) {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error: readError } = await client.from('v_my_workspaces').select('workspace_version').eq('workspace_id', workspaceId).maybeSingle();
      if (readError) throw readError;
      if (!data) throw new Error('Workspace tidak ditemukan. Muat ulang lalu coba lagi.');
      const { error } = await client.rpc('rename_workspace', { p_request: { workspace_id: workspaceId, name, workspace_version: Number(data.workspace_version) } });
      if (error) throw error;
    },
    async createInvite(workspaceId, email, replaceInviteId): Promise<WorkspaceInvite> {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('create_invite', { p_request: { workspace_id: workspaceId, email, replace_invite_id: replaceInviteId } });
      if (error) throw error; const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
      const invite = { id: String(row.invite_id), email: String(row.invited_email), expiresAt: String(row.expires_at) };
      const { error: emailError } = await client.functions.invoke('send-invite-email', {
        body: { invite_id: invite.id },
      });
      if (emailError) throw new Error('INVITE_EMAIL_SEND_FAILED');
      return invite;
    },
    async revokeInvite(inviteId) {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { error } = await client.rpc('revoke_invite', { p_request: { invite_id: inviteId } });
      if (error) throw error;
    },
    async listMembers(workspaceId): Promise<WorkspaceMember[]> {
      const client = getClient(); if (!client) return [];
      const { data, error } = await client.from('v_members').select('workspace_id,user_id,display_name,role,status,is_primary_owner').eq('workspace_id', workspaceId);
      if (error) throw error;
      return (data ?? []).map((row) => ({ workspaceId: String(row.workspace_id), userId: String(row.user_id), displayName: String(row.display_name), role: String(row.role), status: String(row.status), isPrimaryOwner: Boolean(row.is_primary_owner) }));
    },
    async transferOwnership(workspaceId, newOwnerId) { const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.'); const { error } = await client.rpc('transfer_ownership', { p_request: { workspace_id: workspaceId, new_owner_id: newOwnerId } }); if (error) throw error; },
    async revokeMember(workspaceId, memberId) { const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.'); const { error } = await client.rpc('revoke_member', { p_request: { workspace_id: workspaceId, member_id: memberId } }); if (error) throw error; },
    async leaveWorkspace(workspaceId) { const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.'); const { error } = await client.rpc('leave_workspace', { p_request: { workspace_id: workspaceId } }); if (error) throw error; },
    async archiveWorkspace(workspaceId) { const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.'); const { error } = await client.rpc('archive_workspace', { p_request: { workspace_id: workspaceId, confirmed: true } }); if (error) throw error; },
    async listPendingInvites(): Promise<PendingWorkspaceInvite[]> {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('list_pending_invites');
      if (error) throw error;
      return (data ?? []).map((row: Record<string, unknown>) => ({ id: String(row.invite_id), workspaceName: String(row.workspace_name), expiresAt: String(row.expires_at) }));
    },
    async acceptInvite(inviteId) {
      const client = getClient(); if (!client) throw new Error('Konfigurasi layanan belum tersedia.');
      const { data, error } = await client.rpc('accept_invite', { p_request: { invite_id: inviteId } });
      if (error) throw error; await new Promise((resolve) => setTimeout(resolve, 0));
      const rows = await this.list(); const row = rows.find((item) => item.id === String((Array.isArray(data) ? data[0] : data)?.workspace_id));
      if (!row) throw new Error('Workspace berhasil dimasuki, tetapi belum dapat dimuat.'); return row;
    },
  };
}
