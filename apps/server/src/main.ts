import { sandboxStatus } from "@capforge/engine";
import { buildApp, configFromEnv } from "./app.ts";

const host = process.env.CAPFORGE_HOST ?? "127.0.0.1";
const port = Number(process.env.CAPFORGE_PORT ?? 4317);
if (!["127.0.0.1", "::1", "localhost"].includes(host) && process.env.CAPFORGE_ALLOW_REMOTE !== "1") {
  console.error(
    "Refusing to bind a non-loopback address: the API has no authentication yet. Set CAPFORGE_ALLOW_REMOTE=1 to override.",
  );
  process.exit(2);
}
const app = await buildApp(configFromEnv());
const sb = sandboxStatus();
console.error(`capforge-server: sandbox ${sb.mode}: ${sb.detail}`);
await app.listen({ host, port });
