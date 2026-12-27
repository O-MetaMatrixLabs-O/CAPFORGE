/**
 * jq adapter profile. Declarative: operation templates (argv templates + typed contracts), probes,
 * deliberately excluded options, validation cases and known limitations. The engine decides which
 * templates are offered based on what inspection actually observes in `jq --help`.
 */
import { AdapterProfile } from "@capforge/capability-spec";

const JSON_VALUE = {}; // any JSON value

const limits = {
  timeoutMs: 5_000,
  maxOutputBytes: 1024 * 1024,
  maxMemoryBytes: 512 * 1024 * 1024,
  cpuSeconds: 5,
  maxInputBytes: 1024 * 1024,
};

const filterSchema = {
  type: "string",
  minLength: 1,
  maxLength: 4096,
  description: "jq program (filter), e.g. '.items | map(.name)'. Passed as a single argv element after '--'.",
};

const argsSchema = {
  type: "object",
  description: "Named string arguments, bound as $name via --arg.",
  propertyNames: { pattern: "^[A-Za-z_][A-Za-z0-9_]{0,63}$" },
  additionalProperties: { type: "string", maxLength: 4096 },
  maxProperties: 32,
};

const commonFailures = [
  { code: "INVALID_INPUT", description: "Input failed schema validation." },
  { code: "PROCESS_FAILED", description: "jq exited non-zero (compile error, runtime error, invalid JSON input)." },
  { code: "TIMEOUT", description: "Execution exceeded the operation time limit and was killed." },
  { code: "OUTPUT_LIMIT", description: "jq produced more output than the operation allows." },
  { code: "APPROVAL_REQUIRED", description: "Operation requires explicit approval." },
  { code: "NOT_GRANTED", description: "Caller is not authorized for this operation." },
  { code: "TARGET_INTEGRITY", description: "The jq executable no longer matches the pinned sha256." },
];

export const jqProfile: AdapterProfile = AdapterProfile.parse({
  id: "capforge.adapters.jq",
  version: "0.1.1",
  target: {
    name: "jq",
    command: "jq",
    license: "MIT",
    homepage: "https://jqlang.github.io/jq/",
    versionRange: ">=1.7 <2",
  },
  probes: {
    version: { args: ["--version"], pattern: "^jq-(\\S+)" },
    help: { args: ["--help"] },
  },
  operations: [
    {
      id: "jq.version",
      title: "jq version",
      description: "Report the version of the pinned jq executable.",
      permissions: ["read"],
      sideEffects: [],
      requiresApproval: false,
      requiresOptions: ["--version"],
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: { value: { type: "string" } },
        required: ["value"],
        additionalProperties: false,
      },
      execution: {
        kind: "cli",
        argv: [{ kind: "literal", value: "--version" }],
        stdin: { mode: "none" },
        result: { mode: "text", capture: "^jq-(\\S+)" },
        limits,
      },
      failureModes: commonFailures,
    },
    {
      id: "jq.eval",
      title: "Evaluate a jq filter",
      description:
        "Run a jq filter over a JSON input value and return every result. Input is supplied via stdin and the environment is minimal. Module and file builtins (`import`, `include`, `modulemeta`, `get_search_list`, `input_filename`) are rejected by the harness, so filters cannot load host files through jq's module system.",
      permissions: ["read"],
      sideEffects: [],
      requiresApproval: false,
      requiresOptions: ["--compact-output", "--sort-keys", "--null-input", "--slurp", "--arg"],
      input: {
        type: "object",
        properties: {
          filter: filterSchema,
          input: {
            ...JSON_VALUE,
            description: "JSON input value. Required unless nullInput is true (ignored when nullInput is true).",
          },
          nullInput: { type: "boolean", description: "Use null as the single input (-n)." },
          sortKeys: { type: "boolean", description: "Sort object keys in output (-S)." },
          args: argsSchema,
        },
        required: ["filter"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { results: { type: "array", description: "Every value emitted by the filter, in order." } },
        required: ["results"],
        additionalProperties: false,
      },
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "--compact-output" },
          { kind: "flag", name: "nullInput", flag: "--null-input" },
          { kind: "flag", name: "sortKeys", flag: "--sort-keys" },
          { kind: "named-args", name: "args", flag: "--arg" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "filter" },
        ],
        stdin: { mode: "json", from: "input", requiredUnless: "nullInput" },
        result: { mode: "json-lines" },
        limits,
        guards: { jqFilter: { input: "filter" } },
      },
      failureModes: [
        ...commonFailures,
        {
          code: "FILTER_DENIED",
          description: "The filter uses a blocked module or file construct (import, include, ...).",
        },
        { code: "OUTPUT_PARSE_ERROR", description: "stdout was not valid JSON lines." },
        {
          code: "INPUT_REQUIRED",
          description: "Neither `input` nor `nullInput: true` was given; jq would silently read an empty stdin.",
        },
      ],
    },
    {
      id: "jq.validate_json",
      title: "Validate JSON text",
      description:
        "Check whether a text document is syntactically valid JSON (one or more JSON texts) using jq's parser.",
      permissions: ["read"],
      sideEffects: [],
      requiresApproval: false,
      requiresOptions: [],
      input: {
        type: "object",
        properties: { text: { type: "string", maxLength: 1048576 } },
        required: ["text"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { ok: { type: "boolean" }, message: { type: "string" } },
        required: ["ok"],
        additionalProperties: false,
      },
      execution: {
        kind: "cli",
        argv: [{ kind: "literal", value: "empty" }],
        stdin: { mode: "text", from: "text" },
        result: { mode: "exit-status", trueCodes: [0], falseCodes: [2, 5] },
        limits,
      },
      failureModes: commonFailures,
    },
    {
      id: "jq.eval_to_artifact",
      title: "Evaluate a jq filter and save the results as an artifact",
      description:
        "Same as jq.eval, then the CAPFORGE harness writes the results to a new file in the CAPFORGE artifact directory (never overwrites). Requires explicit approval.",
      permissions: ["write"],
      sideEffects: [
        "creates one file in the CAPFORGE artifact directory (harness-side sink; jq itself writes nothing)",
      ],
      requiresApproval: true,
      requiresOptions: ["--compact-output", "--arg"],
      input: {
        type: "object",
        properties: {
          filter: filterSchema,
          input: JSON_VALUE,
          artifactName: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$" },
        },
        required: ["filter", "artifactName"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          results: { type: "array" },
          artifact: {
            type: "object",
            properties: { name: { type: "string" }, bytes: { type: "integer" }, sha256: { type: "string" } },
            required: ["name", "bytes", "sha256"],
            additionalProperties: false,
          },
        },
        required: ["results", "artifact"],
        additionalProperties: false,
      },
      execution: {
        kind: "cli",
        argv: [
          { kind: "literal", value: "--compact-output" },
          { kind: "literal", value: "--" },
          { kind: "input", name: "filter" },
        ],
        stdin: { mode: "json", from: "input" },
        result: { mode: "json-lines" },
        sink: { kind: "artifact-file", nameFrom: "artifactName" },
        limits,
        guards: { jqFilter: { input: "filter" } },
      },
      failureModes: [
        ...commonFailures,
        {
          code: "FILTER_DENIED",
          description: "The filter uses a blocked module or file construct (import, include, ...).",
        },
        { code: "ARTIFACT_EXISTS", description: "An artifact with that name already exists; nothing is overwritten." },
        { code: "SINK_UNAVAILABLE", description: "No artifact directory configured for this harness." },
      ],
    },
  ],
  excludedOptions: {
    "--from-file": "reads a filter from a host file path (filesystem isolation)",
    "-L": "adds a host module search directory (filesystem isolation); import/include in filters are also rejected by the filter guard",
    "--slurpfile": "reads host files (filesystem isolation)",
    "--rawfile": "reads host files (filesystem isolation)",
    "--color-output": "terminal formatting; irrelevant to structured output",
    "--monochrome-output": "terminal formatting; irrelevant to structured output",
    "--tab": "formatting only; structured output is re-serialized by CAPFORGE",
    "--indent": "formatting only; structured output is re-serialized by CAPFORGE",
    "--unbuffered": "streaming not supported in v0.1",
    "--seq": "application/json-seq framing not supported in v0.1",
    "--stream": "streaming parse not supported in v0.1",
    "--stream-errors": "streaming parse not supported in v0.1",
    "--raw-output0": "NUL-delimited raw output not supported in v0.1",
    "--help": "probe only",
    "--build-configuration": "diagnostic; not exposed in v0.1",
  },
  cases: [
    {
      name: "version reports 1.x",
      operationId: "jq.version",
      input: {},
      expect: { outcome: "ok", matches: { value: "^1\\.\\d+" } },
    },
    {
      name: "identity",
      operationId: "jq.eval",
      input: { filter: ".", input: { a: 1 } },
      expect: { outcome: "ok", output: { results: [{ a: 1 }] } },
    },
    {
      name: "map and select",
      operationId: "jq.eval",
      input: {
        filter: ".items | map(select(.price > 10) | .name)",
        input: {
          items: [
            { name: "a", price: 5 },
            { name: "b", price: 20 },
          ],
        },
      },
      expect: { outcome: "ok", output: { results: [["b"]] } },
    },
    {
      name: "multiple outputs",
      operationId: "jq.eval",
      input: { filter: ".[]", input: [1, 2, 3] },
      expect: { outcome: "ok", output: { results: [1, 2, 3] } },
    },
    {
      name: "null input + args",
      operationId: "jq.eval",
      input: { filter: '$greeting + ", " + $who', nullInput: true, args: { greeting: "hello", who: "world" } },
      expect: { outcome: "ok", output: { results: ["hello, world"] } },
    },
    {
      name: "sort keys",
      operationId: "jq.eval",
      input: { filter: ".", input: { b: 1, a: 2 }, sortKeys: true },
      expect: { outcome: "ok", output: { results: [{ a: 2, b: 1 }] } },
    },
    {
      name: "filter beginning with '-' is not an option",
      operationId: "jq.eval",
      input: { filter: "-1", nullInput: true },
      expect: { outcome: "ok", output: { results: [-1] } },
    },
    {
      name: "compile error surfaces",
      operationId: "jq.eval",
      input: { filter: ".[", input: {} },
      expect: { outcome: "error", code: "PROCESS_FAILED" },
    },
    {
      name: "missing input is an error, not an empty result",
      operationId: "jq.eval",
      input: { filter: "1 + 1" },
      expect: { outcome: "error", code: "INPUT_REQUIRED" },
    },
    {
      name: "schema rejects unknown fields",
      operationId: "jq.eval",
      input: { filter: ".", bogus: true },
      expect: { outcome: "error", code: "INVALID_INPUT" },
    },
    {
      name: "environment is minimal",
      operationId: "jq.eval",
      // Only the fixed variables the providers set may exist (POSIX: HOME LANG LC_ALL PATH TMPDIR, plus PWD which
      // bubblewrap always sets to the private /tmp; Windows: SystemRoot TEMP TMP USERPROFILE HOME PATH). Anything
      // else, such as an inherited secret, would show up here. Windows' hidden "=C:" entries are ignored. On a
      // Windows runner the operating system itself adds HOMEDRIVE HOMEPATH LOGONSERVER SYSTEMDRIVE USERDOMAIN USERNAME
      // WINDIR to a child started with a minimal environment (a plain Node child shows the same set); they are
      // account/location names, not credentials, and are allowed explicitly. The Windows AppContainer sandbox also
      // needs LOCALAPPDATA to start the target (without it CreateProcess fails with error 203), so it is allowed too;
      // it is a folder path, not a credential.
      input: {
        filter:
          '$ENV | keys | map(select((startswith("=") | not) and ((ascii_upcase | IN("HOME","LANG","LC_ALL","PATH","TMPDIR","PWD","SYSTEMROOT","TEMP","TMP","USERPROFILE","HOMEDRIVE","HOMEPATH","LOGONSERVER","SYSTEMDRIVE","USERDOMAIN","USERNAME","WINDIR","LOCALAPPDATA")) | not)))',
        nullInput: true,
      },
      expect: { outcome: "ok", output: { results: [[]] } },
    },
    {
      name: "valid JSON",
      operationId: "jq.validate_json",
      input: { text: '{"a": [1, 2]}' },
      expect: { outcome: "ok", output: { ok: true } },
    },
    {
      name: "invalid JSON",
      operationId: "jq.validate_json",
      input: { text: '{"a": [1, 2' },
      expect: { outcome: "ok", output: { ok: false } },
    },
    {
      name: "write requires approval",
      operationId: "jq.eval_to_artifact",
      input: { filter: ".", input: 1, artifactName: "x.json" },
      expect: { outcome: "error", code: "APPROVAL_REQUIRED" },
    },
    {
      name: "approved write creates artifact",
      operationId: "jq.eval_to_artifact",
      approved: true,
      input: { filter: ".n * 2", input: { n: 21 }, artifactName: "answer.json" },
      expect: { outcome: "ok", output: { results: [42], artifact: { name: "answer.json" } } },
    },
    {
      name: "artifact path traversal rejected",
      operationId: "jq.eval_to_artifact",
      approved: true,
      input: { filter: ".", input: 1, artifactName: "../escape.json" },
      expect: { outcome: "error", code: "INVALID_INPUT" },
    },
  ],
  limitations: [
    "Inspection covers --version and --help only; the jq language itself (builtins, modules) is exposed through the filter string, not mapped per builtin.",
    "Numbers are re-parsed by JavaScript: integers beyond 2^53 and high-precision decimals may lose precision.",
    "Raw (-r) output, streaming (--stream, --seq) and file-based inputs are not exposed.",
    "On 64-bit Linux the default OS sandbox (bubblewrap, ADR-0013) runs jq in an empty root with no network, no home directory and no shell; only the jq binary and its libraries are visible, so a module import cannot read host files. The harness still rejects filters that use import, include, modulemeta, get_search_list or input_filename outside string literals: that is defense in depth, and it is the only filesystem protection when the sandbox is off (`--no-sandbox` or CAPFORGE_SANDBOX=off) or on Windows and macOS, where there is no OS sandbox yet. jq has no network or exec builtins and file-reading options are excluded.",
    'Because of that guard, filters that use the words import, include, modulemeta, get_search_list or input_filename outside strings are rejected, including as field names (use .["import"] or {"import": 1}).',
    "The jq.eval_to_artifact write is performed by the CAPFORGE harness sink, not by jq.",
  ],
});
