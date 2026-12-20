#!/usr/bin/env bash
# The last check before tools/desk-shot.sh captures a window (round 4): a shot window may only
# ever show probe terminals or Desk's demo world. Every terminal the shown layout can draw must
# report agent "probe" to hc (docs/redesign/spikes/c4/probe-agent.sh):
#   - a tab block ({"tab": ...}) draws the window's selected tab: each of its panes,
#   - an agent block ({"agent": ...}) draws the window's agent (herdr-app status .agent),
#   - a terminal block ({"terminal": "<address>"}) draws that terminal.
# A layout with gh44-desk blocks must have Desk's demo world on (omnia.desk.demo in the home's
# shared.json), or its sidebar and tiles would list the real agents.
#
#   HERDR_APP_HOME=<home> tools/desk-shot-guard.sh
#
# Exits 0 when the window is safe to shoot; else 1, one reason a line on stderr. Reads only.
set -euo pipefail

home="${HERDR_APP_HOME:?set HERDR_APP_HOME to the window to check}"
fail=0
refuse() {
  echo "desk-shot-guard: $*" >&2
  fail=1
}

status="$(herdr-app status)" || { echo "desk-shot-guard: the window did not answer status" >&2; exit 1; }
layout="$(jq -r '.layout // empty' <<<"$status")"
layout_file="$home/layouts/$layout.json"
[[ -n "$layout" && -f "$layout_file" ]] || { echo "desk-shot-guard: the shown layout '$layout' has no file in $home/layouts" >&2; exit 1; }

# What the layout holds: "tab", "agent", "terminal <address>" and "mod <name>", one a line.
blocks="$(jq -r '.. | objects | .content? | objects
  | (if has("tab") then "tab" else empty end),
    (if has("agent") then "agent" else empty end),
    (if (.terminal? | type) == "string" then "terminal \(.terminal)" else empty end),
    (if (.mod? | type) == "string" then "mod \(.mod)" else empty end)' "$layout_file")"

shown=()
if grep -qx tab <<<"$blocks"; then
  tab="$(jq -r '.tab // empty' <<<"$status")"
  if [[ -n "$tab" ]]; then
    while IFS= read -r t; do [[ -n "$t" ]] && shown+=("$t"); done \
      < <(herdr-app ls | jq -r --arg t "$tab" '.spaces[].tabs[] | select(.id == $t) | .terminals[].terminal')
  fi
fi
if grep -qx agent <<<"$blocks"; then
  agent="$(jq -r '.agent // empty' <<<"$status")"
  [[ -n "$agent" ]] && shown+=("$agent")
fi
while IFS= read -r t; do [[ -n "$t" ]] && shown+=("$t"); done < <(sed -n 's/^terminal //p' <<<"$blocks")

if [[ ${#shown[@]} -gt 0 ]]; then
  listed="$(hc ls --json)"
  for t in "${shown[@]}"; do
    kind="$(jq -r --arg a "$t" 'first(.terminals[] | select(.address == $a) | .agent // "none") // "unknown"' <<<"$listed")"
    [[ "$kind" == probe ]] || refuse "terminal $t is not a probe (agent: $kind)"
  done
fi

if grep -qx "mod gh44-desk" <<<"$blocks"; then
  demo="$(jq -r '."omnia.desk.demo" // false' "$home/shared.json" 2>/dev/null || echo false)"
  [[ "$demo" == true ]] || refuse "gh44-desk is shown without its demo world"
fi

exit "$fail"
