#!/usr/bin/env bash
# Checks that slice 0.3 could not run (the screen was locked, so no synthetic
# mouse event reached any window and the occluded window painted irregularly):
# C11 element bounds from pointer events, C12 a drag that starts in one mod
# block and ends in another, and transition timing on a visible window.
#
#   docs/redesign/spikes/c12/pointer-check.sh
#
# Needs an unlocked screen. It opens the probe in the scratch window
# (DESK_SHOT_HOME, default ~/.config/herdr-app-desk-shot-03), takes the pointer
# and the keyboard focus for about 3 s, gives both back, then prints PASS or
# FAIL per check from the probe's logs. Coordinates are window points of the
# harness window (1280x820 at zoom 0.8889) for desk-probe-interact.json.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
export DESK_SHOT_HOME="${DESK_SHOT_HOME:-$HOME/.config/herdr-app-desk-shot-03}"
HUB="$DESK_SHOT_HOME/hub"
APP_BIN="/Applications/Herdr.app/Contents/MacOS/Herdr"
MOUSE="$(mktemp -d)/mouse"
ROW2=(140 114)
DST=(768 318)
TILE=(107 207)

swiftc -O -o "$MOUSE" "$ROOT/docs/redesign/spikes/c11/mouse.swift"
if ! "$MOUSE" 0 front >/dev/null; then
  echo "pointer-check: the screen is locked; unlock it and run again" >&2
  exit 3
fi

"$ROOT/tools/desk-shot.sh" --mod "$ROOT/docs/redesign/spikes/probe/desk-probe" \
  --layout "$ROOT/docs/redesign/spikes/probe/layouts/desk-probe-interact.json" --wait 1.5 pointer-before >/dev/null

pid=""
for p in $(pgrep -f "$APP_BIN" || true); do
  if ps -E -p "$p" -o command= 2>/dev/null | grep -q "HERDR_APP_HOME=$DESK_SHOT_HOME\( \|$\)"; then pid="$p"; fi
done
[[ -n "$pid" ]] || { echo "pointer-check: no scratch window" >&2; exit 1; }

latest() { ls -t "$HUB"/desk-probe-"$1"-*.json | head -1; }

# C11: moves give every element its box; a release on the tile morphs it to dst.
"$MOUSE" "$pid" --global move 600 300
"$MOUSE" "$pid" --global move "${TILE[@]}"
sleep 0.3
# C12: press row-2 in src, drag into dst, release there.
"$MOUSE" "$pid" --global drag "${ROW2[@]}" "${DST[@]}" 24 480
sleep 0.4
"$MOUSE" "$pid" --global click "${TILE[@]}"
sleep 0.12
HERDR_APP_HOME="$DESK_SHOT_HOME" herdr-app shot "$ROOT/.shots/pointer-morph.png" >/dev/null
sleep 0.8

src="$(latest src)"
dst="$(latest dst)"

echo "C11 first tile move (bounds as reported, and position minus local_position):"
jq -c '.events[] | select(.event == "first-tile-window-move") | {position, local_position, bounds, zoom}' "$src"
echo "C11 morph from the pointer box:"
jq -c '.events[] | select(.event == "morph") | {from, to}' "$src" | tail -1
if jq -e '[.events[] | select(.event == "morph" and .from != null and .to != null)] | length > 0' "$src" >/dev/null; then
  echo "C11 bounds: PASS (check .shots/pointer-morph.png: the ghost sits between the tile and dst)"
else
  echo "C11 bounds: FAIL (use the layout geometry, 06 change 15)"
fi

# Motion timing: the switch knob at x8 (960 ms) should be part way at 0.15 s and 0.45 s.
"$MOUSE" "$pid" --global move 600 300
HERDR_APP_HOME="$DESK_SHOT_HOME" herdr-app do desk-probe.slow:8 >/dev/null
HERDR_APP_HOME="$DESK_SHOT_HOME" herdr-app do desk-probe.switch >/dev/null
for at in 1 2 3; do
  sleep 0.15
  HERDR_APP_HOME="$DESK_SHOT_HOME" herdr-app shot "$ROOT/.shots/pointer-switch-$at.png" >/dev/null
done
echo "Motion: look at .shots/pointer-switch-{1,2,3}.png: the knob should be part way in 1 and 2 and at its end in 3"

echo "C12 dst events:"
jq -c '.events[] | select(.event == "drag-hover" or .event == "drop" or .event == "first-dst-window-move-during-drag" or .event == "first-dst-own-move-during-drag" or .event == "dst-own-up")' "$dst"
if jq -e '[.events[] | select(.event == "drag-hover" and .isOver == true and .pressed_button == "left")] | length > 0' "$dst" >/dev/null \
  && jq -e '[.events[] | select(.event == "drop" and .id == "row-2")] | length > 0' "$dst" >/dev/null; then
  echo "C12 cross-block drag: PASS"
else
  echo "C12 cross-block drag: FAIL (fallback: no tab-row drop, 06 change 16)"
fi
