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
# Desk scenes (slice 1.1 on): with no --mod and no --layout, the scene is an
# Omnia Desk scene. The gh44-desk mod and layout from this checkout are copied
# in, the demo world is turned on and `gh44-desk.scene:<scene>` sets it up
# (parts/scenes.js lists the scenes). A scene name ending in -light shows the
# light appearance (or pass --appearance).
#
#   --layout <file>     layout JSON to copy in and show (repeatable; the last one is shown)
#   --mod <dir>         mod folder to copy in (repeatable)
#   --do '<json>'       run an app command first, e.g. '{"command":"layout.select","args":{...}}'
#                       or 'layout.toggle {"id":"right"}' (repeatable, in order)
#   --wait <seconds>    settle time before the shot (default 1.5)
#   --appearance <a>    dark or light for the scratch window (default dark;
#                       a scene ending in -light means light)
#   --live              fallback (C8 b): use the person's window, switch to the
#                       layout, shoot and switch back on exit (trap)
#   --kids <n>          Desk scenes, round 6: start n probe children under the probe
#                       lead (<probe space>-kid-1..n, hc parent the probe) in its tab and
#                       lay the tab out with omnia-row (the lead on top, the children
#                       in a row); the scene's team shows them as its children
#   --split             also start a probe with no parent in that tab (desk-shot-split):
#                       a split the person made
#   --paneless-kid <i>  kid i starts with no pane (a sub-agent): omnia-row --slots gives it
#                       a slot in the row (repeatable, as the three below)
#   --away-kid <i>      kid i lives in a second tab of the probe space: it gets a slot too
#   --clean-kid <i>     kid i's pane shows its clean view: a clean pane split beside it, as the
#                       head's Clean does (io/cleanPane.js); the clean copy claims and zooms itself
#   --outline-kid <i>   kid i's pane gets the needs outline (omnia-pane outline)
#   --toggle-kid <i>    after the shot, focus kid i's pane and switch it to Clean and back to
#                       Terminal with Desk's own ⌘\ (gh44-desk.toggleMode), taking --frames shots
#                       after each: .shots/<scene>-clean-<k>.png and <scene>-term-<k>.png. The
#                       window draws one frame per shot, so they are the frames the switch draws.
#   --frames <n>        frames per switch for --toggle-kid (default 12)
#   --hold <s>          keep the probe team s seconds after the shots (drive it with herdr-app do
#                       and HERDR_APP_HOME=~/.config/herdr-app-desk-shot), then clean up
#   --stop              close the probe space and the scratch window, and exit
#
# Every run ends by closing its probe space (it shows in every Herdr window's
# space list while it lives), and every capture first passes
# tools/desk-shot-guard.sh: each terminal the shown layout can draw must be a
# probe, and gh44-desk must run its demo world, or no shot is taken.
#
# Examples:
#   tools/desk-shot.sh frame                 Desk frame, dark
#   tools/desk-shot.sh frame-light           the same, light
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
BLANK_LAYOUT="desk-shot-blank"

layouts=()
mods=()
actions=()
wait_s=1.5
live=false
scene=""
appearance=""
pre_actions=()
kids=0
split=false
paneless_kids=()
away_kids=()
clean_kids=()
clean_addrs=()
outline_kids=()
toggle_kid=""
toggle_addr=""
frames=12
hold=0
DESK_MOD="$ROOT/gh44-omnia/mods/gh44-desk"
# The name of the hc run probe earlier rounds started; --stop and the end of a run still end one.
PROBE_NAME="desk-shot-probe"
# Round 4: the stage is Herdr's tab block, which draws the window's selected tab. Desk scenes select
# the probe space's tab (a space named desk-shot whose only pane runs the probe agent) before the
# layout shows, and shoot only while the scratch window still shows that tab.
# One probe space per scratch home (desk-shot, desk-shot-r4side, ...), so parallel runs in other
# homes never close each other's.
PROBE_SPACE="desk-shot$(basename "$SHOT_HOME" | sed -n 's/^herdr-app-desk-shot//p')"
# Kid probes are named after the run's own probe space, so a run in another home never ends them.
KID_PREFIX="$PROBE_SPACE-kid-"
GUARD="$ROOT/tools/desk-shot-guard.sh"
PROBE_AGENT="$ROOT/docs/redesign/spikes/c4/probe-agent.sh"
DESK_LAYOUT="$ROOT/gh44-omnia/layouts/gh44-desk.json"

die() { echo "desk-shot: $*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --layout) layouts+=("$2"); shift 2 ;;
    --mod) mods+=("$2"); shift 2 ;;
    --do) actions+=("$2"); shift 2 ;;
    --wait) wait_s="$2"; shift 2 ;;
    --appearance) appearance="$2"; shift 2 ;;
    --live) live=true; shift ;;
    --kids) kids="$2"; shift 2 ;;
    --split) split=true; shift ;;
    --paneless-kid) paneless_kids+=("$2"); shift 2 ;;
    --away-kid) away_kids+=("$2"); shift 2 ;;
    --clean-kid) clean_kids+=("$2"); shift 2 ;;
    --toggle-kid) toggle_kid="$2"; shift 2 ;;
    --frames) frames="$2"; shift 2 ;;
    --hold) hold="$2"; shift 2 ;;
    --outline-kid) outline_kids+=("$2"); shift 2 ;;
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

# The live probe agent's address, if one runs.
probe_address() {
  hc ls --json 2>/dev/null | jq -r --arg n "$PROBE_NAME" '[.terminals[] | select(.name == $n and .state == "live")][0].address // empty'
}

# Close this home's probe spaces (their probe terminals end with them) and end a leftover hc run
# probe. Spaces live in herdr-core, so any window's home can close them.
cleanup_probe() {
  local h="$1" space probe
  for space in $(HERDR_APP_HOME="$h" herdr-app ls 2>/dev/null | jq -r --arg n "$PROBE_SPACE" '.spaces[] | select(.name == $n) | .id'); do
    HERDR_APP_HOME="$h" herdr-app do space.close "{\"id\":\"$space\",\"confirmed\":true}" >/dev/null && echo "desk-shot: closed probe space $space" >&2
  done
  # Without that window (--stop after it closed) the space's probes end through hc, which takes
  # the emptied space with them; only terminals that report agent "probe" are ever ended.
  for probe in $(hc ls --json 2>/dev/null | jq -r --arg n "$PROBE_NAME" --arg s "$PROBE_SPACE / " --arg k "$KID_PREFIX" \
    '.terminals[] | select(.state == "live" and .agent == "probe" and (.name == $n or ((.name // "") | startswith($k)) or ((.where // "") | startswith($s)))) | .address'); do
    hc kill "$probe" >/dev/null && echo "desk-shot: ended probe agent $probe" >&2
  done
  return 0
}

if [[ "${stop:-false}" == true ]]; then
  cleanup_probe "$SHOT_HOME"
  if pid="$(scratch_pid)"; then kill "$pid" && echo "desk-shot: closed scratch window $pid"; else echo "desk-shot: no scratch window"; fi
  exit 0
fi

[[ -n "$scene" ]] || die "give a scene name (see --help)"

# A Desk scene: this checkout's mod and layout, the demo world, then the scene.
desk_scene=false
if [[ ${#mods[@]} -eq 0 && ${#layouts[@]} -eq 0 ]]; then
  desk_scene=true
  mods=("$DESK_MOD")
  layouts=("$DESK_LAYOUT")
  actions=("gh44-desk.demo:on" "gh44-desk.scene:$scene" ${actions[@]+"${actions[@]}"})
fi
if [[ -z "$appearance" ]]; then
  if [[ "$scene" == *-light ]]; then appearance=light; else appearance=dark; fi
fi
[[ "$appearance" == dark || "$appearance" == light ]] || die "--appearance is dark or light"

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
  # A layout with no blocks: the window parks on it between shots, so no agent block ever falls
  # back to a real agent (the first in navigation order) when the probe is gone.
  echo "{\"id\":\"root\",\"type\":\"row\",\"background\":\"chrome\",\"children\":[]}" >"$SHOT_HOME/layouts/$BLANK_LAYOUT.json"
  if ! scratch_pid >/dev/null; then
    jq --arg l "$BLANK_LAYOUT" '.layout = $l' "$SHOT_HOME/shared.json" >"$SHOT_HOME/shared.json.tmp" && mv "$SHOT_HOME/shared.json.tmp" "$SHOT_HOME/shared.json"
  fi
}

app() { HERDR_APP_HOME="$home" herdr-app "$@"; }

# The probe space's first terminal and its tab, as "<terminal> <tab>", if the space exists.
probe_pane() {
  app ls 2>/dev/null | jq -r --arg n "$PROBE_SPACE" \
    'first(.spaces[] | select(.name == $n) | .tabs[0] | select(.terminals | length > 0) | "\(.terminals[0].terminal) \(.id)") // empty'
}

# The probe space for the stage's tab block: made once (it shows in every Herdr window's space
# list as desk-shot; --stop closes it), its only pane the probe agent.
ensure_probe_pane() {
  local found
  found="$(probe_pane)"
  if [[ -z "$found" ]]; then
    app do space.new "$(jq -cn --arg n "$PROBE_SPACE" --arg f "$ROOT" --arg a "$PROBE_AGENT" '{name: $n, folder: $f, argv: [$a, "desk-shot-pane"], focus: false}')" >/dev/null
    sleep 1
    found="$(probe_pane)"
  fi
  [[ -n "$found" ]] || die "could not start the probe space $PROBE_SPACE"
  echo "$found"
}

# Round 6: the probe lead's team as real panes in its tab. Each probe is a core terminal with the
# probe space's labels (Herdr gives it a pane there) and reports agent probe, so the guard passes;
# the space's close at the end ends them all, and cleanup_probe ends a paneless kid by its name.
# omnia-row lays the tab out as Desk does live (its gaps, links band and --slots), then omnia-pane sets the
# states asked for. Both are this checkout's.
is_in() { local x="$1" y; shift; for y in "$@"; do [[ "$y" == "$x" ]] && return 0; done; return 1; }
# Is this block id in hc core's layout document?
has_block() {
  [[ -n "$1" ]] && jq -nc '{jsonrpc: "2.0", id: 1, method: "doc.get", params: {name: "herdr-app"}}' | hc connect | head -1 \
    | jq -e --arg id "$1" '[.result.value | .. | objects | select(.id? == $id)] | length > 0' > /dev/null
}
start_team() {
  local lead="$1" tab="$2" space i address="" away_tab="" labels addr
  local -a addresses=()
  space="$(app ls | jq -r --arg n "$PROBE_SPACE" 'first(.spaces[] | select(.name == $n) | .id) // empty')"
  [[ -n "$space" ]] || die "no probe space $PROBE_SPACE"
  if [[ ${#away_kids[@]} -gt 0 ]]; then
    away_tab="$(app do tab.new "$(jq -cn --arg s "$space" --arg f "$ROOT" --arg a "$PROBE_AGENT" '{space: $s, folder: $f, argv: [$a, "desk-shot-away"], focus: false}')" | jq -r .tab)"
  fi
  for ((i = 1; i <= kids; i++)); do
    labels=(--label "herdr.space=$space" --label "herdr.tab=$tab")
    if is_in "$i" ${paneless_kids[@]+"${paneless_kids[@]}"}; then labels=()
    elif is_in "$i" ${away_kids[@]+"${away_kids[@]}"}; then labels=(--label "herdr.space=$space" --label "herdr.tab=$away_tab")
    fi
    addr="$(hc run --json --bg --no-notify --parent "$lead" --cwd "$ROOT" --name "$KID_PREFIX$i" \
      ${labels[@]+"${labels[@]}"} $([[ ${#labels[@]} -gt 0 ]] && echo --keep) -- "$PROBE_AGENT" "$KID_PREFIX$i" | jq -r .address)"
    addresses+=("$addr")
    [[ ${#labels[@]} -gt 0 && "${labels[3]}" == "herdr.tab=$tab" ]] && address="$addr"
  done
  # Wait for the last child's pane here, then the lead on top and the children in one row.
  local -a row_flags=()
  # Desk's own flags (model/arrange.js getArrangeFlags): the gaps and the links band, round 8.
  read -r -a row_flags <<< "$(node -e 'import(process.argv[1]).then((m) => console.log(m.getArrangeFlags(null).join(" ")))' "$DESK_MOD/model/arrange.js")"
  "$ROOT/gh44-omnia/bin/omnia-row" "${row_flags[@]}" --slots "$lead" ${address:+"$address"} || die "omnia-row could not lay out the probe tab"
  for i in ${clean_kids[@]+"${clean_kids[@]}"}; do clean_addrs+=("${addresses[$((i - 1))]}"); done
  [[ -n "$toggle_kid" ]] && toggle_addr="${addresses[$((toggle_kid - 1))]}"
  if [[ ${#outline_kids[@]} -gt 0 ]]; then
    local color outlined=()
    color="$(node -e 'import(process.argv[1]).then((m) => console.log(m.getOutlineColor(process.argv[2])))' "$DESK_MOD/model/outline.js" "${appearance:-dark}")"
    for i in "${outline_kids[@]}"; do outlined+=("${addresses[$((i - 1))]}"); done
    "$ROOT/gh44-omnia/bin/omnia-pane" outline "$color" "${outlined[@]}" || die "omnia-pane outline failed"
  fi
  if [[ "$split" == true ]]; then
    hc run --json --bg --keep --no-parent --cwd "$ROOT" --name desk-shot-split \
      --label "herdr.space=$space" --label "herdr.tab=$tab" -- "$PROBE_AGENT" desk-shot-split > /dev/null
    sleep 1
  fi
}

# --clean-kid: each kid's clean pane splits beside its pane, after the scene: the scene puts the lead
# on the stage (pane.focus), and focus takes a tab's zoom along (spiked), so a clean pane claimed
# before it would lose its zoom to the lead.
split_clean_kids() {
  local addr kid_pane clean_pane try
  for addr in ${clean_addrs[@]+"${clean_addrs[@]}"}; do
    # Herdr lists a kid's pane a moment after it starts (omnia-row waits only for the last one), and
    # a document write landing right after the split can drop it (the newest document wins): split
    # again until the clean pane is in the document.
    for try in $(seq 1 25); do
      kid_pane="$(app ls | jq -r --arg t "$addr" 'first(.spaces[].tabs[].terminals[] | select(.terminal == $t) | .pane) // empty')"
      if [[ -n "$kid_pane" ]]; then
        clean_pane="$(app do pane.split "$(jq -cn --arg p "$kid_pane" --arg m "$addr" \
          '{direction: "right", pane: $p, mod: "gh44-desk", props: {part: "clean", member: $m, slot: true, from: $p}}')" | jq -r '.pane // empty')"
        sleep 0.5
        has_block "$clean_pane" && break
      fi
      sleep 0.2
    done
    has_block "${clean_pane:-}" || die "the clean pane of $addr did not split"
  done
}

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
  trap 'app do layout.switch "{\"name\":\"${before:-$RESTORE_LAYOUT}\"}" >/dev/null || true; cleanup_probe "$home"' EXIT
else
  home="$SHOT_HOME"
  seed_home
  # The scratch window follows its own settings.json live.
  jq --arg a "$appearance" '.appearance = $a' "$home/settings.json" >"$home/settings.json.tmp" && mv "$home/settings.json.tmp" "$home/settings.json"
  for m in ${mods[@]+"${mods[@]}"}; do rsync -a --delete "$m/" "$home/mods/$(basename "$m")/"; done
  # A copied mod runs gh44-omnia's tools from <mod>/../../bin (io/omnia.js): this worktree's.
  rsync -a --delete "$ROOT/gh44-omnia/bin/" "$home/bin/"
  start_scratch
  trap 'app do layout.switch "{\"name\":\"$BLANK_LAYOUT\"}" >/dev/null 2>&1 || true; cleanup_probe "$home"' EXIT
fi

if [[ "$desk_scene" == true ]]; then
  read -r probe probe_tab <<<"$(ensure_probe_pane)"
  pre_actions=("agent.focus {\"terminal\":\"$probe\"}")
  if [[ "$kids" -gt 0 || "$split" == true ]]; then start_team "$probe" "$probe_tab"; fi
fi

# Before the layout shows, so neither its agent block nor its tab block draws a real agent.
for a in ${pre_actions[@]+"${pre_actions[@]}"}; do run_action "$a"; done
if [[ "$desk_scene" == true && "$(app status | jq -r '.tab // empty')" != "$probe_tab" ]]; then
  die "the scratch window did not select the probe's tab $probe_tab: Desk not shown"
fi

shown=""
for l in ${layouts[@]+"${layouts[@]}"}; do
  name="$(basename "$l" .json)"
  cp "$l" "$home/layouts/$name.json"
  shown="$name"
done
if [[ -n "$shown" ]]; then
  app do layout.switch "{\"name\":\"$shown\"}" >/dev/null
  # A switch puts the agent block back on the focused pane's agent: focus the probe again at once.
  for a in ${pre_actions[@]+"${pre_actions[@]}"}; do run_action "$a"; done
  sleep 1
fi

for a in ${actions[@]+"${actions[@]}"}; do run_action "$a"; sleep 0.3; done
split_clean_kids
# A window in the background draws, and runs its timers, only when a shot asks for a frame. Warm-up
# shots make a scene's render-time requests run on time: the sidebar reads a scene's treeAsk while
# it is fresh (3 s), and ⇧F10's menu opens 300 ms after the focus, before the real shot. Each is
# thrown away, and taken only while the guard passes.
warm_shot() {
  HERDR_APP_HOME="$home" "$GUARD" >/dev/null 2>&1 || return 0
  mkdir -p "$ROOT/.shots"
  app shot "$ROOT/.shots/.warm-$scene.png" >/dev/null 2>&1 || true
  rm -f "$ROOT/.shots/.warm-$scene.png"
}
warm_shot
sleep "$wait_s"

# Never shoot a real agent: the window's agent must be the probe. The one exception is a Desk
# scene whose stage island is hidden (the empty desk, slice 1.3): no agent block is drawn then, and
# the window reports a fallback agent that agent.focus cannot change while the block is hidden.
if [[ -n "${probe:-}" ]]; then
  # Focus the probe again only when the window lost it: agent.focus also takes the keyboard back
  # from the sidebar tree, and the tree scenes' ring (and ⇧F10's menu) then never drew.
  # Not with a clean kid: its clean pane has the keyboard and the tab's zoom, and agent.focus would
  # move the zoom to the lead's pane (focus takes a zoom along, spiked).
  shown_agent="$(app status | jq -r '.agent // empty')"
  if [[ "$shown_agent" != "$probe" && ${#clean_kids[@]} -eq 0 ]]; then
    for a in ${pre_actions[@]+"${pre_actions[@]}"}; do run_action "$a"; done
    shown_agent="$(app status | jq -r '.agent // empty')"
  fi
  # Round 6: on Stage the stage body sits in the canvas itself.
  stage_hidden="$(jq -r '[.nodes["stage-body"].hidden] | any' "$home/layouts/.state/gh44-desk.json" 2>/dev/null || echo false)"
  # From slice 3.1 the conductor writes hidden into the layout itself (layout.set).
  if [[ "$stage_hidden" != true ]]; then
    stage_hidden="$(jq -r '[.. | objects | select(.id? == "stage-body") | .hidden == true] | any' "$home/layouts/gh44-desk.json" 2>/dev/null || echo false)"
  fi
  # The same holds when the stage body shows its diff or clean view (slice 5.4): the agent block
  # is an inactive stack child, not drawn, and the window reports a fallback agent.
  stage_body="$(jq -r '.nodes["stage-body"].active // empty' "$home/layouts/.state/gh44-desk.json" 2>/dev/null || true)"
  if [[ -z "$stage_body" ]]; then
    stage_body="$(jq -r '[.. | objects | select(.id? == "stage-body") | .active][0] // empty' "$home/layouts/gh44-desk.json" 2>/dev/null || true)"
  fi
  if [[ -n "$stage_body" && "$stage_body" != term ]]; then stage_hidden=true; fi
  # And on a shell tab (slice 3.6): the term block shows a terminal or, in demo mode, a part, not
  # {agent:"focused"}, so no agent block is drawn.
  term_kind="$(jq -r '[.. | objects | select(.id? == "term") | (if .content.tab then "tab" elif .content.agent then "agent" else "other" end)][0] // empty' "$home/layouts/gh44-desk.json" 2>/dev/null || true)"
  if [[ -n "$term_kind" && "$term_kind" == other ]]; then stage_hidden=true; fi
  # Round 4: a tab block draws the window's selected tab, which must be the probe space's.
  shown_tab="$(app status | jq -r '.tab // empty')"
  if [[ "$stage_hidden" != true && "$term_kind" == tab && "$shown_tab" != "$probe_tab" ]]; then
    app do layout.switch "{\"name\":\"$BLANK_LAYOUT\"}" >/dev/null 2>&1 || true
    die "the stage's tab block shows tab $shown_tab, not the probe's $probe_tab: no shot taken"
  fi
  if [[ "$stage_hidden" != true && "$term_kind" == agent && "$shown_agent" != "$probe" ]]; then
    die "the stage shows $shown_agent, not the probe $probe: no shot taken"
  fi
fi

errors="$(app status | jq -c '.errors')"
[[ "$errors" == "[]" ]] || echo "desk-shot: window errors: $errors" >&2

# The last word: nothing but probes and the demo world on screen, or no shot.
if ! HERDR_APP_HOME="$home" "$GUARD"; then
  [[ "$live" == true ]] || app do layout.switch "{\"name\":\"$BLANK_LAYOUT\"}" >/dev/null 2>&1 || true
  die "the window shows more than probes and the demo world: no shot taken"
fi

for _ in 1 2; do warm_shot; sleep 0.5; done
mkdir -p "$ROOT/.shots"
app shot "$ROOT/.shots/$scene.png"

# --toggle-kid: the switch's frames, one shot each, with no settle time between them.
if [[ -n "$toggle_addr" ]]; then
  HERDR_APP_HOME="$home" "$GUARD" >/dev/null 2>&1 || die "the window shows more than probes and the demo world: no frames taken"
  rm -f "$ROOT/.shots/$scene"-clean-*.png "$ROOT/.shots/$scene"-term-*.png
  for _ in $(seq 1 25); do
    toggle_pane="$(app ls | jq -r --arg t "$toggle_addr" 'first(.spaces[].tabs[].terminals[] | select(.terminal == $t) | .pane) // empty')"
    [[ -n "$toggle_pane" ]] && break
    sleep 0.2
  done
  [[ -n "$toggle_pane" ]] || { app ls | jq -c '.spaces[] | select(.name | startswith("desk-shot"))' >&2; app do panes 2>&1 | head -c 1500 >&2; }
  [[ -n "$toggle_pane" ]] || die "kid $toggle_kid ($toggle_addr) has no pane to switch"
  app do pane.focus "{\"pane\":\"$toggle_pane\"}" >/dev/null
  for _ in 1 2 3; do app shot "$ROOT/.shots/.warm-$scene.png" >/dev/null 2>&1; done
  rm -f "$ROOT/.shots/.warm-$scene.png"
  # Each way: its frames, then wait until Herdr lists the switched pane (the slot for Clean, a
  # terminal pane for Terminal) so the next way starts from a landed switch. The times (ms after the
  # switch) go to <scene>-times.txt: when each frame was taken and when the switch landed.
  times="$ROOT/.shots/$scene-times.txt"
  : > "$times"
  now_ms() { python3 -c 'import time; print(int(time.time() * 1000))'; }
  for way in clean term; do
    start=$(now_ms)
    app do gh44-desk.toggleMode >/dev/null
    for k in $(seq -w 1 "$frames"); do
      app shot "$ROOT/.shots/$scene-$way-$k.png" >/dev/null
      echo "$way frame $k $(($(now_ms) - start))" >> "$times"
    done
    # In Clean the kid's terminal has no pane of its own.
    [[ "$way" == clean ]] && want='== 0' || want='> 0'
    for _ in $(seq 1 50); do
      app ls | jq -e --arg t "$toggle_addr" "[.spaces[].tabs[].terminals[] | select(.terminal == \$t and .pane != null)] | length $want" >/dev/null && break
      sleep 0.1
    done
    echo "$way landed by $(($(now_ms) - start))" >> "$times"
  done
  echo "$ROOT/.shots/$scene-{clean,term}-*.png"
fi
if [[ "$hold" != 0 ]]; then
  echo "desk-shot: holding ${hold}s; kids: ${addresses_all:-see hc ls}" >&2
  sleep "$hold"
fi
