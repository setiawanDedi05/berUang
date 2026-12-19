import { AuthDomainError, type AuthCallbackParams } from './entities';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(raw: string): string {
  const email = normalizeEmail(raw);
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new AuthDomainError('VALIDATION_ERROR', 'Masukkan alamat email yang valid.');
  }
  return email;
}

export function validatePassword(raw: string): string {
  if (!raw || raw.length < 8) {
    throw new AuthDomainError('VALIDATION_ERROR', 'Kata sandi minimal 8 karakter.');
  }
  return raw;
}

export function validateLoginPassword(raw: string): string {
  if (!raw) {
    throw new AuthDomainError('VALIDATION_ERROR', 'Masukkan kata sandi.');
  }
  return raw;
}

export function validateDisplayName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AuthDomainError('VALIDATION_ERROR', 'Nama wajib diisi.');
  }
  if (trimmed.length > 120) {
    throw new AuthDomainError('VALIDATION_ERROR', 'Nama maksimal 120 karakter.');
  }
  return trimmed;
}

export function validatePasswordMatch(password: string, confirm: string): void {
  if (password !== confirm) {
    throw new AuthDomainError('VALIDATION_ERROR', 'Konfirmasi kata sandi tidak cocok.');
  }
}

export function sanitizeNextPath(rawNext: string | null | undefined, fallback = '/onboarding/'): string {
  if (!rawNext) {
    return fallback;
  }
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  if (trimmed.startsWith('/auth/callback') || trimmed.startsWith('/login') || trimmed.startsWith('/register')) {
    return fallback;
  }
  return trimmed;
}

export function parseAuthCallbackUrl(search: string, hash: string): AuthCallbackParams {
  const searchParams = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const hashClean = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashParams = new URLSearchParams(hashClean);

  const pick = (key: string): string | null => {
    const fromSearch = searchParams.get(key);
    if (fromSearch !== null && fromSearch !== '') {
      return fromSearch;
    }
    const fromHash = hashParams.get(key);
    if (fromHash !== null && fromHash !== '') {
      return fromHash;
    }
    return null;
  };

  return {
    code: pick('code'),
    tokenHash: pick('token_hash'),
    type: pick('type'),
    error: pick('error') ?? pick('error_code'),
    errorDescription: pick('error_description'),
    accessToken: pick('access_token'),
    refreshToken: pick('refresh_token'),
  };
}

export function hasValidCallbackPayload(params: AuthCallbackParams): boolean {
  if (params.error) {
    return false;
  }
  return Boolean(
    params.code ||
      (params.tokenHash && params.type) ||
      (params.accessToken && params.refreshToken)
  );
}

export function isSessionTimestampExpired(expiresAtSeconds: number | null, nowMs = Date.now()): boolean {
  if (expiresAtSeconds === null) {
    return false;
  }
  return expiresAtSeconds * 1000 <= nowMs;
}
