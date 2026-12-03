# Security Policy

## Supported versions

CAPFORGE is pre-alpha (0.1.x). Only the `main` branch receives fixes.

## Reporting a vulnerability

Please **do not open a public issue**.

This repository is currently **private**. GitHub's native private vulnerability reporting and secret
scanning are not available on a private personal repository, so please report vulnerabilities by a
**direct GitHub message to the owner, [@O-MetaMatrixLabs-O](https://github.com/O-MetaMatrixLabs-O)**.
Include the affected commit, reproduction steps, and impact.

We aim to acknowledge within 5 business days and to agree a disclosure timeline with the reporter.

No security email is published yet. When the repository is made public (that step requires explicit
owner approval), GitHub private vulnerability reporting will be enabled and this policy will be
updated. A dedicated `security@` address may be added later; it is not required to report a issue
today.

## Security model in one paragraph

CAPFORGE executes third-party software on behalf of AI agents. On Linux every target process runs in a bubblewrap
OS sandbox (minimal read-only filesystem, no network, separate namespaces, dropped capabilities, seccomp denylist,
resource and process limits; fail closed, ADR-0013) on top of process hygiene (no shell, minimal environment, scratch
directory, timeouts, output caps), deny-by-default capability authorization with approval gates, executable hash
pinning, package integrity checks and a hash-chained audit log. It does **not** provide a VM-grade boundary (the host
kernel is shared), egress filtering for the `network` class, a sandbox on macOS/Windows, API authentication, or package
signatures. Do not expose the API beyond loopback, and still review binaries before pointing CAPFORGE at them. Full analysis: [THREAT_MODEL.md](THREAT_MODEL.md).

Dependabot alerts and security updates are enabled. Secret scanning in CI uses a version-and-checksum-pinned
[gitleaks](https://github.com/gitleaks/gitleaks) binary over the full git history (see
`.github/workflows/gitleaks.yml` and `scripts/gitleaks.sh`). A local pre-commit hook is available at
`scripts/gitleaks-pre-commit.sh`.

## Scope

In scope: this repository's code, generated packages, CI configuration. Out of scope: vulnerabilities in target
applications themselves (report upstream), in REA or CLI-Anything (report to those projects).
