import { defineConfig } from "@playwright/test";

// Runs against the built app on its own port and its own throwaway database.
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4312", viewport: { width: 1100, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] },
  webServer: {
    command: "node scripts/seed.ts && node server/src/main.ts",
    url: "http://127.0.0.1:4312/api/health",
    env: { PORT: "4312", DB_PATH: "test-results/e2e.db" },
    reuseExistingServer: false,
  },
});
