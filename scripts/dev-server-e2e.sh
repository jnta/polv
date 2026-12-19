#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
DB="${POLV_E2E_DB:-/tmp/polv-e2e.sqlite}"
rm -f "$DB" "$DB-wal" "$DB-shm"
export POLV_DB="$DB"
exec cargo run -j 2 -p polv-desktop --bin polv-dev-server
