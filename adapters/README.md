# adapters/ — target adapter profiles

| Adapter | Target | License of target | Operations | Status |
| --- | --- | --- | --- | --- |
| [`jq`](jq/src/index.ts) | jq ≥ 1.7 | MIT | `jq.version`, `jq.eval`, `jq.validate_json` (read); `jq.eval_to_artifact` (write, approval) | Verified (15/15 cases in CI) |

An adapter is a declarative `AdapterProfile` — data, not executable code (ADR-0009). See CONTRIBUTING.md → "Adding an adapter".
