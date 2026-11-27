import { defineConfig, devices } from "@playwright/test";

// Playwright executes this config in Node. The app build does not depend on
// @types/node, so read the few Node globals we need through a narrow cast.
const nodeProcess = (
  globalThis as unknown as { process: { platform: string; env: Record<string, string | undefined> } }
).process;
const isCI = Boolean(nodeProcess.env.CI);
// CI pins Playwright's bundled Chromium. On machines without that download,
// PW_CHANNEL=msedge (or chrome) reuses an installed browser for local runs.
const channel = nodeProcess.env.PW_CHANNEL || "chromium";

const python = nodeProcess.platform === "win32" ? "..\\.venv\\Scripts\\python.exe" : "../.venv/bin/python";

export default defineConfig({
  testDir: "./e2e",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: isCI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    locale: "zh-CN",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      // Use Playwright's pinned Chromium instead of a machine-specific Edge
      // channel. This keeps local and CI runs reproducible; run
      // `npx playwright install chromium` once after installing dependencies.
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel },
    },
  ],
  webServer: [
    {
      // Start every run from an empty SQLite database. `create_all` never
      // alters existing tables, so a leftover e2e.db from an older schema
      // would otherwise make the suite fail with missing columns.
      command: `${python} -c "import os; os.path.exists('e2e.db') and os.remove('e2e.db')" && ${python} -m uvicorn app.main:app --host 127.0.0.1 --port 8000`,
      cwd: "../backend",
      url: "http://127.0.0.1:8000/api/health",
      reuseExistingServer: !isCI,
      timeout: 60_000,
      env: {
        DEMO_MODE: "1",
        DATABASE_URL: "sqlite:///./e2e.db",
        PUBLIC_BASE_URL: "http://127.0.0.1:5173",
        SESSION_SECRET: "e2e-only-secret",
        PDF_ENABLED: "true",
        AUTH_ENABLED: "true",
        AUTH_DEV_CODE: "true",
        AUTH_RESEND_SECONDS: "0",
        ALLOWED_ORIGINS: "http://127.0.0.1:5173,http://localhost:5173",
      },
    },
    {
      // Call Vite directly so Playwright can shut the server down without an npm wrapper process.
      command: "node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort",
      cwd: ".",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
  ],
});
