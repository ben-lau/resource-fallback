import { defineConfig, devices } from '@playwright/test';

const cdnPort = 4176;

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  timeout: 120_000,
  use: {
    baseURL: 'http://localhost:4173',
    proxy: { server: `http://127.0.0.1:${cdnPort}`, bypass: 'localhost,127.0.0.1' },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npx http-server dist -p 4173 -c-1 --cors -a 127.0.0.1',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      stdout: 'pipe',
    },
    { command: `node ../../tests/e2e/failed-cdn.mjs ${cdnPort}`, port: cdnPort },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
