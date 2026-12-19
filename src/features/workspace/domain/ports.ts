import type { CreateWorkspaceInput, Workspace, WorkspaceInvite } from './entities';

export interface WorkspaceRepository {
  list(): Promise<Workspace[]>;
  create(input: CreateWorkspaceInput): Promise<Workspace>;
  createInvite(workspaceId: string, replaceInviteId?: string): Promise<WorkspaceInvite>;
  revokeInvite(inviteId: string): Promise<void>;
  previewInvite(token: string): Promise<string>;
  acceptInvite(token: string): Promise<Workspace>;
}
