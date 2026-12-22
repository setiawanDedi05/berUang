import { createWorkspaceService, type WorkspaceService } from './application/workspace-service';
import { createSupabaseWorkspaceRepository } from './infrastructure/supabase-workspace-repository';
import type { SupabaseClient } from '@supabase/supabase-js';

export function createSupabaseWorkspaceService(
  getClient: () => SupabaseClient | null
): WorkspaceService {
  return createWorkspaceService(createSupabaseWorkspaceRepository(getClient));
}

export type { Workspace, WorkspaceType, WorkspaceMember, PendingWorkspaceInvite } from './domain/entities';
export type { WorkspaceService } from './application/workspace-service';
export { WorkspaceProvider, useWorkspace } from './presentation/workspace-context';
export { WorkspaceSettingsView } from './presentation/workspace-settings-view';
export { JoinView } from './presentation/join-view';
