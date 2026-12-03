# Security Policy

## Supported versions

CAPFORGE is pre-alpha (0.1.x). Only the `main` branch receives fixes.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private vulnerability reporting on this repository
(Security → Report a vulnerability) if enabled; otherwise contact the repository owner (@O-MetaMatrixLabs-O, MetaMatrix Labs LLC) privately. Include affected
commit, reproduction steps and impact. We aim to acknowledge within 5 business days and to agree a disclosure timeline
with the reporter.

## Security model in one paragraph

CAPFORGE executes third-party software on behalf of AI agents. v0.1 provides a process-level sandbox (no shell, minimal
environment, scratch directory, timeouts, output and memory limits), deny-by-default capability authorization with
approval gates, executable hash pinning, package integrity checks and a hash-chained audit log. It does **not** yet
provide network or filesystem-read isolation, API authentication, or package signatures. Do not expose the API beyond
loopback and do not point v0.1 at untrusted binaries. Full analysis: [THREAT_MODEL.md](THREAT_MODEL.md).

## Scope

In scope: this repository's code, generated packages, CI configuration. Out of scope: vulnerabilities in target
applications themselves (report upstream), in REA or CLI-Anything (report to those projects).
