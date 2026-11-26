# tests/

Cross-package tests. `integration/mcp-stdio.test.ts` is the milestone-1 acceptance test; `docs-sync.test.ts` guards
generated docs; `helpers/jq.ts` forges a real jq package per test file. Package-level tests live next to the code.
`e2e/` is reserved for dashboard Playwright tests (Planned). See [../TESTING.md](../TESTING.md).
