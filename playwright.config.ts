import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests that drive a *deployed* copy of the site in a real browser.
 *
 *   npm run e2e                                   # production, https://cards.kidiyoor.com
 *   E2E_BASE_URL=http://localhost:8787 npm run e2e  # a local `wrangler dev`, or any other deployment
 *
 * The tests never write real data: usage counts (/api/event) are blocked and feedback (/api/feedback) is mocked
 * (see e2e/fixtures.ts).
 */
const baseURL = (process.env.E2E_BASE_URL || 'https://cards.kidiyoor.com').replace(/\/+$/, '');

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    // Cloudflare's bot protection challenges GitHub's datacenter IPs. If E2E_BYPASS_TOKEN is set, send it as a header
    // that a Cloudflare WAF custom rule (action: Skip) can match, so the scheduled run isn't blocked.
    extraHTTPHeaders: process.env.E2E_BYPASS_TOKEN ? { 'x-e2e-bypass': process.env.E2E_BYPASS_TOKEN } : {},
    trace: 'retain-on-failure',
    // Lets a sandbox with a preinstalled Chromium run the suite; normally unset.
    launchOptions: process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
});
