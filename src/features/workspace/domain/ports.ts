import type { Workspace, WorkspaceInvite, WorkspaceMember } from './entities';

export interface WorkspaceRepository {
  list(): Promise<Workspace[]>;
  renameWorkspace(workspaceId: string, name: string): Promise<void>;
  createInvite(workspaceId: string, replaceInviteId?: string): Promise<WorkspaceInvite>;
  revokeInvite(inviteId: string): Promise<void>;
  previewInvite(token: string): Promise<string>;
  acceptInvite(token: string): Promise<Workspace>;
  listMembers(workspaceId: string): Promise<WorkspaceMember[]>;
  transferOwnership(workspaceId: string, newOwnerId: string): Promise<void>;
  revokeMember(workspaceId: string, memberId: string): Promise<void>;
  leaveWorkspace(workspaceId: string): Promise<void>;
  archiveWorkspace(workspaceId: string): Promise<void>;
}
