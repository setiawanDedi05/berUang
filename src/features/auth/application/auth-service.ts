import {
  AuthDomainError,
  type AuthCallbackParams,
  type AuthSession,
  type RestoredAuthState,
  type UserProfile,
} from '../domain/entities';
import { type AuthCacheCleanupPort, type AuthChangeEvent, type AuthRepository } from '../domain/ports';
import {
  hasValidCallbackPayload,
  isSessionTimestampExpired,
  validateDisplayName,
  validateEmail,
  validateLoginPassword,
  validatePassword,
  validatePasswordMatch,
} from '../domain/rules';

export interface AuthService {
  restoreSession(): Promise<RestoredAuthState>;
  fetchMyProfile(): Promise<UserProfile | null>;
  signInWithEmail(input: { email: string; password: string }): Promise<RestoredAuthState>;
  signUpWithEmail(input: {
    displayName: string;
    email: string;
    password: string;
    emailRedirectTo: string;
  }): Promise<{ needsEmailVerification: boolean; state: RestoredAuthState }>;
  resendVerificationEmail(input: { email: string; emailRedirectTo: string }): Promise<void>;
  signInWithGoogle(input: { redirectTo: string }): Promise<void>;
  requestPasswordReset(input: { email: string; redirectTo: string }): Promise<void>;
  updatePassword(input: { newPassword: string; confirmPassword: string }): Promise<void>;
  handleCallback(params: AuthCallbackParams): Promise<RestoredAuthState>;
  hasUnsavedDrafts(): boolean;
  signOut(): Promise<void>;
  clearLocalCache(): Promise<void>;
  subscribeAuthChanges(
    listener: (event: AuthChangeEvent, session: AuthSession | null) => void
  ): () => void;
}

export function createAuthService(
  repo: AuthRepository,
  cleanup: AuthCacheCleanupPort
): AuthService {
  let activeUserId: string | null = null;

  async function ensureIsolatedUserSession(nextUserId: string): Promise<void> {
    if (activeUserId && activeUserId !== nextUserId) {
      await cleanup.clearAllUserData();
    }
    activeUserId = nextUserId;
  }

  async function clearStateAndResetUser(): Promise<void> {
    activeUserId = null;
    await cleanup.clearAllUserData();
  }

  return {
    async restoreSession(): Promise<RestoredAuthState> {
      try {
        const localSession = await repo.getSession();
        if (!localSession) {
          if (activeUserId) {
            await clearStateAndResetUser();
          }
          return { status: 'unauthenticated', session: null, profile: null };
        }

        if (isSessionTimestampExpired(localSession.accessTokenExpiresAt)) {
          await clearStateAndResetUser();
          return { status: 'expired', session: null, profile: null };
        }

        const verifiedUser = await repo.getCurrentUser();
        if (!verifiedUser) {
          await clearStateAndResetUser();
          return { status: 'expired', session: null, profile: null };
        }

        await ensureIsolatedUserSession(verifiedUser.id);
        const session: AuthSession = {
          ...localSession,
          user: verifiedUser,
        };

        if (session.isRecovery) {
          return { status: 'recovery', session, profile: null };
        }

        const profile = await repo.getMyProfile();
        return { status: 'authenticated', session, profile };
      } catch (error) {
        if (
          error instanceof AuthDomainError &&
          (error.code === 'SESSION_EXPIRED' ||
            error.code === 'INVALID_CREDENTIALS' ||
            error.code === 'INVALID_OR_EXPIRED_LINK')
        ) {
          await clearStateAndResetUser();
          return { status: 'expired', session: null, profile: null };
        }
        throw error;
      }
    },

    async fetchMyProfile(): Promise<UserProfile | null> {
      return repo.getMyProfile();
    },

    async signInWithEmail(input: { email: string; password: string }): Promise<RestoredAuthState> {
      const email = validateEmail(input.email);
      const password = validateLoginPassword(input.password);

      await clearStateAndResetUser();
      const session = await repo.signInWithEmail({ email, password });
      await ensureIsolatedUserSession(session.user.id);
      const profile = await repo.getMyProfile();

      return { status: 'authenticated', session, profile };
    },

    async signUpWithEmail(input: {
      displayName: string;
      email: string;
      password: string;
      emailRedirectTo: string;
    }): Promise<{ needsEmailVerification: boolean; state: RestoredAuthState }> {
      const displayName = validateDisplayName(input.displayName);
      const email = validateEmail(input.email);
      const password = validatePassword(input.password);

      await clearStateAndResetUser();
      const result = await repo.signUpWithEmail({
        displayName,
        email,
        password,
        emailRedirectTo: input.emailRedirectTo,
      });

      if (!result.session || result.needsEmailVerification) {
        return {
          needsEmailVerification: true,
          state: { status: 'unauthenticated', session: null, profile: null },
        };
      }

      await ensureIsolatedUserSession(result.session.user.id);
      const profile = await repo.getMyProfile();
      return {
        needsEmailVerification: false,
        state: { status: 'authenticated', session: result.session, profile },
      };
    },

    async resendVerificationEmail(input: { email: string; emailRedirectTo: string }): Promise<void> {
      const email = validateEmail(input.email);
      await repo.resendVerificationEmail({
        email,
        emailRedirectTo: input.emailRedirectTo,
      });
    },

    async signInWithGoogle(input: { redirectTo: string }): Promise<void> {
      await clearStateAndResetUser();
      await repo.signInWithGoogle(input);
    },

    async requestPasswordReset(input: { email: string; redirectTo: string }): Promise<void> {
      const email = validateEmail(input.email);
      await repo.requestPasswordReset({
        email,
        redirectTo: input.redirectTo,
      });
    },

    async updatePassword(input: { newPassword: string; confirmPassword: string }): Promise<void> {
      const newPassword = validatePassword(input.newPassword);
      validatePasswordMatch(newPassword, input.confirmPassword);
      await repo.updatePassword({ newPassword });
    },

    async handleCallback(params: AuthCallbackParams): Promise<RestoredAuthState> {
      if (!hasValidCallbackPayload(params)) {
        await clearStateAndResetUser();
        throw new AuthDomainError(
          'INVALID_OR_EXPIRED_LINK',
          'Tautan autentikasi tidak valid atau sudah kedaluwarsa. Silakan ulangi proses masuk atau reset.'
        );
      }

      try {
        await clearStateAndResetUser();
        const { session, isRecovery } = await repo.exchangeCallback(params);
        await ensureIsolatedUserSession(session.user.id);

        if (isRecovery) {
          return {
            status: 'recovery',
            session: { ...session, isRecovery: true },
            profile: null,
          };
        }

        const profile = await repo.getMyProfile();
        return {
          status: 'authenticated',
          session,
          profile,
        };
      } catch (error) {
        await clearStateAndResetUser();
        if (error instanceof AuthDomainError) {
          throw error;
        }
        throw new AuthDomainError(
          'INVALID_OR_EXPIRED_LINK',
          'Tautan autentikasi tidak valid atau sudah kedaluwarsa.'
        );
      }
    },

    hasUnsavedDrafts(): boolean {
      return cleanup.hasUnsavedDrafts();
    },

    async signOut(): Promise<void> {
      try {
        await repo.signOut();
      } finally {
        await clearStateAndResetUser();
      }
    },

    async clearLocalCache(): Promise<void> {
      await clearStateAndResetUser();
    },

    subscribeAuthChanges(
      listener: (event: AuthChangeEvent, session: AuthSession | null) => void
    ): () => void {
      return repo.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          activeUserId = null;
        } else if (session?.user.id) {
          activeUserId = session.user.id;
        }
        listener(event, session);
      });
    },
  };
}
