import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CapforgeError } from "./util.ts";
import { resolveWorkspaceFile } from "./workspace-path.ts";

function expectPathDenied(fn: () => unknown) {
  try {
    fn();
    throw new Error("expected PATH_DENIED");
  } catch (e) {
    expect(e).toBeInstanceOf(CapforgeError);
    expect((e as CapforgeError).code).toBe("PATH_DENIED");
  }
}

describe("resolveWorkspaceFile", () => {
  it("resolves a relative file inside the workspace", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-ws-"));
    await writeFile(join(ws, "demo.db"), "x");
    expect(resolveWorkspaceFile(ws, "demo.db")).toBe(join(ws, "demo.db"));
  });

  it("rejects traversal, absolute paths, URI names, and missing files when mustExist", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-ws-"));
    await writeFile(join(ws, "demo.db"), "x");
    expectPathDenied(() => resolveWorkspaceFile(ws, "../escape.db"));
    expectPathDenied(() => resolveWorkspaceFile(ws, "/etc/passwd"));
    expectPathDenied(() => resolveWorkspaceFile(ws, ":memory:"));
    expectPathDenied(() => resolveWorkspaceFile(ws, "file:demo.db"));
    expectPathDenied(() => resolveWorkspaceFile(ws, "missing.db"));
  });

  it("allows a new file in an existing workspace directory when mustExist is false", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-ws-"));
    expect(resolveWorkspaceFile(ws, "new.db", { mustExist: false })).toBe(join(ws, "new.db"));
  });

  it("rejects a symlink even when it points inside the workspace", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-ws-"));
    await writeFile(join(ws, "demo.db"), "x");
    await symlink(join(ws, "demo.db"), join(ws, "link.db"));
    expectPathDenied(() => resolveWorkspaceFile(ws, "link.db"));
  });

  it("rejects a symlink that escapes the workspace", async () => {
    const ws = await mkdtemp(join(tmpdir(), "capforge-ws-"));
    await mkdir(join(ws, "sub"));
    await symlink("/etc/passwd", join(ws, "sub", "x.db"));
    expectPathDenied(() => resolveWorkspaceFile(ws, "sub/x.db"));
  });
});
