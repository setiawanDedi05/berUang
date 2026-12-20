import type { CreateWorkspaceInput, Workspace, WorkspaceInvite, WorkspaceMember } from '../domain/entities';
import type { WorkspaceRepository } from '../domain/ports';

export interface WorkspaceService {
  list(): Promise<Workspace[]>;
  create(input: CreateWorkspaceInput): Promise<Workspace>;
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

export function createWorkspaceService(repository: WorkspaceRepository): WorkspaceService {
  return {
    list: () => repository.list(),
    create: async (input) => {
      const name = input.name.trim();
      if (!name || name.length > 120) {
        throw new Error('Nama workspace wajib diisi dan maksimal 120 karakter.');
      }
      return repository.create({ name, type: input.type });
    },
    createInvite: (workspaceId, replaceInviteId) => repository.createInvite(workspaceId, replaceInviteId),
    revokeInvite: (inviteId) => repository.revokeInvite(inviteId),
    previewInvite: (token) => repository.previewInvite(token),
    acceptInvite: (token) => repository.acceptInvite(token),
    listMembers: (workspaceId) => repository.listMembers(workspaceId),
    transferOwnership: (workspaceId, newOwnerId) => repository.transferOwnership(workspaceId, newOwnerId),
    revokeMember: (workspaceId, memberId) => repository.revokeMember(workspaceId, memberId),
    leaveWorkspace: (workspaceId) => repository.leaveWorkspace(workspaceId),
    archiveWorkspace: (workspaceId) => repository.archiveWorkspace(workspaceId),
  };
}
