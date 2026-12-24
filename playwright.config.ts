import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4187";
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const touch = { hasTouch: true, isMobile: true, deviceScaleFactor: 3 };
export default defineConfig({
  testDir: "./e2e",
  timeout: 120000,
  workers: 2,
  reporter: "list",
  use: { baseURL, headless: true, actionTimeout: 10000 },
  webServer: {
    command: "pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 4187 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: "phone",
      use: { browserName: "chromium", ...touch, viewport: { width: 390, height: 844 } },
    },
    {
      name: "short",
      use: { browserName: "chromium", ...touch, viewport: { width: 844, height: 390 } },
    },
    { name: "desktop", use: { browserName: "chromium", ...desktop } },
    { name: "webkit", use: { browserName: "webkit", ...desktop } },
  ],
});
