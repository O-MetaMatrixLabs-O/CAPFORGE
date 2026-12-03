import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { stateHome } from "./util.ts";

describe("stateHome", () => {
  it("defaults to an absolute directory under the user's home, independent of the cwd", () => {
    expect(stateHome("mcp", {}, "/home/alice")).toBe(join("/home/alice", ".capforge", "mcp"));
    expect(stateHome("server", {}, "/home/alice")).toBe(join("/home/alice", ".capforge", "server"));
    const before = process.cwd();
    try {
      process.chdir(tmpdir());
      expect(stateHome("mcp", {}, "/home/alice")).toBe(join("/home/alice", ".capforge", "mcp"));
    } finally {
      process.chdir(before);
    }
  });

  it("honours CAPFORGE_HOME, resolving relative values to an absolute path", () => {
    expect(stateHome("mcp", { CAPFORGE_HOME: "/var/lib/capforge" }, "/home/alice")).toBe(resolve("/var/lib/capforge"));
    const rel = stateHome("server", { CAPFORGE_HOME: "state" }, "/home/alice");
    expect(isAbsolute(rel)).toBe(true);
    expect(rel).toBe(resolve(process.cwd(), "state"));
  });

  it("treats a blank CAPFORGE_HOME as unset", () => {
    expect(stateHome("mcp", { CAPFORGE_HOME: "  " }, "/h")).toBe(join("/h", ".capforge", "mcp"));
  });
});
