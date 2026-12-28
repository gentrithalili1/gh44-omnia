#!/usr/bin/env bash
# Copies the live Herdr setup into this folder: the gh44-omnia and gh44-desk layouts, keys and settings.
# Run after any change in ~/.config/herdr-app, then commit.
# Fails when the layout uses a mod that is neither Herdr's nor in gh44-omnia/mods, so the gallery entry stays whole.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The gallery entry: the layout, keys and mods, laid out like ~/.config/herdr-app.
ENTRY="$HERE/gh44-omnia"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
LAYOUT=gh44-omnia
# Omnia Desk, kept beside the main layout; skipped when it is not installed.
DESK_LAYOUT=gh44-desk
EXTRA_LAYOUTS="$DESK_LAYOUT"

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
synced="layouts/$LAYOUT.json"
for extra in $EXTRA_LAYOUTS; do
  if [ ! -f "$APP_HOME/layouts/$extra.json" ]; then
    echo "skipped layouts/$extra.json: not installed"
    continue
  fi
  target="$ENTRY/layouts/$extra.json"
  # Desk's is read beside the kept frame first, below.
  [ "$extra" != "$DESK_LAYOUT" ] || target="$target.live"
  copy_without_home "$APP_HOME/layouts/$extra.json" "$target"
  synced="$synced layouts/$extra.json"
done
copy_without_home "$APP_HOME/keys.json" "$HERE/keys.json"
copy_without_home "$APP_HOME/settings.json" "$HERE/settings.json"

# Desk's conductor rewrites the canvas for the shown tab (real terminal addresses in it) and flips
# the sidebar stack: those go back to the frame kept here. Sizes stay live. The right panel is the
# frame's too, closed, with its live width: a live layout from before it does not take it out here.
D="$ENTRY/layouts/$DESK_LAYOUT.json"
if [ -f "$D.live" ]; then
  jq --indent 2 --slurpfile kept "$D" '
    def kept($id): first($kept[0] | .. | objects | select(.id == $id));
    walk(if type != "object" then .
      elif .id == "canvas" then kept("canvas")
      elif .id == "side" then del(.hidden, .active) + (kept(.id) | {hidden, active} | with_entries(select(.value != null)))
      elif .id == "desk" then (first(.children[] | select(.id? == "right") | .size) // null) as $size
        | .children |= map(select(.id? != "right")) + [kept("right") + (if $size then {size: $size} else {} end)]
      else . end)' "$D.live" > "$D.tmp"
  mv "$D.tmp" "$D"
  rm -f "$D.live"
fi
# Desk's keys, when the live keys have them: the gallery entry carries them in their own file.
DESK_KEYS="$ENTRY/layouts/$DESK_LAYOUT.keys.json"
if jq -e --arg section "layout:$DESK_LAYOUT" 'has($section)' "$APP_HOME/keys.json" > /dev/null 2>&1; then
  jq --indent 2 --arg layout "layout:$DESK_LAYOUT" --arg mod "mod:$DESK_LAYOUT" \
    '{($layout): .[$layout], ($mod): (.[$mod] // {})}' "$APP_HOME/keys.json" > "$DESK_KEYS.tmp"
  mv "$DESK_KEYS.tmp" "$DESK_KEYS"
  synced="$synced layouts/$DESK_LAYOUT.keys.json"
fi
echo "synced: $synced keys.json settings.json"

# The cross-mod files (crew.js, crewIcon.js, stores.js): gh44-agents holds the master, the other mods a copy.
node "$HERE/tools/sync-shared.mjs"

# The gallery layout opens with the side panel shown on Omnia, whatever the live window had.
L="$ENTRY/layouts/$LAYOUT.json"
# Your tabbed-changes (install.sh puts it in the Changes slot) stays out of it: Herdr's changes panel goes back.
jq --indent 2 'walk(if type == "object" and .id == "panel" then del(.hidden) elif type == "object" and .id == "panel-body" then .active = "omnia" elif type == "object" and .id == "changes" and .type == "block" then .content.mod = "changes" else . end)' "$L" > "$L.tmp" && mv "$L.tmp" "$L"

shipped=$(jq -r 'keys[]' "$APP_HOME/installed.json")
ours=$(cd "$ENTRY/mods" && ls -d */ | tr -d /)
layouts=("$ENTRY/layouts/$LAYOUT.json")
for extra in $EXTRA_LAYOUTS; do
  if [ -f "$ENTRY/layouts/$extra.json" ]; then layouts+=("$ENTRY/layouts/$extra.json"); fi
done
used=$(jq -r '.. | objects | .mod? // empty' "${layouts[@]}" | sort -u)
missing=()
for name in $used; do
  grep -qxF "$name" <<< "$shipped" && continue
  grep -qxF "$name" <<< "$ours" && continue
  missing+=("$name")
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "the layouts use mods the gallery entry does not carry: ${missing[*]}" >&2
  echo "  your own mod: move it to gh44-omnia/mods/ and run install.sh to link it" >&2
  echo "  someone else's: take it out of the layout; gh44-omnia ships without third-party mods" >&2
  exit 1
fi

