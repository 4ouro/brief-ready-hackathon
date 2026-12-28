import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Browser code and shared code must never pull in server code, which holds the API key.
    files: ["src/components/**", "src/lib/**"],
    rules: { "no-restricted-imports": ["error", { patterns: ["@/server/*", "**/server/*"] }] },
  },
  {
    // Shared code runs on both sides, so it cannot depend on the screens.
    files: ["src/lib/**"],
    rules: { "no-restricted-imports": ["error", { patterns: ["@/server/*", "**/server/*", "@/components/*", "**/components/*"] }] },
  },
  globalIgnores([".next/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);
