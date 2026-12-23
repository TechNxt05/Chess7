import { defineConfig, devices } from "@playwright/test";

// Own ports, so the suite never talks to a development server that uses the real database.
const API_URL = "http://127.0.0.1:4011";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3011";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 5"] },
    },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : [
        {
          // Runs the built server without apps/api/.env and without a database: games stay in memory.
          command: "node apps/api/dist/index.js",
          url: `${API_URL}/api/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
          env: {
            ...process.env,
            PORT: "4011",
            DATABASE_URL: "",
            JWT_SECRET: "e2e-only-secret",
            CORS_ORIGIN: "",
          },
        },
        {
          command: "pnpm --filter @chess7/web exec next dev -p 3011",
          url: "http://127.0.0.1:3011",
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          env: {
            ...process.env,
            NEXT_PUBLIC_API_URL: API_URL,
          },
        },
      ],
});
