# Step 3: the panel's settings. The panel keeps them in Herdr's shared store, which a shell cannot
# reach, so it hands them over as files (mods/gh44-omnia/setup-answers.js): it writes
# hub/setup-state.json on request, and applies and removes hub/setup-answers.json.
# Sets SHOWS_LINEAR and SHOWS_ONCALL for the connect step.

# How long the panel gets to answer, in seconds.
PANEL_WAIT_SECONDS=15
TAB_GITHUB="GitHub"
TAB_LINEAR="Linear"
TAB_ONCALL="On-call"
SIDEBAR_ON="on: Omnia's spaces, agents and running lists"
SIDEBAR_OFF="off: Herdr's own spaces and agents lists"

SHOWS_LINEAR=1
SHOWS_ONCALL=1
SKILL_ANSWER=''

# Runs a panel command until the file shows up (want: present) or goes away (want: absent).
wait_for_panel() {
  local command=$1 file=$2 want=$3 i=0
  while [ "$i" -lt "$PANEL_WAIT_SECONDS" ]; do
    herdr-app do "gh44-omnia.$command" > /dev/null 2>&1 || true
    sleep 1
    if [ "$want" = present ]; then [ -s "$file" ] && return 0; else [ -e "$file" ] || return 0; fi
    i=$((i + 1))
  done
  return 1
}

# + in front of a name when the setting is on, as ui_pick_many wants it.
checked() { if [ "$1" = true ]; then printf '+%s' "$2"; else printf '%s' "$2"; fi; }

is_in() {
  local needle=$1 item
  shift
  for item in "$@"; do [ "$item" = "$needle" ] && return 0; done
  return 1
}

# The skills in ~/.claude/skills: folders and links, not dot files. One per line, sorted.
list_installed_skills() {
  local folder="$HOME/.claude/skills"
  [ -d "$folder" ] || return 0
  find "$folder" -mindepth 1 -maxdepth 1 \( -type d -o -type l \) ! -name '.*' -exec basename {} \; | sort
}

# One tab's skills: the ones it lists now come checked, then every other installed skill.
# Puts {"offered": [...], "picked": [...]} in SKILL_ANSWER.
ask_tab_skills() {
  local tab=$1 label=$2 state_file=$3 name items=() current=() installed=() offered=()
  while IFS= read -r name; do [ -n "$name" ] && current+=("$name"); done < <(jq -r --arg tab "$tab" '.skills[$tab][]?' "$state_file")
  while IFS= read -r name; do [ -n "$name" ] && installed+=("$name"); done < <(list_installed_skills)
  for name in ${current[@]+"${current[@]}"}; do items+=("+$name"); offered+=("$name"); done
  for name in ${installed[@]+"${installed[@]}"}; do
    is_in "$name" ${current[@]+"${current[@]}"} && continue
    items+=("$name")
    offered+=("$name")
  done
  if [ "${#offered[@]}" = 0 ]; then
    ui_warn "$label skills" "none in ~/.claude/skills, so $label rows open the PR or ticket"
    ui_hint "The gh44 skills: ⚙ › General › gh44 setup in the Omnia panel"
    SKILL_ANSWER=''
    return 0
  fi
  ui_pick_many "Skills the $label rows offer" "${items[@]}"
  SKILL_ANSWER=$(jq -cn --arg offered "$(printf '%s\n' "${offered[@]}")" --arg picked "$(printf '%s\n' ${ANSWERS[@]+"${ANSWERS[@]}"})" \
    '{ offered: ($offered | split("\n") | map(select(. != ""))), picked: ($picked | split("\n") | map(select(. != ""))) }')
}

# New agent's repos folder: where Auto (omnia-work) and omnia-child --worktree find repos by
# name. Saved in hub/new-agent.json, which the panel's ⚙ › General edits too.
DEFAULT_REPOS_FOLDER="~/Programming"
ask_repos_folder() {
  local file="$HUB/new-agent.json" current folder
  current=$(jq -r '.reposFolder // empty' "$file" 2> /dev/null || true)
  ui_text "Repos folder (where your git repos live)" "${current:-$DEFAULT_REPOS_FOLDER}"
  folder=$ANSWER
  # shellcheck disable=SC2088
  case $folder in "~") folder="~" ;; "$HOME"/*) folder="~/${folder#"$HOME"/}" ;; esac
  if [ ! -d "${folder/#\~/$HOME}" ]; then
    ui_warn "repos folder" "$folder does not exist yet"
  fi
  mkdir -p "$HUB"
  jq -n --arg folder "$folder" '{ reposFolder: $folder }' > "$file.tmp"
  if [ -f "$file" ]; then jq -s '.[0] * .[1]' "$file" "$file.tmp" > "$file.new" && mv "$file.new" "$file"; else mv "$file.tmp" "$file"; fi
  rm -f "$file.tmp"
  ui_ok "repos folder" "$folder"
}

ask_settings() {
  local state_file="$HUB/setup-state.json" answers_file="$HUB/setup-answers.json" tabs sidebar_default=0 is_sidebar answers
  local shows_github=0 skills='{}'
  ui_section "Your settings"
  ask_repos_folder
  mkdir -p "$HUB"
  rm -f "$state_file"
  if ! wait_for_panel setup-state "$state_file" present; then
    ui_warn "the Omnia panel did not answer, so the settings stay as they are"
    ui_hint "Set them in the Omnia panel's ⚙ settings, or run this again"
    STILL_TO_DO+=("settings: ⚙ in the Omnia panel")
    return 0
  fi

  ui_pick_many "Tabs" \
    "$(checked "$(jq -r '.tabs.github' "$state_file")" "$TAB_GITHUB")" \
    "$(checked "$(jq -r '.tabs.linear' "$state_file")" "$TAB_LINEAR")" \
    "$(checked "$(jq -r '.tabs.oncall' "$state_file")" "$TAB_ONCALL")"
  SHOWS_LINEAR=0 SHOWS_ONCALL=0
  is_in "$TAB_GITHUB" ${ANSWERS[@]+"${ANSWERS[@]}"} && shows_github=1
  is_in "$TAB_LINEAR" ${ANSWERS[@]+"${ANSWERS[@]}"} && SHOWS_LINEAR=1
  is_in "$TAB_ONCALL" ${ANSWERS[@]+"${ANSWERS[@]}"} && SHOWS_ONCALL=1
  if [ "$shows_github" = 0 ] && [ "$SHOWS_LINEAR" = 0 ]; then
    shows_github=1
    ui_warn "GitHub stays on: the panel shows GitHub or Linear at least"
  fi
  tabs=$(jq -cn --argjson github "$shows_github" --argjson linear "$SHOWS_LINEAR" --argjson oncall "$SHOWS_ONCALL" \
    '{ github: ($github == 1), linear: ($linear == 1), oncall: ($oncall == 1) }')

  [ "$(jq -r '.sidebar' "$state_file")" = false ] && sidebar_default=1
  ui_pick_one "Omnia sidebar" "$sidebar_default" "$SIDEBAR_ON" "$SIDEBAR_OFF"
  if [ "$ANSWER" = "$SIDEBAR_ON" ]; then is_sidebar=true; else is_sidebar=false; fi

  if [ "$shows_github" = 1 ]; then ask_tab_skills github "$TAB_GITHUB" "$state_file"; fi
  if [ -n "$SKILL_ANSWER" ]; then skills=$(jq -c --argjson answer "$SKILL_ANSWER" '.github = $answer' <<< "$skills"); fi
  SKILL_ANSWER=''
  if [ "$SHOWS_LINEAR" = 1 ]; then ask_tab_skills linear "$TAB_LINEAR" "$state_file"; fi
  if [ -n "$SKILL_ANSWER" ]; then skills=$(jq -c --argjson answer "$SKILL_ANSWER" '.linear = $answer' <<< "$skills"); fi

  answers=$(jq -n --argjson tabs "$tabs" --argjson sidebar "$is_sidebar" --argjson skills "$skills" '{ tabs: $tabs, sidebar: $sidebar, skills: $skills }')
  printf '%s\n' "$answers" > "$answers_file"
  if wait_for_panel setup-apply "$answers_file" absent; then
    ui_ok "settings saved in the Omnia panel"
  else
    ui_warn "the Omnia panel applies them when it next starts"
  fi
}
