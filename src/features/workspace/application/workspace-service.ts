import type { CreateWorkspaceInput, Workspace, WorkspaceInvite } from '../domain/entities';
import type { WorkspaceRepository } from '../domain/ports';

export interface WorkspaceService {
  list(): Promise<Workspace[]>;
  create(input: CreateWorkspaceInput): Promise<Workspace>;
  createInvite(workspaceId: string, replaceInviteId?: string): Promise<WorkspaceInvite>;
  revokeInvite(inviteId: string): Promise<void>;
  previewInvite(token: string): Promise<string>;
  acceptInvite(token: string): Promise<Workspace>;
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
  };
}
