import type { EmailOtpType, Session, SupabaseClient } from '@supabase/supabase-js';
import {
  AuthDomainError,
  type AuthCallbackParams,
  type AuthSession,
  type AuthUser,
  type UserProfile,
} from '../domain/entities';
import type { AuthChangeEvent, AuthRepository } from '../domain/ports';

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

function mapSession(session: Session | null, isRecovery = false): AuthSession | null {
  if (!session?.user) {
    return null;
  }

  return {
    user: {
      id: session.user.id,
      email: session.user.email ?? null,
    },
    accessTokenExpiresAt: session.expires_at ?? null,
    isRecovery,
  };
}

function mapSupabaseError(error: unknown, fallbackMessage: string): AuthDomainError {
  if (error instanceof AuthDomainError) {
    return error;
  }

  const errObj = error as { message?: string; status?: number; code?: string } | null;
  const rawMessage = (errObj?.message ?? '').toLowerCase();
  const status = errObj?.status;

  if (status === 429 || rawMessage.includes('rate limit') || rawMessage.includes('too many')) {
    return new AuthDomainError(
      'RATE_LIMITED',
      'Terlalu banyak percobaan. Tunggu beberapa saat sebelum mencoba lagi.'
    );
  }

  if (rawMessage.includes('email not confirmed')) {
    return new AuthDomainError(
      'EMAIL_NOT_CONFIRMED',
      'Email belum diverifikasi. Periksa kotak masuk Anda untuk tautan verifikasi.'
    );
  }

  if (
    rawMessage.includes('invalid login credentials') ||
    rawMessage.includes('invalid credentials')
  ) {
    return new AuthDomainError(
      'INVALID_CREDENTIALS',
      'Email atau kata sandi tidak sesuai. Coba kembali.'
    );
  }

  if (
    rawMessage.includes('expired') ||
    rawMessage.includes('invalid') ||
    rawMessage.includes('otp') ||
    rawMessage.includes('pkce') ||
    rawMessage.includes('code verifier')
  ) {
    return new AuthDomainError(
      'INVALID_OR_EXPIRED_LINK',
      'Tautan tidak valid atau sudah kedaluwarsa. Minta tautan baru.'
    );
  }

  if (status === 401 || rawMessage.includes('jwt') || rawMessage.includes('session')) {
    return new AuthDomainError(
      'SESSION_EXPIRED',
      'Sesi telah berakhir. Silakan masuk kembali.'
    );
  }

  if (rawMessage.includes('fetch') || rawMessage.includes('network')) {
    return new AuthDomainError(
      'NETWORK_ERROR',
      'Koneksi terganggu. Periksa jaringan lalu coba lagi.'
    );
  }

  return new AuthDomainError('UNKNOWN', fallbackMessage);
}

function requireClient(client: SupabaseClient | null): SupabaseClient {
  if (!client) {
    throw new AuthDomainError(
      'UNCONFIGURED',
      'Konfigurasi layanan autentikasi belum tersedia pada lingkungan ini.'
    );
  }
  return client;
}

export function createSupabaseAuthRepository(
  getClient: () => SupabaseClient | null
): AuthRepository {
  return {
    async getSession(): Promise<AuthSession | null> {
      const client = getClient();
      if (!client) {
        return null;
      }

      const { data, error } = await client.auth.getSession();
      if (error) {
        const mapped = mapSupabaseError(error, 'Sesi tidak lagi berlaku.');
        if (
          mapped.code === 'SESSION_EXPIRED' ||
          mapped.code === 'INVALID_OR_EXPIRED_LINK' ||
          mapped.code === 'INVALID_CREDENTIALS'
        ) {
          throw new AuthDomainError('SESSION_EXPIRED', 'Sesi telah berakhir. Silakan masuk kembali.');
        }
        throw mapped;
      }
      return mapSession(data.session);
    },

    async getCurrentUser(): Promise<AuthUser | null> {
      const client = getClient();
      if (!client) {
        return null;
      }

      const { data, error } = await client.auth.getUser();
      if (error) {
        const mapped = mapSupabaseError(error, 'Sesi tidak lagi berlaku.');
        if (mapped.code === 'SESSION_EXPIRED' || mapped.code === 'INVALID_OR_EXPIRED_LINK') {
          throw new AuthDomainError('SESSION_EXPIRED', 'Sesi telah berakhir. Silakan masuk kembali.');
        }
        throw mapped;
      }

      if (!data.user) {
        return null;
      }

      return {
        id: data.user.id,
        email: data.user.email ?? null,
      };
    },

    async getMyProfile(): Promise<UserProfile | null> {
      const client = requireClient(getClient());
      const { data, error } = await client
        .from('v_my_profile')
        .select('id, display_name')
        .maybeSingle();

      if (error) {
        throw mapSupabaseError(error, 'Gagal memuat profil pengguna.');
      }

      if (!data) {
        return null;
      }

      return {
        id: String(data.id),
        displayName: String(data.display_name),
      };
    },

    async signInWithEmail(input): Promise<AuthSession> {
      const client = requireClient(getClient());
      const { data, error } = await client.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });

      if (error) {
        throw mapSupabaseError(error, 'Email atau kata sandi tidak sesuai.');
      }

      const mapped = mapSession(data.session);
      if (!mapped) {
        throw new AuthDomainError('UNKNOWN', 'Sesi tidak diterima setelah masuk.');
      }
      return mapped;
    },

    async signUpWithEmail(input) {
      const client = requireClient(getClient());
      const { data, error } = await client.auth.signUp({
        email: input.email,
        password: input.password,
        options: {
          emailRedirectTo: input.emailRedirectTo,
          data: {
            display_name: input.displayName,
          },
        },
      });

      if (error) {
        throw mapSupabaseError(error, 'Pendaftaran akun gagal.');
      }

      const mapped = mapSession(data.session);
      return {
        session: mapped,
        needsEmailVerification: mapped === null,
      };
    },

    async resendVerificationEmail(input): Promise<void> {
      const client = requireClient(getClient());
      const { error } = await client.auth.resend({
        type: 'signup',
        email: input.email,
        options: {
          emailRedirectTo: input.emailRedirectTo,
        },
      });

      if (error) {
        throw mapSupabaseError(error, 'Gagal mengirim ulang tautan verifikasi.');
      }
    },

    async signInWithGoogle(input): Promise<void> {
      const client = requireClient(getClient());
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: input.redirectTo,
        },
      });

      if (error) {
        throw mapSupabaseError(error, 'Gagal memulai masuk dengan Google.');
      }
    },

    async requestPasswordReset(input): Promise<void> {
      const client = requireClient(getClient());
      const { error } = await client.auth.resetPasswordForEmail(input.email, {
        redirectTo: input.redirectTo,
      });

      if (error) {
        throw mapSupabaseError(error, 'Gagal mengirim tautan pemulihan.');
      }
    },

    async updatePassword(input): Promise<void> {
      const client = requireClient(getClient());
      const { error } = await client.auth.updateUser({
        password: input.newPassword,
      });

      if (error) {
        throw mapSupabaseError(error, 'Gagal memperbarui kata sandi.');
      }
    },

    async exchangeCallback(params: AuthCallbackParams) {
      const client = requireClient(getClient());
      const isRecovery = params.type === 'recovery';

      if (params.code) {
        const { data, error } = await client.auth.exchangeCodeForSession(params.code);
        if (error) {
          throw mapSupabaseError(error, 'Tautan autentikasi tidak valid atau sudah kedaluwarsa.');
        }
        const mapped = mapSession(data.session, isRecovery);
        if (!mapped) {
          throw new AuthDomainError(
            'INVALID_OR_EXPIRED_LINK',
            'Sesi tidak terbentuk dari tautan ini.'
          );
        }
        return { session: mapped, isRecovery };
      }

      if (params.tokenHash && params.type) {
        if (!ALLOWED_OTP_TYPES.has(params.type as EmailOtpType)) {
          throw new AuthDomainError(
            'INVALID_OR_EXPIRED_LINK',
            'Jenis verifikasi tautan tidak dikenali.'
          );
        }
        const { data, error } = await client.auth.verifyOtp({
          token_hash: params.tokenHash,
          type: params.type as EmailOtpType,
        });
        if (error) {
          throw mapSupabaseError(error, 'Tautan verifikasi tidak valid atau sudah kedaluwarsa.');
        }
        const mapped = mapSession(data.session, isRecovery);
        if (!mapped) {
          throw new AuthDomainError(
            'INVALID_OR_EXPIRED_LINK',
            'Sesi tidak terbentuk dari verifikasi ini.'
          );
        }
        return { session: mapped, isRecovery };
      }

      if (params.accessToken && params.refreshToken) {
        const { data, error } = await client.auth.setSession({
          access_token: params.accessToken,
          refresh_token: params.refreshToken,
        });
        if (error) {
          throw mapSupabaseError(error, 'Tautan pemulihan tidak valid atau sudah kedaluwarsa.');
        }
        const mapped = mapSession(data.session, isRecovery);
        if (!mapped) {
          throw new AuthDomainError(
            'INVALID_OR_EXPIRED_LINK',
            'Sesi tidak terbentuk dari tautan ini.'
          );
        }
        return { session: mapped, isRecovery };
      }

      throw new AuthDomainError(
        'INVALID_OR_EXPIRED_LINK',
        'Parameter autentikasi tidak ditemukan.'
      );
    },

    async signOut(): Promise<void> {
      const client = getClient();
      if (!client) {
        return;
      }
      await client.auth.signOut({ scope: 'local' });
    },

    onAuthStateChange(listener): () => void {
      const client = getClient();
      if (!client) {
        return () => {};
      }

      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((event, session) => {
        if (
          event === 'SIGNED_IN' ||
          event === 'SIGNED_OUT' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'PASSWORD_RECOVERY' ||
          event === 'USER_UPDATED'
        ) {
          const isRecovery = event === 'PASSWORD_RECOVERY';
          listener(event as AuthChangeEvent, mapSession(session, isRecovery));
        }
      });

      return () => {
        subscription.unsubscribe();
      };
    },
  };
}
