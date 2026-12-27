# The `capforge` command

One command for the whole flow: check the machine, forge a package, serve it to an MCP client. No new dependencies
(Node's `util.parseArgs`); the code is in `apps/cli/`.

```bash
pnpm install
pnpm capforge --help          # from a clone (works the same on Linux and Windows)
node apps/cli/src/bin/capforge.ts --help   # what the pnpm script runs
```

`capforge` is not published to npm yet. `mcp-config` always writes absolute paths to the Node binary and to the CLI file
in your clone, so the generated client configuration does not depend on `PATH`.

## Commands

| Command | What it does |
| --- | --- |
| `capforge doctor` | Checks Node (>= 22.18.0), pnpm, the state directory, jq and sqlite3 on PATH, and the OS sandbox. On Linux: bubblewrap, `prlimit`, a real sandbox self-test, and a diagnosis with exact fix commands when user namespaces are blocked (sysctl, AppArmor). On Windows/macOS it states that the sandbox is unavailable and points at `--no-sandbox`. |
| `capforge forge <target>` | Discover the target (pin the binary by sha256, inspect `--version`/`--help`), build the capability map, run the validation cases against the real binary, package and install. Supported targets: `jq`, `sqlite3`. Anything else exits 4 with a clear message (discovery for arbitrary CLIs is not implemented). Idempotent: an installed package that still matches the pinned binary is reused unless `--force`. |
| `capforge serve <package>` | Runs a package as an MCP server on stdio. This is what MCP clients launch. stdout carries only protocol traffic. |
| `capforge mcp-config <package>` | Prints a ready-to-paste client configuration (`--format claude-desktop` (default) / `cursor` / `vscode`). JSON only on stdout; hints on stderr. |
| `capforge list` | Installed packages. |
| `capforge inspect <package>` | Target pin, operations (verified or not), permission classes, which need approval, validation results, integrity check. |
| `capforge demo` | jq and sqlite3 end to end: discover, validate, package, serve, call through a real MCP client, audit. |

`<package>` is a registry name (`jq-capabilities`, optionally `@0.1.0`) or a package directory.
State lives in `~/.capforge/cli` (`$CAPFORGE_HOME`, or `--home <dir>`).

Every command has `--help`. Common flags: `--json` (machine-readable output where it applies), `--home`, `--no-sandbox`
(development only), `--debug` (stack traces).

## Sandbox and `--no-sandbox`

Targets run inside bubblewrap on Linux ([ADR-0013](../adr/0013-os-sandbox-bubblewrap.md)) and inside a per-run
AppContainer + Job Object on Windows ([ADR-0015](../adr/0015-windows-sandbox-appcontainer.md); a first slice, tested only on
GitHub's Windows runner; files Windows lets every app container read, such as System32, stay readable). On Windows,
`doctor` and the preflight start the sandbox once and refuse with the reason if it does not work, and `doctor` warns
when a tool is found but cannot run inside it (for example when a Chocolatey shim cannot be resolved safely). **macOS has no sandbox yet**: there
the CLI refuses to run a target and says so up front, unless you pass `--no-sandbox` (or set `CAPFORGE_SANDBOX=off`). That runs the real tool as an
ordinary child process with your permissions: no filesystem or network isolation. The flag is loud (a warning on stderr,
`sandbox.mode: off` in `/api/health`, and the sandbox report in every audit record says `isolated: false`). `mcp-config`
only puts `--no-sandbox` into the config when you ask for it, and warns when you do.

## Errors and exit codes

Errors print as `capforge: CODE: message` followed by hint lines; no stack trace unless `--debug` (or `CAPFORGE_DEBUG=1`).

| Exit | Meaning | Codes you may see |
| --- | --- | --- |
| 0 | success | |
| 1 | internal error (a bug; re-run with `--debug`), or an engine error code the CLI has no specific exit code for (its own code is printed) | `INTERNAL`, others |
| 2 | usage error | `USAGE` |
| 3 | environment problem | `NODE_TOO_OLD`, `TARGET_NOT_INSTALLED`, `INTAKE_NOT_FOUND`, `SANDBOX_UNAVAILABLE`, `SANDBOX_FAILED`, `DOCTOR_FAILED`, `AUDIT_UNWRITABLE`, `STATE_UNWRITABLE` |
| 4 | not found | `PACKAGE_NOT_FOUND`, `REGISTRY_NOT_FOUND`, `TARGET_UNSUPPORTED` |
| 5 | something ran and failed | `VALIDATION_FAILED`, `PACKAGE_INTEGRITY`, `DEMO_FAILED` |

## Sample output (Linux, from a real run)

```text
$ capforge doctor
CAPFORGE doctor (linux x64, Node 24.22.1)

  [ ok ] Node.js 24.22.1 (needs >= 22.18.0)
  [ ok ] pnpm 10.34.6
  [ ok ] state directory /tmp/cfdoc is writable
  [ ok ] bubblewrap 0.12.0 at /usr/bin/bwrap
  [ ok ] prlimit at /usr/bin/prlimit (resource limits)
  [ ok ] sandbox self-test passed (kernel 6.12.113+): namespaces, seccomp and limits work
  [ ok ] jq found at /usr/bin/jq (jq-1.7)
  [ ok ] sqlite3 found at /usr/bin/sqlite3 (3.46.1 2024-08-13 ...)

8 ok, 0 warning(s), 0 failed
```

```text
$ capforge forge jq
Forged jq-capabilities@0.1.0 (jq 1.7)
  binary      /usr/bin/jq
  sha256      b0b41584d8c82894b00e6963b1ec25ee8a22645993796eb373fea831c34a30be
  validation  16/16 cases passed against the real binary
  package     /tmp/cfdoc/registry/packages/jq-capabilities/0.1.0

operation            status    permissions  approval
-------------------  --------  -----------  --------------
jq.version           verified  read         no approval
jq.eval              verified  read         no approval
jq.validate_json     verified  read         no approval
jq.eval_to_artifact  verified  write        needs approval

$ capforge forge nmap
capforge: TARGET_UNSUPPORTED: 'nmap' is not a supported target. Supported: jq, sqlite3.
  CAPFORGE only forges targets that have a reviewed adapter profile (adapters/). Discovery for arbitrary CLIs is on the roadmap, not implemented.
```

```text
$ capforge demo
[1/2] jq: discover -> validate -> package
    jq-capabilities@0.1.0: 4 operations, 16/16 validation cases passed against /usr/bin/jq
[2/2] sqlite3: discover -> validate -> package
    sqlite3-capabilities@0.1.0: 7 operations, 17/17 validation cases passed against /usr/bin/sqlite3
...
  [ ok ] sqlite3: DROP TABLE through the read tool is refused (SQL_CLASS_DENIED)
  [ ok ] audit: all 3 executions ran isolated (sandbox report in the audit log)

10/10 checks passed. Audit log: /tmp/cfdoc/demo/audit/mcp.jsonl
```

`capforge demo` writes only under `<home>/demo`, recreates that directory on each run, and prints the same checks every
time. It never touches your installed registry.

## MCP client configuration

```bash
capforge forge jq
capforge mcp-config jq-capabilities            # Claude Desktop shape (also valid for Cursor: --format cursor)
```

Linux output (paths are yours):

```json
{
  "mcpServers": {
    "capforge-jq": {
      "command": "/usr/local/lib/nodejs/node",
      "args": ["/home/you/CAPFORGE/apps/cli/src/bin/capforge.ts", "serve", "/home/you/.capforge/cli/registry/packages/jq-capabilities/0.1.0", "--home", "/home/you/.capforge/cli"]
    }
  }
}
```

On Windows, use `--no-sandbox`; the paths are absolute with escaped backslashes. Illustrative output (the shape and the
escaping are asserted by `apps/cli/src/commands.test.ts`; Windows CI parses the real output with PowerShell):

```json
{
  "mcpServers": {
    "capforge-jq": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": [
        "C:\\Users\\Ada Lovelace\\CAPFORGE\\apps\\cli\\src\\bin\\capforge.ts",
        "serve",
        "C:\\Users\\Ada Lovelace\\.capforge\\cli\\registry\\packages\\jq-capabilities\\0.1.0",
        "--home", "C:\\Users\\Ada Lovelace\\.capforge\\cli",
        "--no-sandbox"
      ]
    }
  }
}
```

No shell is involved in launching the server (the client runs `command` with `args`), so spaces in paths need no
extra quoting beyond JSON escaping. Where the file goes: Claude Desktop `%APPDATA%\Claude\claude_desktop_config.json`
(Windows) or `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or
`~/.config/Claude/claude_desktop_config.json` (Linux); Cursor `~/.cursor/mcp.json`; VS Code `.vscode/mcp.json`
(`--format vscode` uses VS Code's `servers` key with `"type": "stdio"`). These locations come from the clients'
documentation; we have not exercised the configuration inside Claude Desktop, Cursor or VS Code themselves, only with
the official MCP SDK client.

Defaults are least privilege (read class only, approval-gated operations not offered). Add `--grant`, `--allow`,
`--approve`, `--workspace` to widen explicitly (see `capforge serve --help`).

## What this does not do (yet)

- `forge` supports only jq and sqlite3. No generic discovery.
- Packages pin the absolute path and sha256 of the binary **on the machine that forged them**. Copying a package to
  another machine will be refused by the integrity pin; there is no `rebind` command yet. The registry index itself is
  relocatable (relative paths), so moving `~/.capforge` on one machine works.
- No npm release, no installer, no Windows service/auto-start.
