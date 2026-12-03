import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgedJqPackage } from "../../../tests/helpers/jq.ts";
import { MemoryAuditLog } from "./audit.ts";
import { Harness } from "./harness.ts";
import { assertSafeJqFilter } from "./jq-filter.ts";
import { Policy } from "./policy.ts";

const denied = (f: string) => expect(() => assertSafeJqFilter(f)).toThrowError(/jq|filter/i);
const allowed = (f: string) => expect(() => assertSafeJqFilter(f)).not.toThrow();

describe("assertSafeJqFilter", () => {
  it("rejects module and file builtins", () => {
    denied('import "secret" as $s {search:"/tmp"}; $s');
    denied('import "a" as a; a::f');
    denied('include "lib"; f');
    denied('"x" | modulemeta');
    denied("get_search_list");
    denied("input_filename");
    denied('{search:"/x"} as $o | import "a" as $a; 1'); // still a token outside strings
  });

  it("rejects them regardless of whitespace, newlines, and surrounding code", () => {
    denied('\n\t import\n"secret"\tas $s;\n$s');
    denied('.a|include"x";.');
    denied("(import)");
    denied('"\\(import "x" as $d; $d)"'); // inside string interpolation is code
    denied('"a\\("b\\(include "x"; 1)")"'); // nested interpolation
  });

  it("rejects banned words even as field names or object keys (use bracket/quoted forms)", () => {
    denied(".import");
    denied("{import: 1}");
    denied("{include}");
  });

  it("rejects banned words in comments and backslash-continued comments (no comment/string desync)", () => {
    denied("1 # import is not allowed here\n");
    denied('1 # \\\n" import "x" as $d; $d');
    denied("1 # trailing backslash \\");
  });

  it("rejects unterminated strings and interpolations", () => {
    denied('"abc');
    denied('"\\(1 + 2');
  });

  it("does not let a string hide a real directive after it", () => {
    denied('"a" as $x | import "b" as b; $x');
    denied('"\\"" | import "b" as b; 1');
    denied('"\\\\" | include "b"; 1');
  });

  it("allows ordinary programs, strings that mention the words, and similar identifiers", () => {
    allowed(".items | map(select(.price > 10) | .name)");
    allowed('$greeting + ", " + $who');
    allowed('"import"');
    allowed('"please include this: import \\"x\\""');
    allowed('select(.action == "import")');
    allowed('.["import"]');
    allowed('{"include": 1}');
    allowed('"\\(.a) and \\(.b | tostring)"');
    allowed(".important, .included, .imports, .input_filenames, my_import");
    allowed("[.[] | select(. > 1)] # keep the large ones\n | length");
    allowed("def f: . + 1; f");
    allowed("-1");
  });
});

describe("jq.eval and jq.eval_to_artifact against real jq", () => {
  async function setup() {
    const { map } = await forgedJqPackage();
    const audit = new MemoryAuditLog();
    const artifactDir = await mkdtemp(join(tmpdir(), "capforge-art-"));
    const harness = new Harness({
      map,
      policy: new Policy({ grants: "*", allowedPermissions: ["read", "write"], preApproved: ["jq.eval_to_artifact"] }),
      audit,
      artifactDir,
    });
    return { harness, audit };
  }
  const ctx = { principal: "test", channel: "internal" as const };

  it("does not read a host JSON file through import (audit repro H1)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "capforge-secret-"));
    await writeFile(join(dir, "secret.json"), '{"secret":"hunter2"}');
    const { harness, audit } = await setup();
    const r = await harness.invoke(
      "jq.eval",
      { filter: `import "secret" as $s {search:"${dir}"}; $s`, nullInput: true },
      ctx,
    );
    expect(r).toMatchObject({ ok: false, error: { code: "FILTER_DENIED" } });
    expect(JSON.stringify(r)).not.toContain("hunter2");
    const rec = audit.records.at(-1);
    expect(rec?.decision).toBe("denied");
    expect(rec?.argv).toBeUndefined(); // never reached execution
  });

  it("blocks include, modulemeta, get_search_list and input_filename on jq.eval", async () => {
    const { harness } = await setup();
    for (const filter of ['include "x"; 1', '"x" | modulemeta', "get_search_list", "input_filename"]) {
      const r = await harness.invoke("jq.eval", { filter, nullInput: true }, ctx);
      expect(r, filter).toMatchObject({ ok: false, error: { code: "FILTER_DENIED" } });
    }
  });

  it("applies the same guard to jq.eval_to_artifact", async () => {
    const { harness } = await setup();
    const r = await harness.invoke(
      "jq.eval_to_artifact",
      { filter: 'import "x" as $d; $d', input: 1, artifactName: "x.json" },
      ctx,
    );
    expect(r).toMatchObject({ ok: false, error: { code: "FILTER_DENIED" } });
  });

  it("still evaluates normal filters, including strings that mention import", async () => {
    const { harness } = await setup();
    const r = await harness.invoke(
      "jq.eval",
      { filter: '.a | ascii_downcase | . + " import"', input: { a: "X" } },
      ctx,
    );
    expect(r).toMatchObject({ ok: true, output: { results: ["x import"] } });
  });

  it("the forged capability map carries the guard on both filter operations", async () => {
    const { map } = await forgedJqPackage();
    for (const id of ["jq.eval", "jq.eval_to_artifact"]) {
      const op = map.operations.find((o) => o.id === id);
      expect(op?.execution.guards?.jqFilter).toEqual({ input: "filter" });
    }
  });

  it("explains the guard as defense in depth, not as a missing sandbox", async () => {
    const { harness } = await setup();
    const r = await harness.invoke("jq.eval", { filter: 'import "x" as x; .', input: 1 }, ctx);
    expect(r).toMatchObject({ ok: false, error: { code: "FILTER_DENIED" } });
    const message = "error" in r && r.error ? r.error.message : "";
    expect(message).toMatch(/defense in depth/i);
    expect(message).toMatch(/only protection when the sandbox is off/i);
    expect(message).not.toMatch(/does not yet isolate|does not isolate|ADR-0007/i);
  });
});
