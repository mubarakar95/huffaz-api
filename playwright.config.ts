import { defineConfig } from '@playwright/test';

// Needs the three databases in the environment and a build: see README.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.pw.ts',
  // Locally the installed Chrome is used; CI installs Playwright's Chromium.
  use: { baseURL: 'http://127.0.0.1:3200', channel: process.env.CI ? undefined : 'chrome', viewport: { width: 390, height: 844 } },
  webServer: { command: 'node dist/main.js', url: 'http://127.0.0.1:3200/health', env: { PORT: '3200' } },
});
