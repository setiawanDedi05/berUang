export interface AuthUser {
  id: string;
  email: string | null;
}

export interface UserProfile {
  id: string;
  displayName: string;
}

export interface AuthSession {
  user: AuthUser;
  accessTokenExpiresAt: number | null;
  isRecovery: boolean;
}

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_CONFIRMED'
  | 'INVALID_OR_EXPIRED_LINK'
  | 'SESSION_EXPIRED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'UNCONFIGURED'
  | 'VALIDATION_ERROR'
  | 'UNKNOWN';

export class AuthDomainError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = 'AuthDomainError';
    this.code = code;
  }
}

export interface AuthCallbackParams {
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  error: string | null;
  errorDescription: string | null;
  accessToken: string | null;
  refreshToken: string | null;
}

export type AuthStatus =
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'expired'
  | 'recovery';

export interface RestoredAuthState {
  status: Exclude<AuthStatus, 'loading'>;
  session: AuthSession | null;
  profile: UserProfile | null;
}
