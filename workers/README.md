# workers/ — isolated execution workers (Planned)

The OS sandbox already lives in the engine: on 64-bit Linux every target process runs in bubblewrap
(`packages/engine/src/sandbox/`, ADR-0013). The older process-level provider (`packages/engine/src/sandbox.ts`,
ADR-0007) is still used inside that sandbox, and on its own when the sandbox is off or on Windows/macOS.

This directory is reserved for a future out-of-process worker if the Engine is extracted from the monolith.
Nothing in this directory is implemented yet.
