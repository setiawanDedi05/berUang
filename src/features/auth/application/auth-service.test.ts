import { describe, expect, it, vi } from 'vitest';
import { createAuthService } from './auth-service';
import { AuthDomainError, type AuthSession, type UserProfile } from '../domain/entities';
import type { AuthCacheCleanupPort, AuthRepository } from '../domain/ports';

function createMocks() {
  const sessionA: AuthSession = {
    user: { id: 'user-a', email: 'a@example.test' },
    accessTokenExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    isRecovery: false,
  };
  const profileA: UserProfile = { id: 'user-a', displayName: 'Pengguna A' };

  const repo: AuthRepository = {
    getSession: vi.fn(async () => sessionA),
    getCurrentUser: vi.fn(async () => sessionA.user),
    getMyProfile: vi.fn(async () => profileA),
    signInWithEmail: vi.fn(async () => sessionA),
    signUpWithEmail: vi.fn(async () => ({ session: null, needsEmailVerification: true })),
    resendVerificationEmail: vi.fn(async () => {}),
    signInWithGoogle: vi.fn(async () => {}),
    requestPasswordReset: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    exchangeCallback: vi.fn(async () => ({ session: sessionA, isRecovery: false })),
    signOut: vi.fn(async () => {}),
    onAuthStateChange: vi.fn(() => () => {}),
  };

  const cleanup: AuthCacheCleanupPort = {
    hasUnsavedDrafts: vi.fn(() => false),
    clearAllUserData: vi.fn(async () => {}),
  };

  return { repo, cleanup, sessionA, profileA };
}

describe('AuthService', () => {
  it('restores valid session and loads v_my_profile', async () => {
    const { repo, cleanup, profileA } = createMocks();
    const service = createAuthService(repo, cleanup);

    const restored = await service.restoreSession();
    expect(restored.status).toBe('authenticated');
    expect(restored.profile).toEqual(profileA);
    expect(repo.getCurrentUser).toHaveBeenCalledTimes(1);
    expect(repo.getMyProfile).toHaveBeenCalledTimes(1);
  });

  it('clears cache and returns expired when local session timestamp is expired', async () => {
    const { repo, cleanup, sessionA } = createMocks();
    vi.mocked(repo.getSession).mockResolvedValueOnce({
      ...sessionA,
      accessTokenExpiresAt: Math.floor(Date.now() / 1000) - 60,
    });

    const service = createAuthService(repo, cleanup);
    const restored = await service.restoreSession();

    expect(restored.status).toBe('expired');
    expect(restored.session).toBeNull();
    expect(restored.profile).toBeNull();
    expect(cleanup.clearAllUserData).toHaveBeenCalledTimes(1);
    expect(repo.getMyProfile).not.toHaveBeenCalled();
  });

  it('clears cache and rejects invalid callback links without opening data', async () => {
    const { repo, cleanup } = createMocks();
    const service = createAuthService(repo, cleanup);

    await expect(
      service.handleCallback({
        code: null,
        tokenHash: null,
        type: null,
        error: 'access_denied',
        errorDescription: 'Expired',
        accessToken: null,
        refreshToken: null,
      })
    ).rejects.toThrow(AuthDomainError);

    expect(cleanup.clearAllUserData).toHaveBeenCalled();
    expect(repo.exchangeCallback).not.toHaveBeenCalled();
    expect(repo.getMyProfile).not.toHaveBeenCalled();
  });

  it('clears previous user cache when signing in as a different user', async () => {
    const { repo, cleanup } = createMocks();
    const service = createAuthService(repo, cleanup);

    await service.restoreSession();
    expect(cleanup.clearAllUserData).not.toHaveBeenCalled();

    vi.mocked(repo.signInWithEmail).mockResolvedValueOnce({
      user: { id: 'user-b', email: 'b@example.test' },
      accessTokenExpiresAt: Math.floor(Date.now() / 1000) + 3600,
      isRecovery: false,
    });
    vi.mocked(repo.getMyProfile).mockResolvedValueOnce({
      id: 'user-b',
      displayName: 'Pengguna B',
    });

    const res = await service.signInWithEmail({
      email: 'b@example.test',
      password: 'password123',
    });

    expect(res.profile?.displayName).toBe('Pengguna B');
    expect(cleanup.clearAllUserData).toHaveBeenCalledTimes(1);
  });

  it('always clears user cache on signOut even if repository signOut fails', async () => {
    const { repo, cleanup } = createMocks();
    vi.mocked(repo.signOut).mockRejectedValueOnce(new Error('network down'));
    const service = createAuthService(repo, cleanup);

    await expect(service.signOut()).rejects.toThrow('network down');
    expect(cleanup.clearAllUserData).toHaveBeenCalledTimes(1);
  });
});
