#!/usr/bin/env bash
# Download a version-and-checksum-pinned gitleaks binary and scan this repository.
# CI uses `detect` (full git history). A local hook uses `protect` (staged changes).
# We do not use gitleaks-action: some accounts require a commercial license for it.
set -euo pipefail

GITLEAKS_VERSION="8.30.1"

# Official SHA-256 sums from
# https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_checksums.txt
checksum_for() {
  case "$1" in
    linux_x64) echo "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb" ;;
    linux_arm64) echo "e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080" ;;
    darwin_x64) echo "dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709" ;;
    darwin_arm64) echo "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5" ;;
    *) echo "unsupported gitleaks platform: $1" >&2; return 1 ;;
  esac
}

platform() {
  local os arch
  os="$(uname -s | tr '[:upper:]' '[:lower:]')"
  arch="$(uname -m)"
  case "$os-$arch" in
    linux-x86_64 | linux-amd64) echo "linux_x64" ;;
    linux-aarch64 | linux-arm64) echo "linux_arm64" ;;
    darwin-x86_64 | darwin-amd64) echo "darwin_x64" ;;
    darwin-arm64) echo "darwin_arm64" ;;
    *) echo "unsupported OS/arch: $os $arch" >&2; return 1 ;;
  esac
}

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE="${GITLEAKS_CACHE:-$ROOT/.cache/gitleaks}"
PLAT="$(platform)"
SUM="$(checksum_for "$PLAT")"
ARCHIVE="gitleaks_${GITLEAKS_VERSION}_${PLAT}.tar.gz"
URL="https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/${ARCHIVE}"
BIN="${CACHE}/gitleaks-${GITLEAKS_VERSION}-${PLAT}"

install_gitleaks() {
  if [[ -x "$BIN" ]]; then
    return 0
  fi
  mkdir -p "$CACHE"
  local tmp
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' RETURN
  curl -fsSL -o "${tmp}/${ARCHIVE}" "$URL"
  if command -v sha256sum >/dev/null 2>&1; then
    echo "${SUM}  ${tmp}/${ARCHIVE}" | sha256sum -c -
  else
    echo "${SUM}  ${tmp}/${ARCHIVE}" | shasum -a 256 -c -
  fi
  tar -xzf "${tmp}/${ARCHIVE}" -C "$tmp" gitleaks
  mv "$tmp/gitleaks" "$BIN"
  chmod 0755 "$BIN"
}

install_gitleaks

mode="${1:-detect}"
case "$mode" in
  detect)
    # Full repository history. CI must check out with fetch-depth: 0.
    exec "$BIN" detect --source "$ROOT" --redact --verbose --exit-code 1
    ;;
  protect)
    exec "$BIN" protect --source "$ROOT" --staged --redact --verbose --exit-code 1
    ;;
  version)
    exec "$BIN" version
    ;;
  *)
    echo "usage: $0 [detect|protect|version]" >&2
    exit 2
    ;;
esac
