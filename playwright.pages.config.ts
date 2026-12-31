import { defineConfig, devices } from "@playwright/test";

// LIVE-2: the core-loop smoke test. It drives the build that GitHub Pages
// serves (base /ito/, NO test API) through the UI only, so it catches what the
// test-API suite cannot: base-path breakage, and features that only work
// through window.__ito. Run with `npm run test:smoke`.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pages.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4174/ito/",
    trace: "off",
    acceptDownloads: true,
    ...(executablePath ? { launchOptions: { executablePath, args: ["--no-sandbox"] } } : {}),
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command:
      "npm run build:pages && ITO_BASE=/ito/ npx vite preview --outDir dist-pages --port 4174 --strictPort",
    url: "http://localhost:4174/ito/",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
