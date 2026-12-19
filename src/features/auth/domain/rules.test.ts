import { describe, expect, it } from 'vitest';
import { AuthDomainError } from './entities';
import {
  hasValidCallbackPayload,
  isSessionTimestampExpired,
  parseAuthCallbackUrl,
  sanitizeNextPath,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validatePasswordMatch,
} from './rules';

describe('auth domain rules', () => {
  it('normalizes and validates emails', () => {
    expect(validateEmail('  Raka@Example.Test ')).toBe('raka@example.test');
    expect(() => validateEmail('invalid-email')).toThrow(AuthDomainError);
  });

  it('validates password length and confirmation match', () => {
    expect(validatePassword('12345678')).toBe('12345678');
    expect(() => validatePassword('1234567')).toThrow(AuthDomainError);
    expect(() => validatePasswordMatch('12345678', '87654321')).toThrow(AuthDomainError);
    expect(() => validatePasswordMatch('12345678', '12345678')).not.toThrow();
  });

  it('validates display name bounds', () => {
    expect(validateDisplayName('  Raka  ')).toBe('Raka');
    expect(() => validateDisplayName('   ')).toThrow(AuthDomainError);
    expect(() => validateDisplayName('a'.repeat(121))).toThrow(AuthDomainError);
  });

  it('sanitizes next path against open redirects', () => {
    expect(sanitizeNextPath('/settings/')).toBe('/settings/');
    expect(sanitizeNextPath('https://evil.test')).toBe('/onboarding/');
    expect(sanitizeNextPath('//evil.test')).toBe('/onboarding/');
    expect(sanitizeNextPath('/\\evil.test')).toBe('/onboarding/');
    expect(sanitizeNextPath('/auth/callback/')).toBe('/onboarding/');
  });

  it('parses callback query and hash parameters and detects invalid links', () => {
    const pkce = parseAuthCallbackUrl('?code=abc-123', '');
    expect(pkce.code).toBe('abc-123');
    expect(hasValidCallbackPayload(pkce)).toBe(true);

    const otp = parseAuthCallbackUrl('?token_hash=hash-1&type=recovery', '');
    expect(otp.tokenHash).toBe('hash-1');
    expect(otp.type).toBe('recovery');
    expect(hasValidCallbackPayload(otp)).toBe(true);

    const hashError = parseAuthCallbackUrl('', '#error=access_denied&error_description=Expired');
    expect(hashError.error).toBe('access_denied');
    expect(hasValidCallbackPayload(hashError)).toBe(false);

    const empty = parseAuthCallbackUrl('', '');
    expect(hasValidCallbackPayload(empty)).toBe(false);
  });

  it('detects expired session timestamps', () => {
    expect(isSessionTimestampExpired(1000, 1_000_000)).toBe(true);
    expect(isSessionTimestampExpired(1000, 999_000)).toBe(false);
    expect(isSessionTimestampExpired(null, 999_000)).toBe(false);
  });
});
