# scripts/

| Script | Purpose |
| --- | --- |
| `demo-vertical-slice.ts` | End-to-end milestone-1 demonstration (`pnpm demo`) |
| `render-docs.ts` | Regenerate `docs/IMPLEMENTATION_STATUS.md` and spec JSON Schemas (`pnpm docs:render`) |
| `gitleaks.sh` | Download a checksum-pinned gitleaks binary and scan (`detect` = full history, `protect` = staged) |
| `gitleaks-pre-commit.sh` | Git hook wrapper; install with `ln -sf ../../scripts/gitleaks-pre-commit.sh .git/hooks/pre-commit` |

