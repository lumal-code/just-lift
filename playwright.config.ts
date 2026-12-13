import { defineConfig, devices } from '@playwright/test';
const basePath = process.env.PLAYWRIGHT_BASE_PATH || '/';
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:4173${basePath}`,
    ...devices['iPhone 13'],
    defaultBrowserType: 'chromium',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: `http://127.0.0.1:4173${basePath}`,
    env: { VITE_BASE_PATH: basePath },
    reuseExistingServer: !process.env.CI,
  },
});
