# Phase I research roadmap (6–12 months)

**Status:** Proposed plan for a possible NSF SBIR Phase I (solicitation NSF 26-510: up to $305k; full proposals due 2027-03-04 or 2027-07-07, 5 p.m. America/Chicago). This roadmap is not a submission and not an approved budget.
**Date:** 2026-12-02 (America/Chicago). **Update (2026-12-03):** workstream 0 (OS sandbox) landed in PR #7 (ADR-0013, bubblewrap, fail closed on Linux). The paragraph below describes the baseline as of 2026-12-02, not the current product.

Phase I is about *measuring* whether automated transformation of discovered interfaces into secure, permission-aware, validated capabilities is feasible. Shipping more hand-written adapters is support work, not the research outcome.

Assumes a solo PI (Matthew Marinelli) with possible part-time contractors (second labeler, security review). Scope is set so a single PI can finish measurements, not a platform rewrite.

## Critical workstream 0 — Filesystem and network sandboxing

This is on the **critical path**. ADR-0007 already records that the current sandbox is process-level only (`shell: false`, env minimization, scratch cwd, timeouts, output caps, Linux `prlimit`). It does **not** isolate the filesystem or block network egress. The sqlite3 adapter must not be pointed at untrusted software; a Gitea evaluation must not start until egress can be controlled.

### Evaluation (months 0–3, overlap with labeling)

Compare, against the same threat-driven tests and a portability matrix (x86_64 Linux CI, and a Raspberry Pi / aarch64 check):

| Technology | Role to evaluate | Portability note (to be verified, not assumed) |
| --- | --- | --- |
| [bubblewrap](https://github.com/containers/bubblewrap) (`bwrap`) | User-namespace FS and network namespace, bind-mount workspace only | Common on Linux; confirm aarch64 / Pi |
| [nsjail](https://github.com/google/nsjail) | Namespace + seccomp profiles, time/rlimit | Confirm ARM builds and maintenance status at experiment start |
| [gVisor](https://gvisor.dev/) (`runsc`) | Userspace kernel, stronger isolation | Historically strongest on x86_64; ARM support must be *measured*, not promised |
| Rootless [Podman](https://podman.io/) | Container isolation without a root daemon | Heavier; good for Gitea-as-target *and* as an executor; Pi resource limits |
| Landlock + seccomp (Linux LSM / syscall filter) | In-process or wrapper FS restriction and syscall deny-lists | Attractive for low-overhead CLI invokes; feature availability varies by kernel |

No one technology is pre-selected. A provider that cannot pass the acceptance tests on the development Linux hosts is rejected. If no provider passes on Pi/ARM, document that limitation rather than claiming portable isolation.

### Threat-driven acceptance tests (must pass before networked or untrusted targets)

The official suite will be versioned as `tests/security/sandbox-acceptance` (name may change). At minimum:

1. **Egress deny:** a helper that tries TCP/UDP/DNS to an external address (and to the host) fails when the profile is "no network."
2. **Egress allow-list:** only a pre-declared host:port (e.g. the ephemeral Gitea) is reachable; everything else fails.
3. **Filesystem write escape:** attempts to write outside the workspace (including `../`, symlink races, `/tmp` escape, `/etc`, `$HOME`) fail or are rolled back; the host file is unchanged.
4. **Filesystem read escape:** reading `/etc/shadow`, SSH keys, and a canary file outside the workspace fails.
5. **sqlite3 confinement backup:** even if the SQL classifier were bypassed, `ATTACH` of a path outside the workspace cannot modify that file (defense in depth).
6. **No ambient credentials:** the sandboxed process does not inherit user SSH keys, cloud tokens, or the audit-log signing material.
7. **Resource bounds:** CPU and memory limits still hold; a tight fork/file bomb is stopped.
8. **Approval/policy still bind:** isolation is not a way around CAPFORGE policy (destructive still requires grant + approval).
9. **Audit:** every denied escape attempt is reflected in the audit trail or a sandbox log linked from it.

Failure of any of 1–6, 8 is a **go/no-go** failure for starting the Gitea experiment.

## Milestones

Times are elapsed months from a theoretical Phase I start (or, if work begins earlier with owner approval, from that start). They are planning estimates, not contracted dates.

| ID | Months | Milestone | Deliverables | Acceptance |
| --- | --- | --- | --- | --- |
| **M0** | 0–1 | Freeze the baseline and the experimental protocol | This pack stays the contract; gold-label codebook v1; second-rater plan; frozen jq/sqlite3 diagnostic split; adversarial corpus v0 from existing tests | Codebook reviewed; no generator numbers reported as results yet |
| **M1** | 1–3 | Sandbox provider selected and acceptance tests green on CI Linux | Provider ADR (successor to ADR-0007); CI job; written Pi/ARM result (pass or documented fail) | Tests 1–9 above pass on CI; no networked target work until then |
| **M2** | 2–5 | Generator v1 on development targets (jq, sqlite3) | Rules-only control + optional LLM generator, both hash-pinned; diagnostic scores; failure analysis of the 103-element inventory vs generated candidates | Destructive FN reported; if > 0, safety stop ([experiment-design.md](experiment-design.md)); jq/sqlite3 scores labeled **diagnostic** |
| **M3** | 4–8 | Held-out HTTP/OpenAPI target (Gitea, pre-registered subset) | Pinned Gitea image; gold labels; comparison to an OpenAPI-to-MCP baseline (e.g. AWS Labs server) on the same subset; official TO-1–TO-5 numbers for this target | Sandbox acceptance still green; taxonomy respected (paths ≠ capabilities) |
| **M4** | 6–10 | Held-out MCP-broker target | Minimal broker sufficient to import, classify, validate, and re-expose a pinned OSS MCP server; official metrics | Default policy does not federate unvalidated tools |
| **M5** | 8–12 | Cross-target report and pitch/proposal refresh | Phase I technical report with matrices, numerators/denominators, negative results; revised quantitative targets from *data*; security findings | H1 accepted, rejected, or accepted with stated limits — no unmeasured claims |

Optional **M3b** (if time): `git` CLI as an incremental third official CLI, not a substitute for M3 or M4.

## Cross-cutting deliverables

- Frozen datasets and packages (redacted) in the repository.
- Adversarial corpus growth at M1 and M3.
- Engineering-time sheets starting at M3 (not back-filled).
- Living status in `docs/IMPLEMENTATION_STATUS.md` (generated from JSON).
- No NSF Pitch, SAM.gov, or grant submission from this roadmap without Matthew's explicit approval.

## Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Sandbox provider fails portability or acceptance | Gitea delayed or cut | Start M1 immediately; fall back to a smaller local HTTP fixture only if Gitea cannot be isolated; report the limitation |
| Generator destructive FN > 0 | H1 fails for unreviewed generation | Fail closed, mandatory review gate, report honestly |
| OpenAPI baseline already "good enough" on Gitea | Novelty shrinks on that architecture | That is a valid result; emphasize CLI/MCP-broker and the safety/validation metrics |
| Solo-PI overload | Missed M4 or weak gold labels | Pre-register cuts (git first to drop); budget a second labeler |
| LLM variance or policy change | Irreproducible A condition | Pin models; rules-only control; n=3 |
| Scope explosion (full Gitea API, full git porcelain) | Unfinished official eval | Pre-registered subsets |
| Legal/ToS or credential incidents | Ethical/safety failure | Local fixtures only; no production tokens |
| Adapter or measurement code changes after the pinned SHA | Baseline pin drift | Keep citing SHAs; re-measure and update the freeze if the adapter changes |

## What "done" means for Phase I

Phase I is complete when official scores for TO-1–TO-5 exist on **at least two architectures beyond the manual CLI baseline** (Gitea and an MCP server, or a documented substitution), the sandbox acceptance tests are public in CI, H1 is accepted or rejected with evidence, and the report does not describe unbuilt generation as a product feature.

It is **not** complete merely because more documentation or more hand-written adapters exist.
