import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppQueryClient } from '@/core';
import { ThemeProvider } from '@/shared';
import type { AuthService } from '../application/auth-service';
import { AuthProvider } from './auth-context';
import { LoginView } from './login-view';
import { RegisterView } from './register-view';
import { ResetView } from './reset-view';
import { SettingsView } from './settings-view';
import { createSupabaseWorkspaceService, WorkspaceProvider } from '@/features/workspace';
import { getSupabaseBrowserClient } from '@/core';
import { AppLockProvider, PwaProvider } from '@/features/pwa';

const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams();
let mockPathname = '/login/';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: mockReplace }),
  useSearchParams: () => mockSearchParams,
  usePathname: () => mockPathname,
}));

function createStubAuthService(overrides: Partial<AuthService> = {}): AuthService {
  return {
    restoreSession: vi.fn(async () => ({
      status: 'unauthenticated' as const,
      session: null,
      profile: null,
    })),
    fetchMyProfile: vi.fn(async () => null),
    signInWithEmail: vi.fn(async () => ({
      status: 'authenticated' as const,
      session: {
        user: { id: 'user-a', email: 'a@example.test' },
        accessTokenExpiresAt: null,
        isRecovery: false,
      },
      profile: { id: 'user-a', displayName: 'Raka' },
    })),
    signUpWithEmail: vi.fn(async () => ({
      needsEmailVerification: true,
      state: { status: 'unauthenticated' as const, session: null, profile: null },
    })),
    resendVerificationEmail: vi.fn(async () => {}),
    signInWithGoogle: vi.fn(async () => {}),
    requestPasswordReset: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    handleCallback: vi.fn(async () => ({
      status: 'unauthenticated' as const,
      session: null,
      profile: null,
    })),
    hasUnsavedDrafts: vi.fn(() => false),
    signOut: vi.fn(async () => {}),
    clearLocalCache: vi.fn(async () => {}),
    subscribeAuthChanges: vi.fn(() => () => {}),
    ...overrides,
  };
}

function renderWithProviders(authService: AuthService, ui: React.ReactNode) {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
          <PwaProvider>
            <AuthProvider authService={authService}>
              <AppLockProvider userId={null} onReset={async () => {}}>
                <WorkspaceProvider service={createSupabaseWorkspaceService(getSupabaseBrowserClient)} enabled={false} userId={null} offlineEncryptionKey={null}>
                  {ui}
                </WorkspaceProvider>
              </AppLockProvider>
            </AuthProvider>
          </PwaProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('BU-01 auth UI views', () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockSearchParams = new URLSearchParams();
    mockPathname = '/login/';
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });

  it('shows expired session banner and offers Google login without email credentials', async () => {
    mockSearchParams = new URLSearchParams('reason=expired');
    const authService = createStubAuthService();

    renderWithProviders(authService, <LoginView />);

    expect(await screen.findByText(/Sesi Anda telah kedaluwarsa/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lanjutkan dengan Google' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Kata sandi')).not.toBeInTheDocument();
  });

  it('offers Google signup without email credentials', () => {
    renderWithProviders(createStubAuthService(), <RegisterView />);

    expect(screen.getByRole('button', { name: 'Lanjutkan dengan Google' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Kata sandi')).not.toBeInTheDocument();
  });

  it('blocks password update form when recovery link is opened without valid recovery session', async () => {
    mockSearchParams = new URLSearchParams('mode=recovery');
    const authService = createStubAuthService({
      restoreSession: vi.fn(async () => ({
        status: 'unauthenticated' as const,
        session: null,
        profile: null,
      })),
    });

    renderWithProviders(authService, <ResetView />);

    expect(
      await screen.findByRole('heading', { name: /Tautan pemulihan tidak valid/i })
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Kata sandi baru')).not.toBeInTheDocument();
  });

  it('displays profile from v_my_profile and warns about unsaved drafts before logout', async () => {
    mockPathname = '/settings/';
    const authService = createStubAuthService({
      restoreSession: vi.fn(async () => ({
        status: 'authenticated' as const,
        session: {
          user: { id: 'user-a', email: 'a@example.test' },
          accessTokenExpiresAt: null,
          isRecovery: false,
        },
        profile: { id: 'user-a', displayName: 'Pengguna A' },
      })),
      hasUnsavedDrafts: vi.fn(() => true),
    });

    renderWithProviders(authService, <SettingsView />);

    expect(await screen.findByTestId('profile-name')).toHaveTextContent('Pengguna A');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Keluar dari akun/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Draf belum tersimpan/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Keluar' }));

    await waitFor(() => {
      expect(authService.signOut).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith('/login/');
    });
  });
});
