#!/usr/bin/env bash
# Render check for Omnia Desk (05-implementation-plan.md §4, spike C8).
#
# Primary harness (C8 a): a second Herdr window with its own HERDR_APP_HOME
# (default ~/.config/herdr-app-desk-shot) on the same herdr-core. It sees the
# same terminals and agents, while selection, focus and layout stay its own,
# so the person's window never changes. One side effect: it is a Herdr client,
# so a real agent it shows that is `done` turns `idle` everywhere. Keep its
# agent block on probe or demo agents (--do 'agent.focus {"terminal":"tN"}').
# The mods and layouts under test are
# copied (not linked: hot reload does not follow symlinks) into that home.
#
#   tools/desk-shot.sh [options] <scene>     shot to .shots/<scene>.png
#
#   --layout <file>     layout JSON to copy in and show (repeatable; the last one is shown)
#   --mod <dir>         mod folder to copy in (repeatable)
#   --do '<json>'       run an app command first, e.g. '{"command":"layout.select","args":{...}}'
#                       or 'layout.toggle {"id":"right"}' (repeatable, in order)
#   --wait <seconds>    settle time before the shot (default 1.5)
#   --live              fallback (C8 b): use the person's window, switch to the
#                       layout, shoot and switch back on exit (trap)
#   --stop              close the scratch window and exit
#
# Examples:
#   tools/desk-shot.sh --mod docs/redesign/spikes/probe/desk-probe \
#     --layout docs/redesign/spikes/probe/layouts/desk-probe.json c7-islands
#   tools/desk-shot.sh --do desk-probe.swap --do 'agent.focus {"terminal":"t13k"}' c1-swap
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SHOT_HOME="${DESK_SHOT_HOME:-$HOME/.config/herdr-app-desk-shot}"
LIVE_HOME="$HOME/.config/herdr-app"
APP="/Applications/Herdr.app"
ZOOM=0.8889
START_TIMEOUT_S=20
RESTORE_LAYOUT="gh44-omnia"

layouts=()
mods=()
actions=()
wait_s=1.5
live=false
scene=""

die() { echo "desk-shot: $*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --layout) layouts+=("$2"); shift 2 ;;
    --mod) mods+=("$2"); shift 2 ;;
    --do) actions+=("$2"); shift 2 ;;
    --wait) wait_s="$2"; shift 2 ;;
    --live) live=true; shift ;;
    --stop) stop=true; shift ;;
    -h|--help) sed -n '2,/^set -euo/p' "$0" | sed '$d'; exit 0 ;;
    -*) die "unknown option $1" ;;
    *) scene="$1"; shift ;;
  esac
done

# The pid of the Herdr process running with HERDR_APP_HOME=$SHOT_HOME, if any.
scratch_pid() {
  local pid
  for pid in $(pgrep -f "$APP/Contents/MacOS/Herdr" || true); do
    if ps -E -p "$pid" -o command= 2>/dev/null | grep -q "HERDR_APP_HOME=$SHOT_HOME\( \|$\)"; then
      echo "$pid"
      return 0
    fi
  done
  return 1
}

if [[ "${stop:-false}" == true ]]; then
  if pid="$(scratch_pid)"; then kill "$pid" && echo "desk-shot: closed scratch window $pid"; else echo "desk-shot: no scratch window"; fi
  exit 0
fi

[[ -n "$scene" ]] || die "give a scene name (see --help)"

# First run: a home that skips the welcome, looks like the person's window
# (fonts, appearance, gh44 themes), stays silent, and lays out like the
# prototype's 1440px: the second window opens at 1280x820 whatever window.json
# says, so zoom 1280/1440 gives a 1440x922 layout (spike C8).
seed_home() {
  mkdir -p "$SHOT_HOME/themes" "$SHOT_HOME/mods" "$SHOT_HOME/layouts"
  [[ -f "$SHOT_HOME/shared.json" ]] || echo '{"frame.welcomed":"skipped"}' >"$SHOT_HOME/shared.json"
  if [[ ! -f "$SHOT_HOME/settings.json" ]]; then
    jq --argjson zoom "$ZOOM" 'del(.layouts) | .zoom = $zoom | .sounds.enabled = false' "$LIVE_HOME/settings.json" >"$SHOT_HOME/settings.json"
  fi
  cp -n "$LIVE_HOME"/themes/gh44-*.json "$SHOT_HOME/themes/" 2>/dev/null || true
  # Notes already seen, so no "Updated to" toast lands in the first shots.
  cp -n "$LIVE_HOME/update-notes.json" "$SHOT_HOME/" 2>/dev/null || true
}

app() { HERDR_APP_HOME="$home" herdr-app "$@"; }

start_scratch() {
  if scratch_pid >/dev/null; then return 0; fi
  open -n -g --env "HERDR_APP_HOME=$SHOT_HOME" "$APP"
  local i
  for ((i = 0; i < START_TIMEOUT_S * 2; i++)); do
    if HERDR_APP_HOME="$SHOT_HOME" herdr-app status >/dev/null 2>&1; then return 0; fi
    sleep 0.5
  done
  die "the scratch window did not start in ${START_TIMEOUT_S}s"
}

run_action() {
  local action="$1"
  if [[ "$action" == \{* ]]; then
    local name args
    name="$(jq -r '.command' <<<"$action")"
    args="$(jq -c '.args // {}' <<<"$action")"
    app do "$name" "$args" >/dev/null
  elif [[ "$action" == *" "* ]]; then
    # "<command> <json args>"
    app do "${action%% *}" "${action#* }" >/dev/null
  else
    app do "$action" >/dev/null
  fi
}

if [[ "$live" == true ]]; then
  home="$LIVE_HOME"
  before="$(app status | jq -r '.layout')"
  # Only new names are linked into the live home; never replace another path.
  for m in ${mods[@]+"${mods[@]}"}; do
    target="$home/mods/$(basename "$m")"
    src="$(cd "$m" && pwd)"
    if [[ -e "$target" && "$(readlink "$target")" != "$src" ]]; then die "$target exists and is not this worktree's"; fi
    ln -sfn "$src" "$target"
  done
  trap 'app do layout.switch "{\"name\":\"${before:-$RESTORE_LAYOUT}\"}" >/dev/null || true' EXIT
else
  home="$SHOT_HOME"
  seed_home
  for m in ${mods[@]+"${mods[@]}"}; do rsync -a --delete "$m/" "$home/mods/$(basename "$m")/"; done
  start_scratch
fi

shown=""
for l in ${layouts[@]+"${layouts[@]}"}; do
  name="$(basename "$l" .json)"
  cp "$l" "$home/layouts/$name.json"
  shown="$name"
done
if [[ -n "$shown" ]]; then
  app do layout.switch "{\"name\":\"$shown\"}" >/dev/null
  sleep 1
fi

for a in ${actions[@]+"${actions[@]}"}; do run_action "$a"; sleep 0.3; done
sleep "$wait_s"

errors="$(app status | jq -c '.errors')"
[[ "$errors" == "[]" ]] || echo "desk-shot: window errors: $errors" >&2

mkdir -p "$ROOT/.shots"
app shot "$ROOT/.shots/$scene.png"
