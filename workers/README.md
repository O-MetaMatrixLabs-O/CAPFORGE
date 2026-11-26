# workers/ — isolated execution workers (Planned)

v0.1 executes targets in-process via the `process` `ExecutionProvider` (`packages/engine/src/sandbox.ts`, ADR-0007).
This directory will hold out-of-process workers (bubblewrap / rootless container launchers) that receive a
`SandboxRequest`, enforce network and filesystem isolation, and return a `SandboxResult`. Nothing here is implemented yet.
