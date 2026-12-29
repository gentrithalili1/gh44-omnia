# Step 2: Omnia's files in the Herdr app's folder. A copy of the mods by default; with --dev,
# links to this checkout plus the full keys, settings and the gh44 themes (what install.sh did).

LAYOUT=gh44-omnia
RELOAD_LAYOUT=main
# The keys section Omnia's keys go in: they work in its layout only.
LAYOUT_KEYS="layout:$LAYOUT"
# Names this setup had before (it was gh44-herdr), and the Omnia panel's former mod: removed.
FORMER_LAYOUTS="gh44-herdr"
FORMER_MODS="hub"
# Layout keys Omnia bound to another command before, as "key=command" lines: a key still on its
# former command takes the new one without asking.
FORMER_LAYOUT_KEYS="cmd-z=gh44-agents.undo-close"
# Other layouts, kept beside the main one; ctrl-shift-l switches to them.
# gh44-desk is Omnia Desk: its mod is linked or copied with the others, and it is never switched to.
DESK_LAYOUT=gh44-desk
EXTRA_LAYOUTS="$DESK_LAYOUT"
# Desk's key sections (layout:gh44-desk, mod:gh44-desk): set to Desk's on every run, since only
# Desk reads them; a key someone added there stays.
DESK_KEYS="$ENTRY/layouts/$DESK_LAYOUT.keys.json"
WITH_DESK_KEYS='reduce ($desk[0] | to_entries[]) as $s (.; .[$s.key] = ((.[$s.key] // {}) + $s.value))'
# Every Omnia mod folder holds this empty file; a folder without it is someone else's.
MOD_MARKER=".gh44-omnia"
STAMP=$(date +%Y%m%d-%H%M%S)

# The file as it was before Omnia, kept once as .bak-pre-omnia: uninstall.sh restores it. Each run
# also keeps a .bak-<stamp>; on a setup from before .bak-pre-omnia, the oldest of those is the original.
keep_original() {
  local target=$1 oldest
  [ -e "$target.bak-pre-omnia" ] && return 0
  oldest=$(ls -d "$target".bak-[0-9]* 2> /dev/null | sort | head -1 || true)
  cp "${oldest:-$target}" "$target.bak-pre-omnia"
}

# A file that differs from ours is kept aside, never lost.
place() {
  local source=$1 target=$2
  if [ -f "$target" ] && ! cmp -s "$source" "$target"; then
    keep_original "$target"
    mv "$target" "$target.bak-$STAMP"
    ui_ok "kept your $(basename "$target") as $(basename "$target").bak-$STAMP"
  fi
  cp "$source" "$target"
}

# Runs jq on a file and writes the result back; the file stays as it was when jq fails.
update_json() {
  local file=$1 tmp
  shift
  tmp=$(mktemp)
  if jq --indent 2 "$@" "$file" > "$tmp"; then
    mv "$tmp" "$file"
  else
    rm -f "$tmp"
    return 1
  fi
}

# Herdr does not expand ~ or $HOME in these files, so the home folder is filled in.
place_with_home() {
  local tmp
  tmp=$(mktemp)
  # Plain text, not sed: a home folder with # & or \ in it stays whole.
  awk '{
    home = ENVIRON["HOME"]; line = $0; out = ""
    while ((i = index(line, "$HOME")) > 0) {
      out = out substr(line, 1, i - 1) home
      line = substr(line, i + length("$HOME"))
    }
    print out line
  }' "$1" > "$tmp"
  place "$tmp" "$2"
  rm -f "$tmp"
}

# ~ for the home folder, as people write it.
short_path() {
  case "$1" in
    "$HOME"*) printf '~%s' "${1#"$HOME"}" ;;
    *) printf '%s' "$1" ;;
  esac
}

list_mods() { (cd "$ENTRY/mods" && ls -d -- */ | tr -d / | paste -sd ' ' -); }

# Mods renamed here, and links left by a mod renamed or removed: gone, but only when ours. A link
# into the old mods/ at this repo's top (before gh44-omnia/, auto-title too) goes even when it resolves.
remove_former_mods() {
  local link former target
  for link in "$APP_HOME"/mods/*; do
    [ -L "$link" ] || continue
    case "$(readlink "$link")" in
      */gh44-herdr/mods/* | "$HERE"/mods/*) rm "$link" ;;
      "$ENTRY"/mods/*) [ -e "$link" ] || rm "$link" ;;
    esac
  done
  for former in $FORMER_MODS; do
    target="$APP_HOME/mods/$former"
    if [ -L "$target" ] || [ -f "$target/gh44-dialog.js" ]; then rm -rf "$target"; fi
  done
  # The files panel clone earlier versions built; the layout uses Herdr's own files panel now.
  rm -rf "$APP_HOME/mods/gh44-files"
}

# herdr-app check stops a render that runs past about 50 ms ("interrupted"), which a big mod
# (gh44-desk) can reach on a busy machine: only that failure is tried again, any other one counts.
CHECK_TRIES=20
check_mod() {
  local try out
  for ((try = 1; try <= CHECK_TRIES; try++)); do
    out=$(herdr-app check "$1" 2>&1) && return 0
    printf '%s\n' "$out" | grep -q '^interrupted' || break
  done
  ui_fail "$(basename "$1")" "herdr-app check failed"
  ui_hint "Run: herdr-app check $1"
  return 1
}

link_mods() {
  local mod target
  for mod in "$ENTRY"/mods/*/; do
    mod=${mod%/} target="$APP_HOME/mods/$(basename "$mod")"
    if [ -L "$target" ]; then
      [ "$(readlink "$target")" = "$mod" ] && continue
      rm "$target"
    elif [ -e "$target" ]; then
      ui_fail "$(basename "$mod")" "$target is a copy, not a link to this checkout"
      ui_hint "Move it away, then run this again"
      return 1
    fi
    ln -s "$mod" "$target"
    check_mod "$target"
  done
  ui_ok mods "linked: $(list_mods)"
}

# A copy replaces an earlier copy of Omnia's (it has the marker) and leaves a dev link alone.
copy_mods() {
  local mod name target is_blocked=0 staging="$APP_HOME/.omnia-copy"
  for mod in "$ENTRY"/mods/*/; do
    target="$APP_HOME/mods/$(basename "$mod")"
    if [ -e "$target" ] && [ ! -L "$target" ] && [ ! -e "$target/$MOD_MARKER" ]; then
      ui_fail "$(basename "$mod")" "$target is not Omnia's"
      is_blocked=1
    fi
  done
  if [ "$is_blocked" = 1 ]; then
    ui_hint "Move those folders away, then run this again"
    return 1
  fi
  mkdir -p "$staging"
  for mod in "$ENTRY"/mods/*/; do
    mod=${mod%/} name=$(basename "$mod") target="$APP_HOME/mods/$(basename "$mod")"
    if [ -L "$target" ]; then
      ui_warn "$name" "links to $(readlink "$target"), kept; ./setup.sh --dev updates it"
      continue
    fi
    # Copied beside, then swapped in, so a failed copy or a hot reload never sees half a mod.
    rm -rf "$staging/$name"
    cp -R "$mod" "$staging/$name"
    rm -rf "$target"
    mv "$staging/$name" "$target"
    check_mod "$target"
  done
  rm -rf "$staging"
  ui_ok mods "copied: $(list_mods)"
}

# The lead skill earlier versions put in ~/.claude/skills (gh44-make-lead, then make-lead): gone,
# but only when ours. A lead gets its brief from Omnia now (mods/gh44-agents/lead-brief.md).
FORMER_SKILLS="gh44-make-lead make-lead"
remove_former_skills() {
  local skills_home="${CLAUDE_SKILLS_HOME:-$HOME/.claude/skills}" former target
  for former in $FORMER_SKILLS; do
    target="$skills_home/$former"
    if [ -L "$target" ]; then case "$(readlink "$target")" in */gh44-omnia/skills/*) rm "$target" ;; esac
    elif [ -e "$target/$MOD_MARKER" ]; then rm -rf "$target"
    fi
  done
}

# Every `omnia-*` command in ~/.local/bin, linked to this checkout with
# --dev, else to a copy in ~/.local/share/gh44-omnia/bin. They find omnia-lib.sh beside them.
install_commands() {
  local bin_home="${OMNIA_BIN_HOME:-$HOME/.local/bin}" from="$ENTRY/bin" command target
  if [ "$IS_DEV" != 1 ]; then
    from="${OMNIA_SHARE_HOME:-$HOME/.local/share/gh44-omnia}/bin"
    rm -rf "$from"
    mkdir -p "$(dirname "$from")"
    cp -R "$ENTRY/bin" "$from"
  fi
  mkdir -p "$bin_home"
  for command in "$from"/omnia-*; do
    [ "$(basename "$command")" = omnia-lib.sh ] && continue
    target="$bin_home/$(basename "$command")"
    if [ -e "$target" ] && [ ! -L "$target" ]; then
      ui_fail "$(basename "$command")" "$target is not Omnia's"
      ui_hint "Move it away, then run this again"
      return 1
    fi
    ln -sfn "$command" "$target"
  done
  case ":$PATH:" in *":$bin_home:"*) ;; *) ui_warn commands "$(short_path "$bin_home") is not on your PATH" ;; esac
  ui_ok commands "$(cd "$from" && ls omnia-* | grep -v lib | paste -sd ' ' -)"
}

# Omnia's rules for agents in Herdr (child agents, new work, leads) reach Claude through a
# SessionStart hook in ~/.claude/settings.json that runs omnia-rules: nothing goes in ~/.claude/rules.
# The hook is found by its command's name, so a second run, or one from another checkout, updates it.
OMNIA_RULES_HOOK="omnia-rules"
OMNIA_RULES_HOOK_TIMEOUT=5

# Adds the SessionStart hook, or points it at $1, keeping every other hook. A copy of the settings
# as they were is kept beside them when they change.
add_rules_hook() {
  local script=$1 settings="${CLAUDE_SETTINGS_FILE:-$HOME/.claude/settings.json}" tmp
  if [ -L "$settings" ]; then
    ui_warn "rules hook" "skipped: $(short_path "$settings") is a link, add the SessionStart hook by hand"
    STILL_TO_DO+=("Add a SessionStart hook that runs $script to Claude's settings")
    return 0
  fi
  mkdir -p "$(dirname "$settings")"
  [ -f "$settings" ] || echo "{}" > "$settings"
  if ! jq -e 'type == "object"' "$settings" > /dev/null 2>&1; then
    ui_fail "rules hook" "$settings is not valid JSON"
    ui_hint "Fix it, then run this again"
    return 1
  fi
  tmp=$(mktemp)
  jq --indent 2 --arg name "$OMNIA_RULES_HOOK" --arg command "\"$script\"" \
    --argjson timeout "$OMNIA_RULES_HOOK_TIMEOUT" '
    def ours: (.command // "") | test("(^|/)" + $name + "\"?$");
    if [.hooks.SessionStart[]?.hooks[]? | select(ours)] | length > 0
    then .hooks.SessionStart |= map(.hooks |= map(if ours then .command = $command else . end))
    else .hooks.SessionStart = ((.hooks.SessionStart // []) + [{hooks: [{type: "command", command: $command, timeout: $timeout}]}])
    end' "$settings" > "$tmp"
  if jq -e . "$settings" | cmp -s - <(jq -e . "$tmp"); then
    rm -f "$tmp"
  else
    cp "$settings" "$settings.bak-$STAMP"
    mv "$tmp" "$settings"
    ui_ok "kept your settings.json as settings.json.bak-$STAMP"
  fi
  ui_ok "rules hook" "SessionStart runs $(short_path "$script")"
}

# The rule earlier setups linked into ~/.claude/rules: gone, but only a link into a gh44-omnia checkout.
remove_former_rules() {
  local rules_home="${CLAUDE_RULES_HOME:-$HOME/.claude/rules}" target
  for target in "$rules_home"/omnia-*.md; do
    [ -L "$target" ] || continue
    case "$(readlink "$target")" in */gh44-omnia/rules/*) rm "$target" ;; esac
  done
}

install_rules() {
  local from="$ENTRY"
  if [ "$IS_DEV" != 1 ]; then
    from="${OMNIA_SHARE_HOME:-$HOME/.local/share/gh44-omnia}"
    rm -rf "$from/rules"
    cp -R "$ENTRY/rules" "$from/rules"
  fi
  add_rules_hook "$from/bin/$OMNIA_RULES_HOOK"
  remove_former_rules
}

# The Claude Code mods in claude-mods/ (gh44-agent-session: how the conversation looks, set in
# ⚙ › Agent session; gh44-agent-mail: agent messages that never touch an unsent draft) form one folder marketplace, gh44-omnia, that Claude reads in place: --dev
# points it at this checkout, else at a copy in ~/.local/share/gh44-omnia/claude-mods. A running
# Claude picks a change up after /reload-plugins.
# Setup adds the marketplace and installs no mod: a fresh install keeps Claude Code's stock
# terminal. The person turns a mod on by hand (CLAUDE_MOD_HINT); a mod already installed is left as
# it is.
CLAUDE_MARKETPLACE=gh44-omnia
CLAUDE_MOD_HINT="claude plugin install gh44-agent-session@$CLAUDE_MARKETPLACE --scope user"
CLAUDE_MAIL_HINT="claude plugin install gh44-agent-mail@$CLAUDE_MARKETPLACE --scope user"
# Former ids of those mods, uninstalled so a renamed mod does not run twice.
FORMER_CLAUDE_MODS="gh44-conversation"
install_claude_mods() {
  local from="$ENTRY/claude-mods" known mod
  if ! command -v claude > /dev/null 2>&1; then
    ui_warn "Claude mods" "skipped: claude is not on the PATH"
    STILL_TO_DO+=("Install Claude Code, then run this again to add Omnia's Claude marketplace")
    return 0
  fi
  if [ "$IS_DEV" != 1 ]; then
    from="${OMNIA_SHARE_HOME:-$HOME/.local/share/gh44-omnia}/claude-mods"
    rm -rf "$from"
    mkdir -p "$(dirname "$from")"
    cp -R "$ENTRY/claude-mods" "$from"
  fi
  # A marketplace of this name from another folder (another checkout, or the copy) is replaced.
  known=$(claude plugin marketplace list --json 2> /dev/null | jq -r --arg name "$CLAUDE_MARKETPLACE" \
    '.[]? | select(.name == $name) | .path // .installLocation // ""' || true)
  if [ -n "$known" ] && [ "$known" != "$from" ]; then
    claude plugin marketplace remove "$CLAUDE_MARKETPLACE" > /dev/null 2>&1 || true
    known=""
  fi
  if [ -z "$known" ] && ! claude plugin marketplace add "$from" > /dev/null 2>&1; then
    ui_warn "Claude mods" "skipped: claude plugin marketplace add $(short_path "$from") failed"
    STILL_TO_DO+=("Run: claude plugin marketplace add $from")
    return 0
  fi
  for mod in $FORMER_CLAUDE_MODS; do
    claude plugin uninstall "$mod@$CLAUDE_MARKETPLACE" > /dev/null 2>&1 || true
  done
  ui_ok "Claude mods" "marketplace $CLAUDE_MARKETPLACE added, no mod on; Agent session look: $CLAUDE_MOD_HINT; agent messages beside your draft: $CLAUDE_MAIL_HINT"
}

install_themes() {
  local theme_repo="$HERE/../gh44-theme" theme
  if [ ! -d "$theme_repo/herdr" ]; then
    ui_warn themes "skipped: clone gh44-theme next to gh44-omnia for them"
    return 0
  fi
  mkdir -p "$APP_HOME/themes"
  for theme in "$theme_repo"/herdr/*.json; do place "$theme" "$APP_HOME/themes/$(basename "$theme")"; done
  ui_ok themes "from gh44-theme"
}

# Whether a bound key ($2, as JSON) is the command Omnia gave key $1 before.
is_former_layout_key() {
  local key=$1 theirs=$2 line
  while IFS= read -r line; do
    [ "$line" = "$key=${theirs//\"/}" ] && return 0
  done <<< "$FORMER_LAYOUT_KEYS"
  return 1
}

# Omnia's layout keys go into your keys.json. A key you bound in this layout already stays yours
# unless you say otherwise.
merge_layout_keys() {
  local keys_file="$APP_HOME/keys.json" ours="$ENTRY/keys.json" tmp key command theirs picked='{}'
  local is_new=0
  if [ ! -f "$keys_file" ]; then echo "{}" > "$keys_file"; is_new=1; fi
  if ! jq -e 'type == "object"' "$keys_file" > /dev/null 2>&1; then
    ui_fail keys "$keys_file is not valid JSON"
    ui_hint "Fix or move it, then run this again"
    return 1
  fi
  # The keys come in on fd 3, so a question in the loop still reads the keyboard.
  while IFS=$'\t' read -r key command <&3; do
    [ -n "$key" ] || continue
    theirs=$(jq -c --arg section "$LAYOUT_KEYS" --arg key "$key" '.[$section][$key] // empty' "$keys_file")
    if [ -z "$theirs" ] || [ "$theirs" = "\"$command\"" ] || is_former_layout_key "$key" "$theirs"; then
      picked=$(jq -c --arg key "$key" --arg command "$command" '.[$key] = $command' <<< "$picked")
      ui_ok "$key" "$command"
    elif ui_confirm "Your $key in this layout runs $theirs. Use Omnia's $command instead?" n; then
      picked=$(jq -c --arg key "$key" --arg command "$command" '.[$key] = $command' <<< "$picked")
    else
      ui_warn "$key" "kept yours ($theirs); Omnia's $command has no key"
    fi
  done 3< <(jq -r --arg section "$LAYOUT_KEYS" '.[$section] // {} | to_entries[] | "\(.key)\t\(.value)"' "$ours")
  tmp=$(mktemp)
  # Desk's sections in the same write, so one run keeps one backup.
  jq --indent 2 --arg section "$LAYOUT_KEYS" --argjson picked "$picked" --slurpfile desk "$DESK_KEYS" \
    '.[$section] = ((.[$section] // {}) + $picked) | '"$WITH_DESK_KEYS" "$keys_file" > "$tmp"
  [ -s "$tmp" ] || return 1
  if [ "$is_new" = 1 ]; then cp "$tmp" "$keys_file"; else place "$tmp" "$keys_file"; fi
  rm -f "$tmp"
  ui_ok "Desk keys" "$(jq -r 'keys | join(", ")' "$DESK_KEYS")"
}

install_layout() {
  local layout_file="$APP_HOME/layouts/$LAYOUT.json" extra former
  mkdir -p "$APP_HOME/layouts"
  place_with_home "$ENTRY/layouts/$LAYOUT.json" "$layout_file"
  # Your own tabbed-changes mod, when installed, takes the Changes slot. sync.sh puts Herdr's back.
  if [ -d "$APP_HOME/mods/tabbed-changes" ]; then
    update_json "$layout_file" 'walk(if type == "object" and .id == "changes" and .type == "block" then .content.mod = "tabbed-changes" else . end)'
    ui_ok "your tabbed-changes takes the Changes slot"
  fi
  for extra in $EXTRA_LAYOUTS; do place_with_home "$ENTRY/layouts/$extra.json" "$APP_HOME/layouts/$extra.json"; done
  # Herdr's hot reload does not follow the mod links, and switching to the layout already shown
  # changes nothing: switch away first, so a relinked mod loads fresh and its old errors clear.
  if [ "$(herdr-app status | jq -r '.layout // empty')" = "$LAYOUT" ]; then
    herdr-app do layout.switch "{\"name\":\"$RELOAD_LAYOUT\"}" > /dev/null
  fi
  herdr-app do layout.switch "{\"name\":\"$LAYOUT\"}" > /dev/null
  for former in $FORMER_LAYOUTS; do rm -f "$APP_HOME/layouts/$former.json"; done
  ui_ok layout "$LAYOUT is shown; ctrl-shift-l switches back to yours"
  ui_ok "Omnia Desk" "layout $DESK_LAYOUT is ready beside it: herdr-app do layout.switch '{\"name\":\"$DESK_LAYOUT\"}'"
}

# Nothing Herdr reports in error once it is all in place. A remote machine that needs
# `hc machine login` is not Omnia's error: a warning, and the setup goes on.
check_herdr_errors() {
  local status errors item file
  status=$(herdr-app status)
  while IFS= read -r item; do
    [ -n "$item" ] && ui_warn "$item"
  done < <(jq -r '.errors[] | select(test("needs login"))' <<< "$status")
  errors=$(jq -c '[.errors[] | select(test("needs login") | not)]' <<< "$status")
  if [ "$errors" != "[]" ]; then
    ui_fail "herdr-app status reports errors: $errors"
    return 1
  fi
  for file in "$APP_HOME"/*.error "$APP_HOME"/layouts/*.error; do
    [ -e "$file" ] || continue
    ui_fail "$(basename "$file")" "$(cat "$file")"
    return 1
  done
}

install_files() {
  ui_section "Installing Omnia into $(short_path "$APP_HOME")"
  mkdir -p "$APP_HOME/mods"
  remove_former_mods
  if [ "$IS_DEV" = 1 ]; then
    install_themes
    link_mods
    place_with_home "$HERE/keys.json" "$APP_HOME/keys.json"
    # Omnia's layout keys (gh44-omnia/keys.json) win over the full keys' copy of that section.
    update_json "$APP_HOME/keys.json" --arg section "$LAYOUT_KEYS" --slurpfile ours "$ENTRY/keys.json" --slurpfile desk "$DESK_KEYS" \
      '.[$section] = ((.[$section] // {}) + ($ours[0][$section] // {})) | '"$WITH_DESK_KEYS"
    place_with_home "$HERE/settings.json" "$APP_HOME/settings.json"
    ui_ok "keys and settings" "the full ones from this checkout"
  else
    copy_mods
    merge_layout_keys
  fi
  remove_former_skills
  install_commands
  install_rules
  install_claude_mods
  install_layout
  check_herdr_errors
}
