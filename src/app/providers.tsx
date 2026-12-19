'use client';

import { useState, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createAppQueryClient,
  createSessionCleanup,
  getSupabaseBrowserClient,
} from '@/core';
import { AuthProvider, createSupabaseAuthService } from '@/features/auth';
import { ThemeProvider } from '@/shared';

export function Providers({ children }: { children: ReactNode }) {
  const [composition] = useState(() => {
    const queryClient = createAppQueryClient();
    const sessionCleanup = createSessionCleanup(queryClient);
    const authService = createSupabaseAuthService(getSupabaseBrowserClient, sessionCleanup);
    return { queryClient, authService };
  });

  return (
    <QueryClientProvider client={composition.queryClient}>
      <ThemeProvider>
        <AuthProvider authService={composition.authService}>{children}</AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
