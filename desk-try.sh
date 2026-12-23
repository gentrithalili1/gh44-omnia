#!/usr/bin/env bash
# Try Omnia Desk from this checkout without touching the rest of the install
# (docs/redesign/05-implementation-plan.md §5). It adds only what is new:
#
#   ~/.config/herdr-app/mods/gh44-desk     a link to this checkout's mod (refuses one that points elsewhere)
#   ~/.config/herdr-app/layouts/gh44-desk.json   a copy, $HOME filled in
#   ~/.config/herdr-app/keys.json          the layout:gh44-desk and mod:gh44-desk sections, after a backup
#   ~/.local/bin/omnia-task                a link, once bin/omnia-task exists and only if the name is free
#
# It never touches the gh44-* mod links, the other omnia-* commands, settings.json, themes, the
# rules hook or the Claude plugin. Never run install.sh or setup.sh from a worktree.
#
#   ./desk-try.sh             link and check; the window stays on its layout
#   ./desk-try.sh --switch    also switch the window to Desk
#   ./desk-try.sh --demo      Desk on the synthetic world from the prototype (switches too)
#   ./desk-try.sh --reload    after an edit: relink and reload (hot reload does not follow links)
#   ./desk-try.sh --remove    undo all of it and switch back to the layout from before
#
# HERDR_APP_HOME picks another app home (a scratch window), as it does for herdr-app.
# If anything looks wrong: ctrl-alt-shift-escape resets the window to Herdr's main layout, or
#   herdr-app do layout.switch '{"name":"gh44-omnia"}'
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ENTRY="$HERE/gh44-omnia"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
BIN_DIR="${DESK_TRY_BIN:-$HOME/.local/bin}"
MOD_SRC="$ENTRY/mods/gh44-desk"
MOD_LINK="$APP_HOME/mods/gh44-desk"
LAYOUT_SRC="$ENTRY/layouts/gh44-desk.json"
LAYOUT_DST="$APP_HOME/layouts/gh44-desk.json"
KEYS_SRC="$ENTRY/layouts/gh44-desk.keys.json"
KEYS_DST="$APP_HOME/keys.json"
TASK_SRC="$ENTRY/bin/omnia-task"
TASK_LINK="$BIN_DIR/omnia-task"
# The layout shown before --switch, so --remove goes back to it.
PREVIOUS_FILE="$APP_HOME/.desk-try-previous"
DESK_LAYOUT="gh44-desk"
FALLBACK_LAYOUT="gh44-omnia"
KEY_SECTIONS='["layout:gh44-desk","mod:gh44-desk"]'
# herdr-app check stops a render that runs past about 50 ms ("interrupted"), and Desk's check
# render, every part at once, is close to that (docs/redesign/06-spike-results.md changes 198, 206):
# only that failure is tried again, any other one counts at once.
CHECK_TRIES=20

action="install"
do_switch=false
do_demo=false

usage() { sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; }
say() { echo "desk-try: $*"; }
die() { echo "desk-try: $*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --switch) do_switch=true ;;
    --demo) do_switch=true; do_demo=true ;;
    --reload) action="reload" ;;
    --remove) action="remove" ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown option $1" ;;
  esac
  shift
done

command -v jq >/dev/null || die "needs jq"
command -v herdr-app >/dev/null || die "needs herdr-app on PATH"
[[ -d "$APP_HOME" ]] || die "no Herdr app home at $APP_HOME"

app() { HERDR_APP_HOME="$APP_HOME" herdr-app "$@"; }
is_running() { app status >/dev/null 2>&1; }
shown_layout() { app status 2>/dev/null | jq -r '.layout // empty'; }
stamp() { date +%Y%m%d-%H%M%S; }

# Writes stdin to a file through a temp file beside it, so a reader never sees half of it.
write_file() {
  local target="$1" tmp
  tmp="$(mktemp "$target.XXXXXX")"
  cat >"$tmp"
  mv "$tmp" "$target"
}

check_mod() {
  local try out
  for ((try = 1; try <= CHECK_TRIES; try++)); do
    out="$(app check "$MOD_LINK" 2>&1)" && return 0
    grep -q '^interrupted' <<<"$out" || break
  done
  echo "$out" >&2
  return 1
}

link_mod() {
  mkdir -p "$APP_HOME/mods"
  if [[ -L "$MOD_LINK" ]]; then
    local current
    current="$(readlink "$MOD_LINK")"
    [[ "$current" == "$MOD_SRC" ]] || die "$MOD_LINK points to $current, not this checkout; remove it first"
  elif [[ -e "$MOD_LINK" ]]; then
    die "$MOD_LINK exists and is not a link; move it away first"
  else
    ln -s "$MOD_SRC" "$MOD_LINK"
  fi
  check_mod || die "herdr-app check failed: run herdr-app check $MOD_LINK"
  say "mod linked and checked: $MOD_LINK"
}

copy_layout() {
  mkdir -p "$APP_HOME/layouts"
  sed "s|\$HOME|$HOME|g" "$LAYOUT_SRC" | write_file "$LAYOUT_DST"
  say "layout copied: $LAYOUT_DST"
}

backup_keys() {
  local backup
  backup="$KEYS_DST.bak-$(stamp)"
  cp "$KEYS_DST" "$backup"
  say "keys backed up: $backup"
}

merge_keys() {
  [[ -f "$KEYS_DST" ]] || echo '{}' >"$KEYS_DST"
  jq -e 'type == "object"' "$KEYS_DST" >/dev/null || die "$KEYS_DST is not a JSON object"
  local merged
  merged="$(jq --slurpfile ours "$KEYS_SRC" --argjson sections "$KEY_SECTIONS" \
    'reduce $sections[] as $s (.; .[$s] = $ours[0][$s])' "$KEYS_DST")"
  if [[ "$merged" == "$(jq . "$KEYS_DST")" ]]; then
    say "keys already merged"
    return
  fi
  backup_keys
  printf '%s\n' "$merged" | write_file "$KEYS_DST"
  say "keys merged: layout:gh44-desk, mod:gh44-desk"
}

link_task() {
  [[ -e "$TASK_SRC" ]] || return 0
  mkdir -p "$BIN_DIR"
  if [[ -L "$TASK_LINK" && "$(readlink "$TASK_LINK")" == "$TASK_SRC" ]]; then return 0; fi
  if [[ -e "$TASK_LINK" || -L "$TASK_LINK" ]]; then
    say "kept $TASK_LINK: the name is taken"
    return 0
  fi
  ln -s "$TASK_SRC" "$TASK_LINK"
  say "command linked: $TASK_LINK"
}

switch_to() {
  local name="$1"
  app do layout.switch "{\"name\":\"$name\"}" >/dev/null
  say "window on $name"
}

switch_to_desk() {
  is_running || die "the Herdr window is not running"
  local before
  before="$(shown_layout)"
  if [[ -n "$before" && "$before" != "$DESK_LAYOUT" ]]; then echo "$before" >"$PREVIOUS_FILE"; fi
  switch_to "$DESK_LAYOUT"
}

# Another layout starts its mods fresh: away and back loads the relinked mod's new code.
reload_desk() {
  is_running || return 0
  [[ "$(shown_layout)" == "$DESK_LAYOUT" ]] || return 0
  local away
  away="$(cat "$PREVIOUS_FILE" 2>/dev/null || echo "$FALLBACK_LAYOUT")"
  app do layout.switch "{\"name\":\"$away\"}" >/dev/null || app do layout.switch '{"name":"main"}' >/dev/null
  sleep 0.5
  switch_to "$DESK_LAYOUT"
}

remove_all() {
  if is_running && [[ "$(shown_layout)" == "$DESK_LAYOUT" ]]; then
    local back
    back="$(cat "$PREVIOUS_FILE" 2>/dev/null || echo "$FALLBACK_LAYOUT")"
    switch_to "$back" || switch_to main
  fi
  rm -f "$PREVIOUS_FILE"
  if [[ -L "$MOD_LINK" && "$(readlink "$MOD_LINK")" == "$MOD_SRC" ]]; then
    rm "$MOD_LINK"
    say "mod link removed"
  elif [[ -e "$MOD_LINK" || -L "$MOD_LINK" ]]; then
    say "kept $MOD_LINK: not this checkout's link"
  fi
  if [[ -f "$LAYOUT_DST" ]]; then
    rm "$LAYOUT_DST"
    say "layout removed"
  fi
  if [[ -f "$KEYS_DST" ]] && jq -e --argjson sections "$KEY_SECTIONS" 'any(keys[]; IN($sections[]))' "$KEYS_DST" >/dev/null; then
    backup_keys
    jq --argjson sections "$KEY_SECTIONS" 'reduce $sections[] as $s (.; del(.[$s]))' "$KEYS_DST" | write_file "$KEYS_DST"
    say "keys sections removed"
  fi
  if [[ -L "$TASK_LINK" && "$(readlink "$TASK_LINK")" == "$TASK_SRC" ]]; then
    rm "$TASK_LINK"
    say "command link removed"
  fi
  say "hc docs omnia.views and omnia.task.* stay: harmless, and gh44-omnia does not read them"
}

case "$action" in
  remove)
    remove_all
    ;;
  reload)
    if [[ -L "$MOD_LINK" && "$(readlink "$MOD_LINK")" == "$MOD_SRC" ]]; then rm "$MOD_LINK"; fi
    link_mod
    copy_layout
    merge_keys
    reload_desk
    ;;
  install)
    link_mod
    copy_layout
    merge_keys
    link_task
    if [[ "$do_switch" == true ]]; then switch_to_desk; fi
    if [[ "$do_demo" == true ]]; then
      sleep 1
      app do gh44-desk.demo:on >/dev/null
      say "demo world on (./desk-try.sh --switch keeps it; gh44-desk.demo:off turns it off)"
    fi
    ;;
esac
