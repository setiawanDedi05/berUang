export type WorkspaceType = 'personal' | 'shared';

export interface Workspace {
  id: string;
  name: string;
  type: WorkspaceType;
  role: string;
  timezone: string;
  periodRule: { kind: string };
  version: number;
  archivedAt: string | null;
}

export interface CreateWorkspaceInput {
  name: string;
  type: WorkspaceType;
}
export interface WorkspaceInvite { id: string; email: string; expiresAt: string; }
export interface PendingWorkspaceInvite { id: string; workspaceName: string; expiresAt: string; }
export interface WorkspaceMember { workspaceId: string; userId: string; displayName: string; role: string; status: string; isPrimaryOwner: boolean; }
