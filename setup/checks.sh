# Step 1: the programs Omnia needs. A missing required one stops the setup; a missing optional
# one only turns its feature off. Sets HAS_NODE and HAS_CURL for the later steps.
# type -P looks for the program itself: setup.sh's jq() wrapper must not count as jq.

# The On-call service runs on Node 22 or newer.
NODE_MAJOR_MIN=22
# name|what it is for|where to get it
REQUIRED_PROGRAMS="jq|JSON for the setup|https://jqlang.org/download
git|worktrees and updates|https://git-scm.com"
OPTIONAL_PROGRAMS="gh|GitHub CLI, the GitHub tab|https://cli.github.com
claude|Claude Code, every row's skill|https://claude.com/claude-code
curl|Linear, avatars and updates|https://curl.se
node|Node $NODE_MAJOR_MIN+, the On-call tab|https://nodejs.org"

HAS_NODE=0
HAS_CURL=0

# Prints one line per program; returns 1 when a required one is missing.
check_programs() {
  local list=$1 is_required=$2 name note url status=0
  while IFS='|' read -r name note url; do
    [ -n "$name" ] || continue
    if type -P "$name" > /dev/null; then
      ui_ok "$name" "$note"
    elif [ "$is_required" = 1 ]; then
      ui_fail "$name" "$note"
      ui_hint "Install it: $url"
      status=1
    else
      ui_warn "$name" "$note: not found, so that part stays off"
      ui_hint "Install it: $url"
    fi
  done <<< "$list"
  return "$status"
}

run_checks() {
  local is_missing=0 version major
  ui_section "Checking what Omnia needs"
  if type -P herdr-app > /dev/null; then
    ui_ok herdr-app "the Herdr app"
  else
    ui_fail herdr-app "the Herdr app"
    ui_hint "Install it: https://herdr.dev"
    is_missing=1
  fi
  check_programs "$REQUIRED_PROGRAMS" 1 || is_missing=1
  check_programs "$OPTIONAL_PROGRAMS" 0

  if [ "$is_missing" = 0 ]; then
    if herdr-app status > /dev/null 2>&1; then
      ui_ok "$(herdr-app --version 2> /dev/null | head -1 || echo Herdr) is open"
    else
      ui_fail "the Herdr app is not open"
      ui_hint "Open it, then run this again"
      is_missing=1
    fi
  fi
  if type -P gh > /dev/null; then
    if gh auth status > /dev/null 2>&1; then ui_ok "gh is logged in"; else ui_warn "gh is not logged in, so the GitHub tab stays empty"; ui_hint "Run: gh auth login"; fi
  fi
  if type -P node > /dev/null; then
    version=$(node -p 'process.versions.node' 2> /dev/null || echo 0)
    major=${version%%.*}
    if [ "$major" -ge "$NODE_MAJOR_MIN" ] 2> /dev/null; then
      HAS_NODE=1
    else
      ui_warn "Node $version is older than $NODE_MAJOR_MIN, so On-call stays off"
    fi
  fi
  if type -P curl > /dev/null; then HAS_CURL=1; fi

  if [ "$is_missing" = 1 ]; then
    printf '\n  Fix the ✗ lines above, then run this again.\n'
    return 1
  fi
}
