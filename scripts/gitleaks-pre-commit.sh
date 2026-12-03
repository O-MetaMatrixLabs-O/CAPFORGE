#!/usr/bin/env bash
# Git pre-commit hook: scan staged changes with the pinned gitleaks binary.
# Install (from the repository root):
#   ln -sf ../../scripts/gitleaks-pre-commit.sh .git/hooks/pre-commit
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
exec "$ROOT/scripts/gitleaks.sh" protect
