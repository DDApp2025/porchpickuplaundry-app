import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });

const PORT = Number(process.env.E2E_PORT || 3000);

export default defineConfig({
  testDir: "./e2e",
  // Opens booking before the tests (enough ready Linen Concierges): see e2e/global-setup.ts.
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: process.env.E2E_SERVER_COMMAND || `npm run dev -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // Stripe is never called for real in tests: the app uses its in-process Stripe fake (src/lib/stripe.ts).
    // A dev server that is already running is reused locally, so start it with STRIPE_MOCK=1 too.
    // CRON_SECRET: the scheduled job routes (/api/cron/*) refuse calls without it (e2e/s8-launch-gaps.spec.ts).
    env: { STRIPE_MOCK: "1", CRON_SECRET: "e2e-cron-secret" },
  },
});
