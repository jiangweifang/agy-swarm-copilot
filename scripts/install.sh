#!/usr/bin/env bash
set -euo pipefail

USE_LINK=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --link) USE_LINK=1; shift ;;
    -h|--help)
      echo "Usage: $0 [--link]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
PLUGIN_SRC="${REPO_ROOT}/plugins/copilot-director"
PLUGIN_DEST_ROOT="${HOME}/.gemini/config/plugins"
PLUGIN_DEST="${PLUGIN_DEST_ROOT}/copilot-director"

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: required command '$1' not found. $2" >&2
    exit 1
  fi
  command -v "$1"
}

echo "[1/5] Checking prerequisites..."
NODE_BIN="$(require_cmd node 'Install Node.js 20+.')"
NPM_BIN="$(require_cmd npm 'Install Node.js 20+ (includes npm).')"
AGY_BIN="$(require_cmd agy 'Install Google Antigravity CLI.')"
if command -v copilot >/dev/null 2>&1; then
  COPILOT_BIN="$(command -v copilot)"
else
  echo "  Warning: global 'copilot' CLI not found on PATH. Ensure you have authenticated via 'copilot login'."
  COPILOT_BIN="(bundled via @github/copilot-sdk)"
fi

echo "  node:    ${NODE_BIN}"
echo "  npm:     ${NPM_BIN}"
echo "  agy:     ${AGY_BIN}"
echo "  copilot: ${COPILOT_BIN}"

echo "[2/5] Cleaning up legacy global 'copilot' MCP registration (if present)..."
if "${AGY_BIN}" mcp remove copilot >/dev/null 2>&1; then
  echo "  Removed legacy 'copilot' MCP server from agy."
else
  echo "  No legacy 'copilot' MCP server registered."
fi

echo "[3/5] Installing dependencies and building copilot-director (@github/copilot-sdk)..."
(
  cd "${PLUGIN_SRC}"
  "${NPM_BIN}" install
  "${NPM_BIN}" run build
)

echo "[4/5] Installing 'copilot-director' plugin..."
mkdir -p "${PLUGIN_DEST_ROOT}"
rm -rf "${PLUGIN_DEST}"
if [[ "${USE_LINK}" -eq 1 ]]; then
  ln -s "${PLUGIN_SRC}" "${PLUGIN_DEST}"
  echo "  Symlinked: ${PLUGIN_DEST} -> ${PLUGIN_SRC}"
else
  cp -R "${PLUGIN_SRC}" "${PLUGIN_DEST}"
  echo "  Copied: ${PLUGIN_SRC} -> ${PLUGIN_DEST}"
fi

echo "[5/5] Validating plugin..."
"${AGY_BIN}" plugin validate "${PLUGIN_DEST}" --strict
"${AGY_BIN}" plugin list

echo ""
echo "Done! Start a new Antigravity conversation (or reload VS Code) to activate."
