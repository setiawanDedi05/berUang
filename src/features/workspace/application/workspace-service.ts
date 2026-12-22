import type { PendingWorkspaceInvite, Workspace, WorkspaceInvite, WorkspaceMember } from '../domain/entities';
import type { WorkspaceRepository } from '../domain/ports';

export interface WorkspaceService {
  list(): Promise<Workspace[]>;
  createPrimaryWorkspace(name: string): Promise<void>;
  renameWorkspace(workspaceId: string, name: string): Promise<void>;
  createInvite(workspaceId: string, email: string, replaceInviteId?: string): Promise<WorkspaceInvite>;
  revokeInvite(inviteId: string): Promise<void>;
  listPendingInvites(): Promise<PendingWorkspaceInvite[]>;
  acceptInvite(inviteId: string): Promise<Workspace>;
  listMembers(workspaceId: string): Promise<WorkspaceMember[]>;
  transferOwnership(workspaceId: string, newOwnerId: string): Promise<void>;
  revokeMember(workspaceId: string, memberId: string): Promise<void>;
  leaveWorkspace(workspaceId: string): Promise<void>;
  archiveWorkspace(workspaceId: string): Promise<void>;
}

export function createWorkspaceService(repository: WorkspaceRepository): WorkspaceService {
  return {
    list: () => repository.list(),
    createPrimaryWorkspace: (name) => repository.createPrimaryWorkspace(name),
    renameWorkspace: (workspaceId, name) => repository.renameWorkspace(workspaceId, name),
    createInvite: (workspaceId, email, replaceInviteId) => repository.createInvite(workspaceId, email, replaceInviteId),
    revokeInvite: (inviteId) => repository.revokeInvite(inviteId),
    listPendingInvites: () => repository.listPendingInvites(),
    acceptInvite: (inviteId) => repository.acceptInvite(inviteId),
    listMembers: (workspaceId) => repository.listMembers(workspaceId),
    transferOwnership: (workspaceId, newOwnerId) => repository.transferOwnership(workspaceId, newOwnerId),
    revokeMember: (workspaceId, memberId) => repository.revokeMember(workspaceId, memberId),
    leaveWorkspace: (workspaceId) => repository.leaveWorkspace(workspaceId),
    archiveWorkspace: (workspaceId) => repository.archiveWorkspace(workspaceId),
  };
}
