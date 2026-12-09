#!/usr/bin/env bash
set -euo pipefail
SUB2API_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ ! -f "$SUB2API_DIR/.runtime.env" ]]; then
  echo 'Run python3 integrations/sub2api/init-local.py first.' >&2
  exit 1
fi
if [[ "${1:-}" == build || "${1:-}" == up ]]; then
  python3 "$SUB2API_DIR/fetch-source.py"
fi
exec docker compose --project-name ai-gateway-sub2api \
  --env-file "$SUB2API_DIR/.runtime.env" \
  -f "$SUB2API_DIR/compose.yaml" "$@"
