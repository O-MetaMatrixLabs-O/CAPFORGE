/** TEMPORARY diagnostics for child-process creation inside the Windows sandbox. Removed before review. */
import { join } from "node:path";
import { probeSandbox, type SandboxResult, appContainerExecutionProvider as sb } from "@capforge/engine";
import { describe, it } from "vitest";

const onWindows = process.platform === "win32";
const usable = onWindows ? await probeSandbox("win32") : { ok: false };
const SYSTEM32 = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
const CMD = join(SYSTEM32, "cmd.exe");
const NODE = process.execPath;
const limits = { timeoutMs: 8_000, maxOutputBytes: 64 * 1024 };
const show = (label: string, r: SandboxResult) =>
  console.log(
    "DIAG " +
      label +
      " :: exit=" +
      r.exitCode +
      " timedOut=" +
      r.timedOut +
      " ms=" +
      r.durationMs +
      "\n  OUT=" +
      JSON.stringify(r.stdout.slice(0, 800)) +
      "\n  ERR=" +
      JSON.stringify(r.stderr.slice(0, 800)),
  );

describe.skipIf(!usable.ok)("DIAG", () => {
  it("variants", async () => {
    const js = (code: string) => sb.run({ executable: NODE, args: ["-e", code], limits });
    const q = JSON.stringify;
    show(
      "a node->cmd spawnSync",
      await js(
        "const r=require('child_process').spawnSync(" +
          q(CMD) +
          ",['/d','/c','echo hi']);console.log(JSON.stringify({s:r.status,e:r.error&&r.error.code,o:String(r.stdout)}))",
      ),
    );
    show(
      "b node->node spawnSync",
      await js(
        "const r=require('child_process').spawnSync(process.execPath,['-e','console.log(1)']);console.log(JSON.stringify({s:r.status,e:r.error&&r.error.code,o:String(r.stdout)}))",
      ),
    );
    show(
      "c node->node detached",
      await js(
        "try{const c=require('child_process').spawn(process.execPath,['-e','1'],{detached:true,stdio:'ignore'});console.log('pid',c.pid)}catch(e){console.log('ERR',e.code)}",
      ),
    );
    show(
      "d cmd->node",
      await sb.run({
        executable: CMD,
        args: ["/d", "/c", NODE + " -e console.log(42) & echo rc=%errorlevel%"],
        limits,
      }),
    );
    show(
      "e cmd->cmd",
      await sb.run({ executable: CMD, args: ["/d", "/c", "cmd /d /c echo nested-ok & echo rc=%errorlevel%"], limits }),
    );
    show(
      "f node->cmd /k x3 async",
      await js(
        "const cp=require('child_process');const k=[];for(let i=0;i<3;i++){try{k.push(cp.spawn(" +
          q(CMD) +
          ",['/d','/k'],{stdio:['pipe','ignore','ignore']}))}catch(e){console.log('ERR',e.code)}}console.log('pids',k.map(x=>x.pid).join(','));setTimeout(()=>{k.forEach(x=>x.kill());console.log('done');process.exit(0)},500)",
      ),
    );
    show(
      "g node console.log only",
      await js("console.log('alive');setTimeout(()=>{console.log('later');process.exit(0)},300)"),
    );
    show(
      "h node->cmd async echo",
      await js(
        "const c=require('child_process').spawn(" +
          q(CMD) +
          ",['/d','/c','echo kid']);c.stdout.on('data',d=>process.stdout.write('GOT '+d));c.on('error',e=>console.log('ERR',e.code));c.on('close',x=>console.log('close',x))",
      ),
    );
  }, 120_000);
});
