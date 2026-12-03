# Step 4, optional: the Linear key and the Sentry token, org and projects, saved where the panel
# keeps them (hub/, the user's alone). Each is checked with its service before it is kept.
# The repo and domain On-call needs stay in ⚙ › On-call: they run the AI over the repo.

LINEAR_API_URL="https://api.linear.app/graphql"
LINEAR_VIEWER_QUERY='{"query":"query { viewer { name } }"}'
REQUEST_TIMEOUT_SECONDS=30
ONCALL_PROVIDER=sentry
# The service reads config.js, a .js file Node loads as an ES module with a warning.
NODE_FLAGS="--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"

# A file for a key, only the user can read it; the folder too.
new_secret_file() {
  mkdir -p "$HUB"
  chmod 700 "$HUB"
  (umask 077 && mktemp "$HUB/.pending.XXXXXX")
}

# Who the key in this file is in Linear; empty when Linear turns it down or cannot be reached.
# The header comes on stdin (-H @-): no path for a Windows curl to misread, and the key stays out of argv.
linear_name() {
  curl -sS --max-time "$REQUEST_TIMEOUT_SECONDS" "$LINEAR_API_URL" -H "Content-Type: application/json" -H @- \
    -d "$LINEAR_VIEWER_QUERY" < "$1" 2> /dev/null | jq -r '.data.viewer.name // empty' 2> /dev/null || true
}

connect_linear() {
  local key_file="$HUB/linear-key" name pending
  if [ -s "$key_file" ]; then
    name=$(linear_name "$key_file")
    if [ -n "$name" ]; then
      ui_ok Linear "connected as $name"
      return 0
    fi
    ui_warn Linear "the saved key is not accepted, or Linear did not answer"
  fi
  if [ "$HAS_CURL" = 0 ]; then
    STILL_TO_DO+=("Linear: install curl, then ⚙ › Linear")
    return 0
  fi
  if ! ui_confirm "Connect Linear now? Without a key the Linear tab stays empty." n; then
    STILL_TO_DO+=("Linear: ⚙ › Linear in the Omnia panel")
    return 0
  fi
  ui_hint "Get a key: Linear › Settings › Account › Security & access › New API key"
  ui_secret "Paste the key (hidden):"
  if [ -z "$ANSWER" ]; then
    STILL_TO_DO+=("Linear: ⚙ › Linear in the Omnia panel")
    return 0
  fi
  pending=$(new_secret_file)
  printf 'Authorization: %s\n' "$ANSWER" > "$pending"
  name=$(linear_name "$pending")
  if [ -z "$name" ]; then
    rm -f "$pending"
    ui_fail Linear "the key was not accepted"
    STILL_TO_DO+=("Linear: ⚙ › Linear in the Omnia panel")
    return 0
  fi
  mv -f "$pending" "$key_file"
  ui_ok Linear "connected as $name"
}

# One On-call service command; prints its one JSON line.
oncall_service() {
  # shellcheck disable=SC2086
  node $NODE_FLAGS "$APP_HOME/mods/gh44-omnia/oncall/service/main.mjs" "$@" --home "$HUB" 2> /dev/null | tail -1 || true
}

is_success() { [ "$(jq -r '.status // empty' <<< "$1" 2> /dev/null)" = success ]; }

# The org and projects, picked and saved in hub/oncall/config.json beside what is there.
pick_sentry_projects() {
  local orgs=$1 config_file="$HUB/oncall/config.json" names=() name org projects slugs=() picked saved_index
  while IFS= read -r name; do [ -n "$name" ] && names+=("$name"); done < <(jq -r '.orgs[].name' <<< "$orgs")
  if [ "${#names[@]}" = 0 ]; then
    ui_warn Sentry "the token sees no organization"
    return 1
  fi
  mkdir -p "$HUB/oncall"
  chmod 700 "$HUB/oncall"
  [ -s "$config_file" ] || echo '{}' > "$config_file"
  # The saved org comes first picked, so running again (or --yes) keeps it.
  saved_index=$(jq -r --slurpfile config "$config_file" '[.orgs[].slug] | index($config[0].org.slug // "") // 0' <<< "$orgs")
  ui_pick_one "Sentry organization" "$saved_index" "${names[@]}"
  org=$(jq -c --arg name "$ANSWER" 'first(.orgs[] | select(.name == $name))' <<< "$orgs")
  # Another org's projects go; the same org keeps its picks.
  update_json "$config_file" --arg provider "$ONCALL_PROVIDER" --argjson org "$org" \
    '.provider = $provider | (if .org.slug != $org.slug then .projects = [] else . end) | .org = $org' || return 1

  projects=$(oncall_service projects)
  if ! is_success "$projects"; then
    ui_warn Sentry "its projects could not be listed: $(jq -r '.message // "no answer"' <<< "$projects" 2> /dev/null)"
    return 1
  fi
  while IFS= read -r name; do [ -n "$name" ] && slugs+=("$name"); done < <(jq -r --slurpfile config "$config_file" \
    '($config[0].projects // [] | map(.slug)) as $saved | .projects[] | (if (.slug | IN($saved[])) then "+" else "" end) + .slug' <<< "$projects")
  if [ "${#slugs[@]}" = 0 ]; then
    ui_warn Sentry "the organization has no projects"
    return 1
  fi
  ui_pick_many "Projects On-call watches" "${slugs[@]}"
  picked=$(printf '%s\n' ${ANSWERS[@]+"${ANSWERS[@]}"})
  update_json "$config_file" --argjson all "$projects" --arg picked "$picked" \
    '($picked | split("\n") | map(select(. != ""))) as $slugs | .projects = [$all.projects[] | select(.slug | IN($slugs[]))]'
}

connect_sentry() {
  local token_file="$HUB/$ONCALL_PROVIDER-token" account pending
  if [ "$HAS_NODE" = 0 ]; then
    STILL_TO_DO+=("On-call: install Node $NODE_MAJOR_MIN+, then ⚙ › On-call")
    return 0
  fi
  if [ -s "$token_file" ]; then
    account=$(oncall_service orgs)
    if is_success "$account"; then
      ui_ok Sentry "connected$(jq -r '.user // empty | " as " + .' <<< "$account")"
      # Connected before, but no project picked yet: that much can be done here.
      if [ "$(jq -r '.projects // [] | length' "$HUB/oncall/config.json" 2> /dev/null || echo 0)" = 0 ] && pick_sentry_projects "$account"; then
        ui_ok On-call "watches $(jq -r '[.projects[].slug] | join(", ")' "$HUB/oncall/config.json")"
      fi
      return 0
    fi
    ui_warn Sentry "the saved token is not accepted, or Sentry did not answer"
  fi
  if ! ui_confirm "Connect Sentry for On-call now?" n; then
    STILL_TO_DO+=("On-call: ⚙ › On-call in the Omnia panel")
    return 0
  fi
  ui_hint "Create a personal token in Sentry › Settings › Personal Tokens, with org:read, project:read and event:read"
  ui_secret "Paste the token (hidden):"
  if [ -z "$ANSWER" ]; then
    STILL_TO_DO+=("On-call: ⚙ › On-call in the Omnia panel")
    return 0
  fi
  pending=$(new_secret_file)
  printf '%s\n' "$ANSWER" > "$pending"
  account=$(oncall_service orgs --provider "$ONCALL_PROVIDER" --token-file "$pending")
  if ! is_success "$account"; then
    rm -f "$pending"
    ui_fail Sentry "the token was not accepted: $(jq -r '.message // "no answer"' <<< "$account" 2> /dev/null)"
    STILL_TO_DO+=("On-call: ⚙ › On-call in the Omnia panel")
    return 0
  fi
  mv -f "$pending" "$token_file"
  ui_ok Sentry "connected$(jq -r '.user // empty | " as " + .' <<< "$account")"
  if pick_sentry_projects "$account"; then
    ui_ok On-call "watches $(jq -r '[.projects[].slug] | join(", ")' "$HUB/oncall/config.json")"
  fi
  STILL_TO_DO+=("On-call: pick the repo and your domain in ⚙ › On-call (the AI reads the repo)")
}

connect_services() {
  [ "$SHOWS_LINEAR" = 1 ] || [ "$SHOWS_ONCALL" = 1 ] || return 0
  ui_section "Connecting (optional)"
  if [ "$SHOWS_LINEAR" = 1 ]; then connect_linear; fi
  if [ "$SHOWS_ONCALL" = 1 ]; then connect_sentry; fi
}
