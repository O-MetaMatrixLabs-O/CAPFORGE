import { spawnSync } from "node:child_process";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "diag-"));
const shim = "C:\\ProgramData\\chocolatey\\bin\\sqlite3.exe";
const real = "C:\\ProgramData\\chocolatey\\lib\\SQLite\\tools\\sqlite3.exe";
const seed = "CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 0);\nINSERT INTO items (id, name, qty) VALUES (1, 'apple', 10), (2, 'banana', 5);";
for (const [label, exe] of [["shim", shim], ["real", real]]) {
  console.log("exists", label, existsSync(exe));
  const db = join(dir, label + ".db");
  const s = spawnSync(exe, ["-batch", "-bail", db, seed], { encoding: "utf8", cwd: dir });
  console.log(label, "seed", s.status, JSON.stringify(s.stdout), JSON.stringify(s.stderr), s.error?.message);
  const variants = {
    plain: ["-batch","-bail","-readonly","-safe","-nofollow","-json","--",db,"SELECT name, qty FROM items WHERE id = 1"],
    plainRel: ["-batch","-bail","-readonly","-safe","-nofollow","-json","--",label+".db","SELECT name, qty FROM items WHERE id = 1"],
    cmdPragma: ["-batch","-bail","-readonly","-safe","-nofollow","-json","-cmd","PRAGMA query_only=ON","--",db,"SELECT name, qty FROM items WHERE id = 1"],
    cmdExplain: ["-batch","-bail","-readonly","-safe","-nofollow","-json","-cmd",".explain off","--",db,"SELECT name, qty FROM items WHERE id = 1"],
    both: ["-batch","-bail","-readonly","-safe","-nofollow","-json","-cmd","PRAGMA query_only=ON","-cmd",".explain off","--",db,"SELECT name, qty FROM items WHERE id = 1"],
  };
  for (const [k, a] of Object.entries(variants)) {
    const r = spawnSync(exe, a, { encoding: "utf8", cwd: k === "plainRel" ? dir : undefined });
    console.log(label, k, "exit", r.status, "out", JSON.stringify(r.stdout), "err", JSON.stringify(r.stderr));
  }
}

// --- which layer adds HOMEDRIVE/LOGONSERVER/...? ---
const env = { SystemRoot: process.env.SystemRoot, TEMP: dir, TMP: dir, USERPROFILE: dir, HOME: dir, PATH: process.env.PATH };
const n = spawnSync(process.execPath, ["-p", "Object.keys(process.env).join(',')"], { env, encoding: "utf8" });
console.log("node child env keys:", n.stdout.trim());
for (const [label, exe] of [["jq-shim", "C:\\ProgramData\\chocolatey\\bin\\jq.exe"]]) {
  const r = spawnSync(exe, ["-n", "-c", "$ENV|keys"], { env, encoding: "utf8" });
  console.log(label, "env keys:", r.stdout.trim(), r.stderr.trim());
}
const g = spawnSync("where", ["jq"], { encoding: "utf8" });
console.log("where jq:", g.stdout);
