'use client';

import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createAppQueryClient,
  createSessionCleanup,
  getSupabaseBrowserClient,
} from '@/core';
import { AuthProvider, createSupabaseAuthService } from '@/features/auth';
import { createSupabaseWorkspaceService, WorkspaceProvider } from '@/features/workspace';
import { ThemeProvider } from '@/shared';

export function Providers({ children }: { children: ReactNode }) {
  const [composition] = useState(() => {
    const queryClient = createAppQueryClient();
    const sessionCleanup = createSessionCleanup(queryClient);
    const authService = createSupabaseAuthService(getSupabaseBrowserClient, sessionCleanup);
    const workspaceService = createSupabaseWorkspaceService(getSupabaseBrowserClient);
    return { queryClient, authService, workspaceService };
  });

  return (
    <QueryClientProvider client={composition.queryClient}>
      <ThemeProvider>
        <AuthProvider authService={composition.authService}>
          <WorkspaceProvider service={composition.workspaceService}>{children}</WorkspaceProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
