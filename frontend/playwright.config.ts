import { defineConfig, devices } from "@playwright/test";

// Playwright 在 Node 中执行此配置；应用构建不依赖
// @types/node，因此通过收窄的类型断言读取所需的少量 Node 全局变量。
const nodeProcess = (
  globalThis as unknown as { process: { platform: string; env: Record<string, string | undefined> } }
).process;
const isCI = Boolean(nodeProcess.env.CI);
// CI 固定使用 Playwright 自带的 Chromium。若本机没有该下载版本，
// 可用 PW_CHANNEL=msedge（或 chrome）复用本地已安装的浏览器。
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
      // 使用 Playwright 固定的 Chromium，而不是依赖本机特定的 Edge
      // 通道。这样可保证本地与 CI 运行可复现；安装依赖后请执行
      // 一次 `npx playwright install chromium`。
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel },
    },
  ],
  webServer: [
    {
      // 每次都从空 SQLite 数据库开始。`create_all` 不会
      // 修改已有表，因此旧结构遗留的 e2e.db 会导致
      // 测试套件因缺少字段而失败。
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
      // 直接调用 Vite，使 Playwright 无需通过 npm 包装进程即可关闭服务。
      command: "node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort",
      cwd: ".",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
  ],
});
