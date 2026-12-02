#!/usr/bin/env bash
set -euo pipefail

MODEL="gpt-6-astra"
COPILOT_MCP_DIR="${HOME}/.gemini/antigravity/scratch/copilot-mcp"
USE_LINK=0
SKIP_MCP_BUILD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --model) MODEL="$2"; shift 2 ;;
    --mcp-dir) COPILOT_MCP_DIR="$2"; shift 2 ;;
    --link) USE_LINK=1; shift ;;
    --skip-mcp-build) SKIP_MCP_BUILD=1; shift ;;
    -h|--help)
      echo "Usage: $0 [--model <name>] [--mcp-dir <path>] [--link] [--skip-mcp-build]"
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
GIT_BIN="$(require_cmd git 'Install Git.')"
AGY_BIN="$(require_cmd agy 'Install Google Antigravity CLI.')"
COPILOT_BIN="$(require_cmd copilot 'Run: npm install -g @github/copilot && copilot login')"

echo "  node:    ${NODE_BIN}"
echo "  git:     ${GIT_BIN}"
echo "  agy:     ${AGY_BIN}"
echo "  copilot: ${COPILOT_BIN}"

if [[ "${SKIP_MCP_BUILD}" -eq 0 ]]; then
  echo "[2/5] Cloning / updating upstream unveroleone/copilot-mcp..."
  if [[ -d "${COPILOT_MCP_DIR}/.git" ]]; then
    git -C "${COPILOT_MCP_DIR}" pull --ff-only
  else
    mkdir -p "$(dirname "${COPILOT_MCP_DIR}")"
    git clone https://github.com/unveroleone/copilot-mcp.git "${COPILOT_MCP_DIR}"
  fi
  (
    cd "${COPILOT_MCP_DIR}"
    npx -y pnpm install --frozen-lockfile || true
    npx -y pnpm build
  )
else
  echo "[2/5] Skipping upstream copilot-mcp clone/build (--skip-mcp-build)."
fi

DIST_INDEX="${COPILOT_MCP_DIR}/dist/index.js"
if [[ ! -f "${DIST_INDEX}" ]]; then
  echo "Error: compiled entrypoint not found: ${DIST_INDEX}" >&2
  exit 1
fi

echo "[3/5] Registering global 'copilot' MCP server in agy..."
"${AGY_BIN}" mcp add \
  --env "COPILOT_MCP_BIN=${COPILOT_BIN}" \
  --env "COPILOT_MODEL=${MODEL}" \
  copilot \
  "${NODE_BIN}" \
  "${DIST_INDEX}"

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

echo "[5/5] Validating plugin and verifying registration..."
"${AGY_BIN}" plugin validate "${PLUGIN_DEST}" --strict
"${AGY_BIN}" mcp list
"${AGY_BIN}" plugin list

echo ""
echo "Done! Start a new Antigravity conversation (or reload VS Code) to activate."
