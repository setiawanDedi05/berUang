import type { AuthCallbackParams, AuthSession, AuthUser, UserProfile } from './entities';

export type AuthChangeEvent =
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'TOKEN_REFRESHED'
  | 'PASSWORD_RECOVERY'
  | 'USER_UPDATED';

export interface AuthRepository {
  getSession(): Promise<AuthSession | null>;
  getCurrentUser(): Promise<AuthUser | null>;
  getMyProfile(): Promise<UserProfile | null>;
  signInWithEmail(input: { email: string; password: string }): Promise<AuthSession>;
  signUpWithEmail(input: {
    displayName: string;
    email: string;
    password: string;
    emailRedirectTo: string;
  }): Promise<{ session: AuthSession | null; needsEmailVerification: boolean }>;
  resendVerificationEmail(input: { email: string; emailRedirectTo: string }): Promise<void>;
  signInWithGoogle(input: { redirectTo: string }): Promise<void>;
  requestPasswordReset(input: { email: string; redirectTo: string }): Promise<void>;
  updatePassword(input: { newPassword: string }): Promise<void>;
  exchangeCallback(params: AuthCallbackParams): Promise<{ session: AuthSession; isRecovery: boolean }>;
  signOut(): Promise<void>;
  onAuthStateChange(
    listener: (event: AuthChangeEvent, session: AuthSession | null) => void
  ): () => void;
}

export interface AuthCacheCleanupPort {
  hasUnsavedDrafts(): boolean;
  clearAllUserData(): Promise<void>;
}
