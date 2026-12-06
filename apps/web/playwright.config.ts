import { defineConfig, devices } from '@playwright/test';

const channel = process.env.CI ? undefined : process.platform === 'win32' ? 'chrome' : undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 1,
  timeout: 45_000,
  use: {
    baseURL: process.env.APP_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: 'pnpm --filter @sonora/api dev',
      url: 'http://localhost:4000/health',
      cwd: '../..',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @sonora/web dev',
      url: 'http://localhost:3000',
      cwd: '../..',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'], ...(channel ? { channel } : {}) },
    },
  ],
});
