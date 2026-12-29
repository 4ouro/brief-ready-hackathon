import { defineConfig, devices } from "@playwright/test";

/** Tests the production build, because the strict security policy only applies there. Run `npm run build` first. */
export default defineConfig({
  testDir: "e2e",
  outputDir: "../test-results",
  fullyParallel: true,
  // GitHub's machines are slow: a test that takes 6 seconds here can pass the usual 30 there.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // On GitHub, a failed test is named on the pull request.
  reporter: process.env.GITHUB_ACTIONS ? [["list"], ["github"]] : "list",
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
    // The tests answer every API call themselves, so this key and this database are never used.
    env: { MONGODB_URI: "mongodb://127.0.0.1:1", AI_MODE: "on", ANTHROPIC_API_KEY: "sk-ant-not-a-real-key" },
  },
});
