import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "adapters/*/src/**/*.test.ts",
      "apps/server/src/**/*.test.ts",
      "apps/cli/src/**/*.test.ts",
      "tests/**/*.test.ts",
    ],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: "v8",
      // Measured, not enforced: there is deliberately no threshold yet (see docs/TESTING.md).
      include: ["packages/*/src/**/*.ts", "adapters/*/src/**/*.ts", "apps/server/src/**/*.ts", "apps/cli/src/**/*.ts"],
      exclude: ["**/*.test.ts", "**/bin/**", "apps/server/src/main.ts"],
      reporter: ["text-summary", "json-summary", "lcov"],
      reportsDirectory: "coverage",
    },
  },
});
