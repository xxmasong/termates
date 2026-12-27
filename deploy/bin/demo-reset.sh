#!/usr/bin/env bash
set -euo pipefail

DIR=${CLOUD_CLIENT_DIST:-/opt/termates/dist/client}
SECONDS_DOWN=${DEMO_RESET_SECONDS:-300}

write_status() {
  local content=$1
  local temporary
  temporary=$(mktemp "${DIR}/.demo-status.json.XXXXXX")
  chmod 0644 "$temporary"
  printf '%s\n' "$content" >"$temporary"
  mv -f "$temporary" "${DIR}/demo-status.json"
}

write_available() {
  write_status '{"maintenance":false,"until":null}'
}

trap write_available EXIT INT TERM

until=$(date -u -d "@$(($(date +%s) + SECONDS_DOWN))" +'%Y-%m-%dT%H:%M:%SZ')
write_status "{\"maintenance\":true,\"until\":\"${until}\"}"
sleep "$SECONDS_DOWN"
write_available
