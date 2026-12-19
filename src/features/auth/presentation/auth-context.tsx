'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthService } from '../application/auth-service';
import type {
  AuthCallbackParams,
  AuthSession,
  AuthStatus,
  RestoredAuthState,
  UserProfile,
} from '../domain/entities';

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  profile: UserProfile | null;
  refreshSession: () => Promise<RestoredAuthState>;
  signInWithEmail: (input: { email: string; password: string }) => Promise<RestoredAuthState>;
  signUpWithEmail: (input: {
    displayName: string;
    email: string;
    password: string;
    emailRedirectTo: string;
  }) => Promise<{ needsEmailVerification: boolean; state: RestoredAuthState }>;
  resendVerificationEmail: (input: { email: string; emailRedirectTo: string }) => Promise<void>;
  signInWithGoogle: (input: { redirectTo: string }) => Promise<void>;
  requestPasswordReset: (input: { email: string; redirectTo: string }) => Promise<void>;
  updatePassword: (input: { newPassword: string; confirmPassword: string }) => Promise<void>;
  handleCallback: (params: AuthCallbackParams) => Promise<RestoredAuthState>;
  hasUnsavedDrafts: () => boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const PROFILE_QUERY_KEY = ['auth', 'my_profile'] as const;

export function AuthProvider({
  authService,
  children,
}: {
  authService: AuthService;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const applyRestoredState = useCallback(
    (restored: RestoredAuthState) => {
      setStatus(restored.status);
      setSession(restored.session);
      setProfile(restored.profile);
      if (restored.profile) {
        queryClient.setQueryData(PROFILE_QUERY_KEY, restored.profile);
      } else {
        queryClient.removeQueries({ queryKey: PROFILE_QUERY_KEY });
      }
    },
    [queryClient]
  );

  const refreshSession = useCallback(async (): Promise<RestoredAuthState> => {
    try {
      const restored = await authService.restoreSession();
      applyRestoredState(restored);
      return restored;
    } catch {
      const fallback: RestoredAuthState = {
        status: 'unauthenticated',
        session: null,
        profile: null,
      };
      applyRestoredState(fallback);
      return fallback;
    }
  }, [applyRestoredState, authService]);

  useEffect(() => {
    let active = true;

    void authService
      .restoreSession()
      .then((restored) => {
        if (active) {
          applyRestoredState(restored);
        }
      })
      .catch(() => {
        if (active) {
          applyRestoredState({
            status: 'unauthenticated',
            session: null,
            profile: null,
          });
        }
      });

    const unsubscribe = authService.subscribeAuthChanges((event, nextSession) => {
      if (!active) {
        return;
      }

      if (event === 'SIGNED_OUT' || !nextSession) {
        void authService.clearLocalCache().finally(() => {
          if (active) {
            applyRestoredState({
              status: 'unauthenticated',
              session: null,
              profile: null,
            });
          }
        });
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        setStatus('recovery');
        setSession(nextSession);
        setProfile(null);
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'SIGNED_IN') {
        setSession(nextSession);
        setStatus(nextSession.isRecovery ? 'recovery' : 'authenticated');
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [applyRestoredState, authService]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      profile,
      refreshSession,
      async signInWithEmail(input) {
        const restored = await authService.signInWithEmail(input);
        applyRestoredState(restored);
        return restored;
      },
      async signUpWithEmail(input) {
        const res = await authService.signUpWithEmail(input);
        applyRestoredState(res.state);
        return res;
      },
      async resendVerificationEmail(input) {
        await authService.resendVerificationEmail(input);
      },
      async signInWithGoogle(input) {
        await authService.signInWithGoogle(input);
      },
      async requestPasswordReset(input) {
        await authService.requestPasswordReset(input);
      },
      async updatePassword(input) {
        await authService.updatePassword(input);
      },
      async handleCallback(params) {
        const restored = await authService.handleCallback(params);
        applyRestoredState(restored);
        return restored;
      },
      hasUnsavedDrafts() {
        return authService.hasUnsavedDrafts();
      },
      async signOut() {
        await authService.signOut();
        applyRestoredState({
          status: 'unauthenticated',
          session: null,
          profile: null,
        });
      },
    }),
    [applyRestoredState, authService, profile, refreshSession, session, status]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
