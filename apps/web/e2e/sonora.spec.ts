import { test, expect } from '@playwright/test';

test.describe('Sonora Streaming Platform E2E', () => {
  test('discovery feed loads, searches, and plays audio persistently across routes', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Discover Your Sound' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('heading', { name: 'Trending Now' })).toBeVisible();

    // Click play on the first track row
    const firstPlayBtn = page.locator('[data-testid^="track-row-"] button').first();
    await firstPlayBtn.click();

    await expect(page.getByTestId('player-bar')).toBeVisible();
    await expect(page.getByTestId('player-toggle')).toBeVisible();

    // Verify real signed stream URL loaded into HTMLAudioElement
    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const audio = document.querySelector('audio');
          return audio?.src || '';
        });
      })
      .toContain('/api/v1/streaming/play?token=');

    // Client-side navigation to Search (preserves persistent root AudioEngine & player state)
    await page.locator('a[href="/search"]:visible').first().click();
    await page.waitForURL('**/search');
    await expect(page.getByTestId('player-bar')).toBeVisible();

    const searchInput = page.getByTestId('search-input');
    await searchInput.fill('Aurora');
    await expect(
      page.locator('[data-testid^="track-row-"]').getByText('Aurora Drift').first()
    ).toBeVisible({ timeout: 10_000 });
  });

  test('user can log in, view library, and persist across reload', async ({ page }) => {
    await page.goto('/auth/login');
    await page.getByRole('button', { name: 'Premium User' }).click();
    await page.getByRole('button', { name: 'Log In' }).click();

    await page.waitForURL('/');
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible({ timeout: 15_000 });

    await page.goto('/library');
    await expect(page.getByRole('heading', { name: 'Your Library' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('main').getByText('Alex & Maya Shared Mix')).toBeVisible({
      timeout: 10_000,
    });

    await page.reload();
    await expect(page.locator('main').getByText('Alex & Maya Shared Mix')).toBeVisible({
      timeout: 15_000,
    });
  });

  test('admin can access admin console and view real database metrics', async ({ page }) => {
    await page.goto('/auth/login');
    await page.getByRole('button', { name: 'Admin' }).click();
    await page.getByRole('button', { name: 'Log In' }).click();

    await page.waitForURL('/');
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Admin Console' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('Track Catalog')).toBeVisible({ timeout: 10_000 });
  });
});
