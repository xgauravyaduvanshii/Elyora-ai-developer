#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18+ is required. Install Node.js first, then rerun this script." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Node.js 18+ is required. Found $(node -v)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PACKAGE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
WORKSPACE_DIR="$(cd "${PACKAGE_DIR}/.." && pwd)"

mkdir -p "${HOME}/.elyora-vps"
chmod 700 "${HOME}/.elyora-vps"

cd "${WORKSPACE_DIR}"
npm install
npm run build --workspace @elyora/vps
npm link --workspace @elyora/vps

echo "Elyora VPS CLI installed."
echo "Next:"
echo "  elyora-vps init --server <ELYORA_AI_URL> --api-key <INFRA_API_KEY>"
echo "  elyora-vps service install"
