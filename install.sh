#!/usr/bin/env bash
# Sets up the Herdr app as recorded here, for working on gh44-omnia: gh44 themes, the mods linked
# from gh44-omnia/mods, keys, settings and the gh44-omnia layout. Safe to run again.
# The Herdr app must be open. Others install it from the Herdr gallery instead.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The gallery entry: the layout, keys and mods, laid out like ~/.config/herdr-app.
ENTRY="$HERE/gh44-omnia"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
THEME_REPO="$HERE/../gh44-theme"
LAYOUT=gh44-omnia
# Names this setup had before (it was gh44-herdr): removed so they don't linger.
FORMER_LAYOUTS="gh44-herdr"
# The Omnia panel's mod was hub.
FORMER_MODS="hub"
# Other layouts, kept beside the main one; ctrl-shift-l switches to them.
EXTRA_LAYOUTS=""
STAMP=$(date +%Y%m%d-%H%M%S)

die() { echo "herdr: $*" >&2; exit 1; }

command -v herdr-app > /dev/null || die "herdr-app is not on PATH; install the Herdr app first"
command -v jq > /dev/null || die "jq is missing (brew install jq)"
herdr-app status > /dev/null 2>&1 || die "open the Herdr app first"

# A file that differs from ours is kept aside, never lost.
place() {
  local source=$1 target=$2
  if [ -f "$target" ] && ! cmp -s "$source" "$target"; then
    mv "$target" "$target.bak-$STAMP"
    echo "kept old $(basename "$target") as $(basename "$target").bak-$STAMP"
  fi
  cp "$source" "$target"
}

# 1. Themes, from the gh44-theme checkout beside gh44-omnia.
if [ -d "$THEME_REPO/herdr" ]; then
  mkdir -p "$APP_HOME/themes"
  for theme in "$THEME_REPO"/herdr/*.json; do place "$theme" "$APP_HOME/themes/$(basename "$theme")"; done
  echo "themes: copied from gh44-theme"
else
  echo "themes: skipped, clone gh44-theme next to gh44-omnia and run this again" >&2
fi

# 2. Own mods, linked so edits here are live. A link left by a mod renamed or removed here goes.
for link in "$APP_HOME"/mods/*; do
  if [ -L "$link" ] && [ ! -e "$link" ]; then
    case "$(readlink "$link")" in */gh44-herdr/mods/* | "$HERE"/mods/* | "$ENTRY"/mods/*) rm "$link" ;; esac
  fi
done
# Mods renamed here: the old copy goes, but only when it is ours.
for former in $FORMER_MODS; do
  target="$APP_HOME/mods/$former"
  if [ -L "$target" ] || [ -f "$target/gh44-dialog.js" ]; then rm -rf "$target"; fi
done
for mod in "$ENTRY"/mods/*/; do
  mod="${mod%/}" target="$APP_HOME/mods/$(basename "$mod")"
  if [ -L "$target" ]; then
    [ "$(readlink "$target")" = "$mod" ] && continue
    rm "$target"
  elif [ -e "$target" ]; then
    die "$target exists and is not a link to this repo; move it away first"
  fi
  ln -s "$mod" "$target"
  herdr-app check "$target" > /dev/null || die "herdr-app check failed for $(basename "$mod")"
done
echo "mods: $(cd "$ENTRY/mods" && ls -d */ | tr -d / | tr '\n' ' ')"
# The files panel clone earlier versions built; the layout uses Herdr's own files panel now.
rm -rf "$APP_HOME/mods/gh44-files"

# 2b. Claude skills the mods start (gh44-make-lead: Make lead), linked into ~/.claude/skills.
SKILLS_HOME="${CLAUDE_SKILLS_HOME:-$HOME/.claude/skills}"
mkdir -p "$SKILLS_HOME"
for skill in "$ENTRY"/skills/*/; do
  skill="${skill%/}" target="$SKILLS_HOME/$(basename "$skill")"
  if [ -L "$target" ]; then rm "$target"
  elif [ -e "$target" ]; then die "$target exists and is not a link; move it away first"
  fi
  ln -s "$skill" "$target"
done
echo "skills: $(cd "$ENTRY/skills" && ls -d */ | tr -d / | tr '\n' ' ')"

# 3. Keys, settings and the layout. They write the home folder as $HOME (Herdr does not
# expand ~ or $HOME), so it is filled in here.
place_with_home() {
  local tmp
  tmp=$(mktemp)
  sed "s#\$HOME#$HOME#g" "$1" > "$tmp"
  place "$tmp" "$2"
  rm "$tmp"
}
place_with_home "$HERE/keys.json" "$APP_HOME/keys.json"
place_with_home "$HERE/settings.json" "$APP_HOME/settings.json"
place_with_home "$ENTRY/layouts/$LAYOUT.json" "$APP_HOME/layouts/$LAYOUT.json"
# Mods of your own beyond gh44-omnia: tabbed-changes, when installed, takes the Changes slot here.
# The gallery entry keeps Herdr's changes panel; sync.sh puts it back before recording.
if [ -d "$APP_HOME/mods/tabbed-changes" ]; then
  layout_file="$APP_HOME/layouts/$LAYOUT.json"
  jq --indent 2 'walk(if type == "object" and .id == "changes" and .type == "block" then .content.mod = "tabbed-changes" else . end)' "$layout_file" > "$layout_file.tmp"
  mv "$layout_file.tmp" "$layout_file"
  echo "changes slot: tabbed-changes"
fi
for extra in $EXTRA_LAYOUTS; do place_with_home "$ENTRY/layouts/$extra.json" "$APP_HOME/layouts/$extra.json"; done
herdr-app do layout.switch "{\"name\":\"$LAYOUT\"}" > /dev/null
for former in $FORMER_LAYOUTS; do rm -f "$APP_HOME/layouts/$former.json"; done
echo "layout: $LAYOUT"

# 4. Nothing left in error.
errors=$(herdr-app status | jq -c '.errors')
[ "$errors" = "[]" ] || die "herdr-app status reports errors: $errors"
for file in "$APP_HOME"/*.error "$APP_HOME"/layouts/*.error; do
  [ -e "$file" ] && die "$(basename "$file"): $(cat "$file")"
done
echo "herdr: done"
