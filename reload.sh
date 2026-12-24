#!/usr/bin/env bash
# Herdr's hot reload does not follow the symlinks into this repo.
# Check the mods, then switch layouts away and back to the one shown, so they load fresh.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
AWAY_LAYOUT="main"
FALLBACK_LAYOUT="gh44-omnia"
# herdr-app check stops a render that runs past about 50 ms ("interrupted"), which gh44-desk's can:
# only that failure is tried again, as in desk-try.sh and setup/files.sh.
CHECK_TRIES=20

check_mod() {
  local try out
  for ((try = 1; try <= CHECK_TRIES; try++)); do
    out="$(herdr-app check "$1" 2>&1)" && { echo "check passed: $1"; return 0; }
    grep -q '^interrupted' <<<"$out" || break
  done
  echo "$out" >&2
  return 1
}

for dir in "$HERE"/gh44-omnia/mods/*/; do check_mod "$APP_HOME/mods/$(basename "$dir")"; done
shown="$(herdr-app status 2>/dev/null | jq -r '.layout // empty' || true)"
if [[ -z "$shown" || "$shown" == "$AWAY_LAYOUT" ]]; then shown="$FALLBACK_LAYOUT"; fi
herdr-app do layout.switch "{\"name\":\"$AWAY_LAYOUT\"}" >/dev/null
herdr-app do layout.switch "{\"name\":\"$shown\"}" >/dev/null
echo "reloaded: $shown"
