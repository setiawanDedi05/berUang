import { describe, expect, it } from 'vitest';
import { createAppQueryClient } from '../query/query-client';
import { createSessionCleanup } from './session-cleanup';

describe('session cleanup', () => {
  it('preserves Supabase auth storage required for PKCE exchange', async () => {
    window.localStorage.setItem('sb-project-auth-token', 'pkce-verifier');
    window.localStorage.setItem('beruang:user-cache', 'private-data');
    window.localStorage.setItem('beruang:ui:theme', 'dark');

    await createSessionCleanup(createAppQueryClient()).clearAllUserData();

    expect(window.localStorage.getItem('sb-project-auth-token')).toBe('pkce-verifier');
    expect(window.localStorage.getItem('beruang:user-cache')).toBeNull();
    expect(window.localStorage.getItem('beruang:ui:theme')).toBe('dark');
  });
});
