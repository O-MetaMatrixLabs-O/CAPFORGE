import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * Dashboard end-to-end tests. Four scenarios, each with its own real API (apps/server) and a production build of the
 * dashboard (`pnpm forge:build` must have run): a seeded machine, a fresh one, one whose audit log was tampered with,
 * and one where the API is down. Ports are fixed and local to 127.0.0.1.
 */
const state = join(process.env.CAPFORGE_E2E_DIR ?? tmpdir(), "capforge-e2e");
const scenario = (name: string, mode: "seeded" | "tampered" | "empty", apiPort: number, webPort: number) => ({
  name,
  apiPort,
  webPort,
  servers: [
    {
      command: `node e2e/seed.ts ${mode} ${JSON.stringify(join(state, name))} && node apps/server/src/main.ts`,
      url: `http://127.0.0.1:${apiPort}/api/health`,
      env: { CAPFORGE_PORT: String(apiPort), CAPFORGE_HOME: join(state, name) },
    },
    {
      command: `pnpm --filter @capforge/forge exec next start -p ${webPort} -H 127.0.0.1`,
      url: `http://127.0.0.1:${webPort}/status`,
      env: { CAPFORGE_API_URL: `http://127.0.0.1:${apiPort}` },
    },
  ],
});

const scenarios = [
  scenario("seeded", "seeded", 4511, 3511),
  scenario("empty", "empty", 4512, 3512),
  scenario("tampered", "tampered", 4513, 3513),
];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  outputDir: "test-results",
  use: { trace: "retain-on-failure", ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
  projects: [
    ...scenarios.map((s) => ({
      name: s.name,
      testMatch: `${s.name}.spec.ts`,
      use: { baseURL: `http://127.0.0.1:${s.webPort}` },
    })),
    // The API is deliberately not started: nothing listens on 4599.
    { name: "api-down", testMatch: "api-down.spec.ts", use: { baseURL: "http://127.0.0.1:3514" } },
    { name: "screenshots", testMatch: "screenshots.spec.ts", use: { baseURL: "http://127.0.0.1:3511" } },
    { name: "layout", testMatch: "layout.spec.ts", use: { baseURL: "http://127.0.0.1:3511" } },
  ],
  webServer: [
    ...scenarios.flatMap((s) => s.servers),
    {
      command: "pnpm --filter @capforge/forge exec next start -p 3514 -H 127.0.0.1",
      url: "http://127.0.0.1:3514/status",
      env: { CAPFORGE_API_URL: "http://127.0.0.1:4599" },
    },
  ].map((s) => ({ ...s, reuseExistingServer: !process.env.CI, timeout: 120_000, stdout: "ignore", stderr: "pipe" })),
});
