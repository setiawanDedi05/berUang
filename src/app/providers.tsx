'use client';

import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createAppQueryClient,
  createSessionCleanup,
  getSupabaseBrowserClient,
} from '@/core';
import { AuthProvider, createSupabaseAuthService, useAuth } from '@/features/auth';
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
          <WorkspaceGate service={composition.workspaceService}>{children}</WorkspaceGate>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function WorkspaceGate({ service, children }: { service: ReturnType<typeof createSupabaseWorkspaceService>; children: ReactNode }) {
  const { status } = useAuth();
  return <WorkspaceProvider service={service} enabled={status === 'authenticated'}>{children}</WorkspaceProvider>;
}
