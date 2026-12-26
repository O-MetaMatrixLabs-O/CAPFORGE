/**
 * jq filter guard (fail closed).
 *
 * jq programs can reach the host filesystem through the module system: `import "x" as $d {search:"/dir"}`
 * reads any readable `.json` file, `include` / `import "x" as m` load any readable `.jq` file, and
 * `modulemeta` / `get_search_list` expose and walk the module search path. On 64-bit Linux the OS
 * sandbox (bubblewrap, ADR-0013) already hides the host filesystem from jq, but this guard stays as
 * defense in depth, and it is the only filesystem protection when the sandbox is off (`--no-sandbox`
 * / `CAPFORGE_SANDBOX=off`) or on macOS, where there is no OS sandbox yet (on Windows the AppContainer sandbox of
 * ADR-0015 does not hide files Windows grants to all app containers). This guard
 * rejects a filter that uses any of those identifiers outside string literals; string contents are
 * data and stay unrestricted.
 *
 * The scanner is deliberately conservative:
 *  - strings (including `\( ... )` interpolation, which is scanned as code) are skipped correctly;
 *  - comments are scanned too, so a banned word in a comment is rejected (no comment/string desync tricks);
 *  - a comment line ending in a backslash is rejected because jq versions differ on comment continuation;
 *  - an unterminated string or unbalanced interpolation is rejected;
 *  - no exceptions for `.import` or `{import: 1}`: use `.["import"]` / `{"import": 1}` instead.
 */
import { CapforgeError } from "./util.ts";

/** Identifiers that touch module resolution or the filesystem. */
export const JQ_DENIED_IDENTIFIERS: readonly string[] = [
  "import",
  "include",
  "modulemeta",
  "get_search_list",
  "input_filename",
];

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;

function deny(message: string): never {
  throw new CapforgeError("FILTER_DENIED", message);
}

/** Throws `CapforgeError("FILTER_DENIED")` when the jq program uses module/filesystem constructs. */
export function assertSafeJqFilter(filter: string): void {
  // Each stack entry is a string literal, or a code region (top level or inside `\( ... )`) with paren depth.
  type Frame = { kind: "string" } | { kind: "code"; depth: number };
  const stack: Frame[] = [{ kind: "code", depth: 0 }];
  let i = 0;
  while (i < filter.length) {
    const top = stack.at(-1) as Frame;
    const ch = filter[i] as string;
    if (top.kind === "string") {
      if (ch === "\\") {
        if (filter[i + 1] === "(") {
          stack.push({ kind: "code", depth: 0 });
          i += 2;
        } else {
          i += 2;
        }
      } else {
        if (ch === '"') stack.pop();
        i += 1;
      }
      continue;
    }
    // code region
    if (ch === '"') {
      stack.push({ kind: "string" });
      i += 1;
    } else if (ch === "#") {
      let end = filter.indexOf("\n", i);
      if (end === -1) end = filter.length;
      const comment = filter.slice(i, end);
      if (/\\\r?$/.test(comment)) deny("jq comments ending in a backslash are not supported");
      for (const word of comment.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) {
        if (JQ_DENIED_IDENTIFIERS.includes(word)) {
          deny(`jq filter mentions '${word}' (even in a comment); module and file access is not available`);
        }
      }
      i = end;
    } else if (IDENT_START.test(ch)) {
      let j = i + 1;
      while (j < filter.length && IDENT_PART.test(filter[j] as string)) j += 1;
      const word = filter.slice(i, j);
      if (JQ_DENIED_IDENTIFIERS.includes(word)) {
        deny(
          `jq '${word}' is not available: modules, search paths and file-name builtins are blocked ` +
            `as defense in depth on top of the OS sandbox, and as the only protection when the sandbox is off`,
        );
      }
      i = j;
    } else {
      if (stack.length > 1) {
        if (ch === "(") (top as { depth: number }).depth += 1;
        else if (ch === ")") {
          if (top.depth === 0) stack.pop();
          else top.depth -= 1;
        }
      }
      i += 1;
    }
  }
  if (stack.length !== 1) deny("jq filter has an unterminated string or interpolation");
}
