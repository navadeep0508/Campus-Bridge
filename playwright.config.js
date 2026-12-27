// Playwright end-to-end test configuration for Campus Bridge.
const { defineConfig, devices } = require("@playwright/test");

const PORT = Number(process.env.E2E_PORT || 5057);
const baseURL = `http://127.0.0.1:${PORT}`;

module.exports = defineConfig({
  testDir: "./e2e/specs",
  outputDir: "./e2e/.tmp/test-results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ["list"],
    ["json", { outputFile: "e2e/artifacts/results.json" }],
    ["html", { outputFolder: "e2e/artifacts/html-report", open: "never" }],
  ],
  use: {
    baseURL,
    viewport: { width: 1366, height: 768 },
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "python e2e/server.py",
    url: `${baseURL}/healthz`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      PORT: String(PORT),
      SEED_DEMO_DATA: "true",
      DEMO_PASSWORD: "CampusBridgeDemo2026!",
      SECRET_KEY: "e2e-test-secret-key",
      COOKIE_SECURE: "false",
    },
  },
});
