import { defineConfig, devices } from "@playwright/test";

/** Tests the production build, because the strict security policy only applies there. Run `npm run build` first. */
export default defineConfig({
  testDir: "e2e",
  outputDir: "../test-results",
  fullyParallel: true,
  // Uses the Chrome that is already installed, so there is no browser to download.
  use: { channel: "chrome", baseURL: "http://localhost:3211", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], permissions: ["clipboard-read", "clipboard-write"] } },
    { name: "phone", use: { ...devices["Pixel 7"], permissions: ["clipboard-read", "clipboard-write"] } },
  ],
  webServer: {
    command: "npm run start -- --port 3211",
    cwd: "..",
    url: "http://localhost:3211",
    // The tests answer /api/review themselves, so this key is never used.
    env: { MONGODB_URI: "", AI_MODE: "on", ANTHROPIC_API_KEY: "sk-ant-not-a-real-key" },
  },
});
