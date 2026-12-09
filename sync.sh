#!/usr/bin/env bash
# Copies the live Herdr setup into this folder: the gh44-omnia layout, keys and settings.
# Run after any change in ~/.config/herdr-app, then commit.
# Fails when the layout uses a mod that is neither Herdr's nor in gh44-omnia/mods, so the gallery entry stays whole.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The gallery entry: the layout, keys and mods, laid out like ~/.config/herdr-app.
ENTRY="$HERE/gh44-omnia"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
LAYOUT=gh44-omnia
EXTRA_LAYOUTS=""

# The home folder is recorded as $HOME, so the setup works for any user; install.sh fills it in.
# Matched as plain text (awk index), so a home folder with regex or sed characters stays whole.
copy_without_home() {
  awk '{
    home = ENVIRON["HOME"]; line = $0; out = ""
    while (home != "" && (i = index(line, home)) > 0) {
      next_char = substr(line, i + length(home), 1)
      out = out substr(line, 1, i - 1) (next_char == "/" || next_char == "\"" ? "$HOME" : home)
      line = substr(line, i + length(home))
    }
    print out line
  }' "$1" > "$2"
}

mkdir -p "$ENTRY/layouts"
copy_without_home "$APP_HOME/layouts/$LAYOUT.json" "$ENTRY/layouts/$LAYOUT.json"
for extra in $EXTRA_LAYOUTS; do copy_without_home "$APP_HOME/layouts/$extra.json" "$ENTRY/layouts/$extra.json"; done
copy_without_home "$APP_HOME/keys.json" "$HERE/keys.json"
copy_without_home "$APP_HOME/settings.json" "$HERE/settings.json"
echo "synced: layouts/$LAYOUT.json $EXTRA_LAYOUTS keys.json settings.json"

# The cross-mod files (crew.js, crewIcon.js, stores.js): gh44-agents holds the master, the other mods a copy.
node "$HERE/tools/sync-shared.mjs"

# The gallery layout opens with the side panel shown on Omnia, whatever the live window had.
L="$ENTRY/layouts/$LAYOUT.json"
# Your tabbed-changes (install.sh puts it in the Changes slot) stays out of it: Herdr's changes panel goes back.
jq --indent 2 'walk(if type == "object" and .id == "panel" then del(.hidden) elif type == "object" and .id == "panel-body" then .active = "omnia" elif type == "object" and .id == "changes" and .type == "block" then .content.mod = "changes" else . end)' "$L" > "$L.tmp" && mv "$L.tmp" "$L"

shipped=$(jq -r 'keys[]' "$APP_HOME/installed.json")
ours=$(cd "$ENTRY/mods" && ls -d */ | tr -d /)
used=$(jq -r '.. | objects | .mod? // empty' "$ENTRY/layouts/$LAYOUT.json" | sort -u)
missing=()
for name in $used; do
  grep -qxF "$name" <<< "$shipped" && continue
  grep -qxF "$name" <<< "$ours" && continue
  missing+=("$name")
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "the layout uses mods the gallery entry does not carry: ${missing[*]}" >&2
  echo "  your own mod: move it to gh44-omnia/mods/ and run install.sh to link it" >&2
  echo "  someone else's: take it out of the layout; gh44-omnia ships without third-party mods" >&2
  exit 1
fi

