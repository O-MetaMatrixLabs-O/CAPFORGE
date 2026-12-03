/** Child process for the cross-process audit test: appends N records to a shared audit log. */
import { JsonlAuditLog } from "@capforge/engine";

const [path, who, countArg] = process.argv.slice(2);
if (!path || !who || !countArg) throw new Error("usage: audit-writer <path> <name> <count>");
const log = new JsonlAuditLog(path);
for (let i = 0; i < Number(countArg); i++) {
  await log.append({
    principal: who,
    channel: "internal",
    operationId: "test.write",
    permissions: ["read"],
    decision: "allowed",
    approved: false,
    inputSha256: "a".repeat(64),
    target: { name: "x" },
  });
}
