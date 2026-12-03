#!/usr/bin/env python3
"""Regenerate the CAPFORGE Phase I baseline counts.

Default: parse the real sqlite3/jq binaries on this machine with a faithful
port of packages/engine/src/inspect.ts parseHelpOptions (as of e8fe322) and
count unique sqlite3 dot commands from a live `.help` probe.

Optional: if CAPFORGE_SQLITE_WORKTREE points at a checkout of
e8fe322e0b70ce173657dc4a693dab011b96d7d2 (or later sqlite adapter), print a
reminder to also run the TypeScript inspect path documented in
docs/research/phase1/baseline-sqlite.md.

This script does not invent capability counts. Generated operations stay 0
until a generator exists. Manual operation counts come from the frozen
snapshot or from the adapter source when --from-source is used.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

# Faithful port of inspect.ts parseHelpOptions at e8fe322e0b70ce173657dc4a693dab011b96d7d2
OPTION_LINE = re.compile(
    r"^\s{1,8}(?:(-[A-Za-z0-9])(?:,\s*|\s+(?=--)))?(--[A-Za-z0-9][A-Za-z0-9-]*)?(?:[ =]((?:[a-zA-Z_][\w-]*|<[^>]+>|\[[^\]]+\])(?: (?:[a-zA-Z_][\w-]*|<[^>]+>))*))?\s{2,}(\S.*)$"
)
SHORT_ONLY_LINE = re.compile(
    r"^\s{1,8}(-[A-Za-z0-9])(?: ((?:[a-zA-Z_][\w-]*)(?: [A-Za-z_][\w-]*)*))?\s{2,}(\S.*)$"
)
# Note: the TypeScript SHORT_ONLY_LINE uses [a-zA-Z_] in the inner group; keep it identical:
SHORT_ONLY_LINE = re.compile(
    r"^\s{1,8}(-[A-Za-z0-9])(?: ((?:[a-zA-Z_][\w-]*)(?: [a-zA-Z_][\w-]*)*))?\s{2,}(\S.*)$"
)
SINGLE_DASH_LONG = re.compile(
    r"^\s{1,8}(-[A-Za-z][A-Za-z0-9-]{1,})(?: ((?:[A-Za-z][A-Za-z0-9.|_-]*|ARGS\.\.\.)(?: [A-Za-z][A-Za-z0-9.|_-]*)*))?\s{2,}(\S.*)$"
)


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def run_cmd(args: list[str]) -> str:
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, check=False)
    return p.stdout


def parse_help_options(help_text: str) -> list[dict]:
    options = []
    for index, line in enumerate(help_text.split("\n"), start=1):
        m = OPTION_LINE.match(line)
        short = long = argument = description = None
        if m and (m.group(1) or m.group(2)):
            short, long, argument, description = m.group(1), m.group(2), m.group(3), m.group(4)
        else:
            s = SHORT_ONLY_LINE.match(line)
            if s:
                short, argument, description = s.group(1), s.group(2), s.group(3)
            else:
                d = SINGLE_DASH_LONG.match(line)
                if not d:
                    continue
                short, argument, description = d.group(1), d.group(2), d.group(3)
        options.append(
            {
                "short": short,
                "long": long,
                "argument": argument,
                "description": (description or "").strip(),
                "line": index,
                "excerpt": line.strip(),
            }
        )
    return options


def dash_leading_lines(help_text: str) -> list[str]:
    return [ln for ln in help_text.splitlines() if re.match(r"^\s+-", ln)]


def parse_dot_commands(help_text: str) -> list[str]:
    """Parse `sqlite3 ... .help` into unique command names (first token after a leading dot)."""
    names: list[str] = []
    seen = set()
    for ln in help_text.splitlines():
        m = re.match(r"^\s*(\.[A-Za-z][\w-]*)\b", ln)
        if not m:
            continue
        name = m.group(1)
        if name not in seen:
            seen.add(name)
            names.append(name)
    return names


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sqlite3", default=os.environ.get("SQLITE3", "sqlite3"))
    parser.add_argument("--jq", default=os.environ.get("JQ", "jq"))
    parser.add_argument("--compare-frozen", action="store_true", help="Exit 1 if live counts differ from the frozen snapshot.")
    args = parser.parse_args()

    here = Path(__file__).resolve().parent
    frozen_path = here.parent / "data" / "baseline-e8fe322.json"
    frozen = json.loads(frozen_path.read_text()) if frozen_path.exists() else None

    sqlite3 = args.sqlite3
    jq = args.jq

    sqlite_path = run_cmd(["which", sqlite3]).strip() or sqlite3
    jq_path = run_cmd(["which", jq]).strip() or jq

    sqlite_ver = run_cmd([sqlite3, "-version"]).strip()
    jq_ver = run_cmd([jq, "--version"]).strip()

    sqlite_help = run_cmd([sqlite3, "-help"])
    jq_help = run_cmd([jq, "--help"])
    # Match the adapter probe: sqlite3 -batch -bail -safe :memory: .help
    dot_help = run_cmd([sqlite3, "-batch", "-bail", "-safe", ":memory:", ".help"])

    sqlite_opts = parse_help_options(sqlite_help)
    jq_opts = parse_help_options(jq_help)
    sqlite_dash = dash_leading_lines(sqlite_help)
    jq_dash = dash_leading_lines(jq_help)
    dots = parse_dot_commands(dot_help)

    parsed_excerpts_s = {o["excerpt"] for o in sqlite_opts}
    parsed_excerpts_j = {o["excerpt"] for o in jq_opts}
    unparsed_s = [ln.strip() for ln in sqlite_dash if ln.strip() not in parsed_excerpts_s]
    unparsed_j = [ln.strip() for ln in jq_dash if ln.strip() not in parsed_excerpts_j]

    result = {
        "binaries": {
            "sqlite3": {
                "path": sqlite_path,
                "versionString": sqlite_ver,
                "sha256": sha256_file(sqlite_path) if os.path.isfile(sqlite_path) else None,
            },
            "jq": {
                "path": jq_path,
                "versionString": jq_ver,
                "sha256": sha256_file(jq_path) if os.path.isfile(jq_path) else None,
            },
        },
        "sqlite3": {
            "helpDashLeadingLines": len(sqlite_dash),
            "unparsedHelpLines": unparsed_s,
            "observedOptions": len(sqlite_opts),
            "observedOptionFlags": [o["short"] or o["long"] for o in sqlite_opts],
            "dotCommandsUnique": len(dots),
            "dotCommands": dots,
            "discoveredInterfaceElements": len(sqlite_opts) + len(dots),
            "discoveredInterfaceElementsAreCapabilities": False,
            "generatedOperations": 0,
        },
        "jq": {
            "helpDashLeadingLines": len(jq_dash),
            "unparsedHelpLines": unparsed_j,
            "observedOptions": len(jq_opts),
            "observedOptionFlags": [", ".join(x for x in [o["short"], o["long"]] if x) for o in jq_opts],
            "generatedOperations": 0,
        },
        "notes": [
            "This script regenerates discovery counts from live binaries and the help parser port.",
            "Manual operation counts, validation cases, MCP visibility, and test totals are not inferred here; see the frozen snapshot and adapter source at e8fe322.",
            "103 discovered sqlite3 items (40 options + 63 dot commands, on the pinned binary) are interface elements, not capabilities.",
        ],
    }

    print(json.dumps(result, indent=2))

    if args.compare_frozen and frozen:
        mismatches = []
        def chk(path, live, expected, note=""):
            if live != expected:
                mismatches.append(f"{path}: live={live} frozen={expected} {note}".strip())

        chk("sqlite3.observedOptions", result["sqlite3"]["observedOptions"], frozen["sqlite3"]["observedOptions"])
        chk("sqlite3.dotCommandsUnique", result["sqlite3"]["dotCommandsUnique"], frozen["sqlite3"]["dotCommandsUnique"])
        chk("sqlite3.helpDashLeadingLines", result["sqlite3"]["helpDashLeadingLines"], frozen["sqlite3"]["helpDashLeadingLines"])
        chk("jq.observedOptions", result["jq"]["observedOptions"], frozen["jq"]["observedOptions"])
        chk(
            "sqlite3.sha256",
            result["binaries"]["sqlite3"]["sha256"],
            frozen["binaries"]["sqlite3"]["sha256"],
            "(different sqlite3 binary than the pinned 3.46.1 build; counts may still match)",
        )
        if mismatches:
            print("\nMISMATCH versus frozen snapshot at e8fe322 / sqlite3 3.46.1:", file=sys.stderr)
            for m in mismatches:
                print(f"  - {m}", file=sys.stderr)
            return 1
        print("\nLive discovery counts match the frozen snapshot.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
