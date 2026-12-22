#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
DB="${POLV_E2E_DB:-/tmp/polv-e2e.sqlite}"
rm -f "$DB" "$DB-wal" "$DB-shm"
rm -rf /tmp/polv-e2e-sandboxes /tmp/polv-e2e-factories
export POLV_DB="$DB"
export POLV_FACTORIES_ROOT="/tmp/polv-e2e-factories"
export MOCK_OPENCODE_PORT="${MOCK_OPENCODE_PORT:-4199}"
export POLV_OPENCODE_URL="http://127.0.0.1:${MOCK_OPENCODE_PORT}"
export POLV_OPENCODE_PASSWORD="mock-password"
export POLV_AGENT_SANDBOX_ROOT="/tmp/polv-e2e-sandboxes"
node apps/desktop/tests/mock-opencode.mjs &
MOCK_PID=$!
trap 'kill "$MOCK_PID" 2>/dev/null || true' EXIT INT TERM
cargo run -j 2 -p polv-desktop --bin polv-dev-server
