import { expect, test, type Page } from '@playwright/test';
import { loadEnvConfig } from '@next/env';

loadEnvConfig(process.cwd());
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://example-project.supabase.co';
const SUPABASE_AUTH_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

interface MockUser {
  id: string;
  email: string;
  displayName: string;
  token: string;
}

const USER_A: MockUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'usera@example.test',
  displayName: 'Pengguna A',
  token: 'token-user-a',
};

const USER_B: MockUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'userb@example.test',
  displayName: 'Pengguna B',
  token: 'token-user-b',
};

async function installSupabaseAuthHarness(
  page: Page,
  options: { expiredToken?: boolean } = {}
) {
  let activeUser: MockUser = USER_A;

  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const authHeader = req.headers().authorization ?? '';

    // Auth token endpoint (password, refresh_token, pkce)
    if (url.pathname === '/auth/v1/token' && req.method() === 'POST') {
      const grantType = url.searchParams.get('grant_type') ?? 'password';

      if (grantType === 'pkce') {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'invalid_grant',
            error_description: 'Invalid or expired code',
          }),
        });
        return;
      }

      if (grantType === 'refresh_token') {
        if (options.expiredToken) {
          await route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({
              error: 'invalid_grant',
              error_description: 'Refresh token expired',
            }),
          });
          return;
        }
      }

      const body = req.postDataJSON() as { email?: string; password?: string } | null;
      const target =
        body?.email === USER_B.email ? USER_B : body?.email === USER_A.email ? USER_A : null;

      if (!target || body?.password === 'wrong-password') {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'invalid_grant',
            error_description: 'Invalid login credentials',
          }),
        });
        return;
      }

      activeUser = target;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: target.token,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: `refresh-${target.token}`,
          user: {
            id: target.id,
            email: target.email,
            aud: 'authenticated',
            role: 'authenticated',
          },
        }),
      });
      return;
    }

    // PKCE exchange failure for invalid code
    if (url.pathname === '/auth/v1/token' || url.pathname === '/auth/v1/verify') {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'invalid_grant',
          error_description: 'Invalid or expired code',
        }),
      });
      return;
    }

    // Get user verification
    if (url.pathname === '/auth/v1/user' && req.method() === 'GET') {
      if (options.expiredToken) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'invalid_jwt', message: 'JWT expired' }),
        });
        return;
      }
      const matched = [USER_A, USER_B].find((u) => authHeader === `Bearer ${u.token}`);
      if (!matched) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'unauthorized', message: 'Session expired' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: matched.id,
          email: matched.email,
          aud: 'authenticated',
          role: 'authenticated',
        }),
      });
      return;
    }

    // Logout
    if (url.pathname === '/auth/v1/logout' && req.method() === 'POST') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }

    // v_my_profile RLS-scoped view
    if (url.pathname === '/rest/v1/v_my_profile' && req.method() === 'GET') {
      const matched = [USER_A, USER_B].find((u) => authHeader === `Bearer ${u.token}`);
      if (!matched) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'PGRST301', message: 'JWT expired' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: matched.id,
          display_name: matched.displayName,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'unhandled', path: url.pathname, activeUser: activeUser.id }),
    });
  });
}

test.describe('BU-01 static auth, callback, expired session & user isolation', () => {
  test('failed direct auth callback and invalid reset link never open protected data', async ({
    page,
  }) => {
    await installSupabaseAuthHarness(page);

    // 1. Direct callback with error hash
    await page.goto('/auth/callback/#error=access_denied&error_description=Link+expired');
    await expect(page.getByRole('heading', { name: 'Tautan tidak dapat diproses' })).toBeVisible();
    await expect(page.getByText(/Tautan autentikasi tidak valid/i)).toBeVisible();
    await expect(page).not.toHaveURL(/\/onboarding/);

    // 2. Direct callback with invalid code
    await page.goto('/auth/callback/?code=invalid-code');
    await expect(page.getByRole('heading', { name: 'Tautan tidak dapat diproses' })).toBeVisible();

    // 3. Direct reset in recovery mode without recovery session
    await page.goto('/reset/?mode=recovery');
    await expect(page.getByRole('heading', { name: 'Tautan pemulihan tidak valid' })).toBeVisible();
    await expect(page.getByLabel('Kata sandi baru')).toHaveCount(0);
  });

  test('expired session redirects to login and clears stale local cache', async ({ page }) => {
    await installSupabaseAuthHarness(page, { expiredToken: true });

    await page.goto('/login/');
    await page.evaluate((authStorageKey) => {
      localStorage.setItem(
        authStorageKey,
        JSON.stringify({
          access_token: 'expired-token',
          refresh_token: 'expired-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: '11111111-1111-4111-8111-111111111111', email: 'usera@example.test' },
        })
      );
      localStorage.setItem('beruang:stale:secret', 'should-be-cleared');
    }, SUPABASE_AUTH_STORAGE_KEY);

    await page.goto('/onboarding/');
    await expect(page).toHaveURL(/\/login\/\?reason=expired$/);

    const staleValue = await page.evaluate(() => localStorage.getItem('beruang:stale:secret'));
    expect(staleValue).toBeNull();
  });

  test('User A login -> onboarding -> logout clears cache -> User B login sees only B', async ({
    page,
  }) => {
    await installSupabaseAuthHarness(page);

    // Sign in as A
    await page.goto('/login/');
    await page.getByLabel('Email').fill(USER_A.email);
    await page.getByLabel('Kata sandi', { exact: true }).fill('secret-pass-a');
    await page.getByRole('button', { name: 'Masuk' }).click();

    await expect(page).toHaveURL(/127\.0\.0\.1:4173\/$/);
    await expect(page.getByText('Halo, Pengguna A')).toBeVisible();

    // Seed synthetic user cache & verify settings profile from v_my_profile
    await page.evaluate(() => {
      localStorage.setItem('beruang:user-a-cache', 'private-a');
    });
    await page.goto('/settings/');
    await expect(page.getByTestId('profile-name')).toHaveText('Pengguna A');

    // Logout with confirmation dialog
    await page.getByRole('button', { name: /Keluar dari akun/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keluar', exact: true }).click();

    await expect(page).toHaveURL(/\/login/);

    // Verify A's cache was purged
    const userACache = await page.evaluate(() => localStorage.getItem('beruang:user-a-cache'));
    expect(userACache).toBeNull();

    // Back button or direct visit to /onboarding/ does NOT expose A
    await page.goto('/onboarding/');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText('Pengguna A')).toHaveCount(0);

    // Sign in as B on same browser profile
    await page.getByLabel('Email').fill(USER_B.email);
    await page.getByLabel('Kata sandi', { exact: true }).fill('secret-pass-b');
    await page.getByRole('button', { name: 'Masuk' }).click();

    await expect(page).toHaveURL(/127\.0\.0\.1:4173\/$/);
    await expect(page.getByText('Halo, Pengguna B')).toBeVisible();
    await expect(page.getByText('Pengguna A')).toHaveCount(0);

    await page.goto('/settings/');
    await expect(page.getByTestId('profile-name')).toHaveText('Pengguna B');
  });

  test('wordmark, light/dark theme toggle, and >=44px touch targets work cleanly', async ({
    page,
  }) => {
    await installSupabaseAuthHarness(page);
    await page.goto('/login/');

    await expect(page.getByLabel('berUang')).toBeVisible();

    const submitBox = await page.getByRole('button', { name: 'Masuk' }).boundingBox();
    expect(submitBox?.height).toBeGreaterThanOrEqual(44);

    // Toggle theme
    const themeBtn = page.getByRole('button', { name: /Tema:/ });
    await themeBtn.click(); // system -> light
    await themeBtn.click(); // light -> dark
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(isDark).toBe(true);
  });
});
