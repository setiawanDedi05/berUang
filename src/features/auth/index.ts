import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthCacheCleanupPort } from './domain/ports';
import { createAuthService, type AuthService } from './application/auth-service';
import { createSupabaseAuthRepository } from './infrastructure/supabase-auth-repository';

export function createSupabaseAuthService(
  getClient: () => SupabaseClient | null,
  cleanup: AuthCacheCleanupPort
): AuthService {
  const repository = createSupabaseAuthRepository(getClient);
  return createAuthService(repository, cleanup);
}

export { AuthDomainError, type AuthUser, type UserProfile, type AuthSession, type AuthStatus } from './domain/entities';
export { parseAuthCallbackUrl, sanitizeNextPath } from './domain/rules';
export type { AuthService } from './application/auth-service';
export { AuthProvider, useAuth, PROFILE_QUERY_KEY } from './presentation/auth-context';
export { RequireAuth, RedirectIfAuthenticated } from './presentation/auth-guard';
export { LoginView } from './presentation/login-view';
export { RegisterView } from './presentation/register-view';
export { VerifyView } from './presentation/verify-view';
export { ResetView } from './presentation/reset-view';
export { CallbackView } from './presentation/callback-view';
export { OnboardingView } from './presentation/onboarding-view';
export { SettingsView } from './presentation/settings-view';
