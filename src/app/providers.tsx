'use client';

import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createAppQueryClient,
  createSessionCleanup,
  getSupabaseBrowserClient,
} from '@/core';
import { AuthProvider, createSupabaseAuthService, useAuth } from '@/features/auth';
import { AppLockProvider, PwaProvider, useAppLock } from '@/features/pwa';
import { OfflineTransactionSync } from '@/features/transaction';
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
        <PwaProvider>
          <AuthProvider authService={composition.authService}>
            <AppLockGate>
              <WorkspaceGate service={composition.workspaceService}>{children}</WorkspaceGate>
            </AppLockGate>
          </AuthProvider>
        </PwaProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function AppLockGate({ children }: { children: ReactNode }) {
  const { status, session, signOut } = useAuth();
  const userId = status === 'authenticated' ? session?.user.id ?? null : null;
  return <AppLockProvider userId={userId} onReset={signOut}>{children}</AppLockProvider>;
}

function WorkspaceGate({ service, children }: { service: ReturnType<typeof createSupabaseWorkspaceService>; children: ReactNode }) {
  const { status, session } = useAuth();
  const { offlineEncryptionKey } = useAppLock();
  return (
    <WorkspaceProvider service={service} enabled={status === 'authenticated'} userId={session?.user.id ?? null} offlineEncryptionKey={offlineEncryptionKey}>
      <OfflineTransactionSync />
      {children}
    </WorkspaceProvider>
  );
}
