#!/usr/bin/env bash
# Sets up gh44-omnia in the Herdr app: checks what it needs, installs it, asks for the panel's
# settings and connects Linear and Sentry if you want. Safe to run again: every question starts
# from what is set now. The Herdr app must be open.
#
# Usage: ./setup.sh [--dev] [--yes]
#   --dev  link the mods from this checkout so edits are live, and install the full keys,
#          settings and gh44 themes kept here (for working on gh44-omnia; install.sh runs this)
#   --yes  ask nothing: keep what is set, skip what is optional
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The gallery entry: the layout, keys and mods, laid out like ~/.config/herdr-app.
ENTRY="$HERE/gh44-omnia"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
# The Omnia panel's data folder (named after its former name, hub).
HUB="$APP_HOME/hub"
IS_DEV=0
USAGE="Usage: ./setup.sh [--dev] [--yes]"

for arg in "$@"; do
  case "$arg" in
    --dev) IS_DEV=1 ;;
    --yes | -y) export UI_ASSUME_YES=1 ;;
    --help | -h)
      echo "$USAGE"
      exit 0
      ;;
    *)
      echo "$USAGE" >&2
      exit 2
      ;;
  esac
done

# jq.exe on Windows ends its lines with CRLF, which bash keeps in every value it reads.
jq() { command jq "$@" | tr -d '\r'; }

# What the summary lists as left for later.
STILL_TO_DO=()

# shellcheck source=setup/ui.sh
source "$HERE/setup/ui.sh"
# shellcheck source=setup/checks.sh
source "$HERE/setup/checks.sh"
# shellcheck source=setup/files.sh
source "$HERE/setup/files.sh"
# shellcheck source=setup/settings.sh
source "$HERE/setup/settings.sh"
# shellcheck source=setup/connect.sh
source "$HERE/setup/connect.sh"

trap ui_restore_cursor EXIT

show_summary() {
  local item
  ui_section "Done"
  ui_ok "Omnia is set up and shown"
  for item in ${STILL_TO_DO[@]+"${STILL_TO_DO[@]}"}; do ui_warn "$item"; done
  ui_hint "Run ./setup.sh again to change any of it."
}

ui_title "gh44-omnia" "tickets, code and the agents that work on them, in one Herdr window"
run_checks || exit 1
# Called plainly, so set -e stops the setup at the first failing command inside.
install_files
ask_settings
connect_services
show_summary
