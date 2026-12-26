import { defineConfig } from '@playwright/test';

// The real app against testnet: each test makes its own accounts and posts its own offers.
export default defineConfig({
  testDir: 'tests',
  timeout: 360_000, // two tests wait out a demo "week"
  expect: { timeout: 60_000 }, // each step waits for a real transaction
  fullyParallel: true,
  workers: 2,
  retries: process.env.CI ? 1 : 0, // testnet and friendbot are shared and sometimes slow
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5297',
    actionTimeout: 60_000,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npx vite build web && npx vite preview web --port 5297 --strictPort',
    url: 'http://localhost:5297',
    reuseExistingServer: false,
  },
});
