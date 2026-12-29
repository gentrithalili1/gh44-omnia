#!/usr/bin/env bash
# Undoes install.sh: switches to Herdr's main layout and removes the gh44-omnia and gh44-desk
# layouts, the mods, Desk's key sections and the gh44 themes. Keys and settings go back to the
# newest .bak file install.sh kept, or to Herdr's defaults. The Herdr app must be open.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The gallery entry: the layout, keys and mods, laid out like ~/.config/herdr-app.
ENTRY="$HERE/gh44-omnia"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
LAYOUT=gh44-omnia
# Omnia Desk, the second layout (also what desk-try.sh links from a worktree).
DESK_LAYOUT=gh44-desk
FORMER_LAYOUTS="gh44-herdr"
FALLBACK_LAYOUT=main

die() { echo "herdr: $*" >&2; exit 1; }

command -v herdr-app > /dev/null || die "herdr-app is not on PATH"
herdr-app status > /dev/null 2>&1 || die "open the Herdr app first"

# 1. Show Herdr's own layout, then remove ours.
herdr-app do layout.switch "{\"name\":\"$FALLBACK_LAYOUT\"}" > /dev/null
rm -f "$APP_HOME/layouts/$LAYOUT.json" "$APP_HOME/layouts/$DESK_LAYOUT.json" "$APP_HOME/.desk-try-previous"
for former in $FORMER_LAYOUTS; do rm -f "$APP_HOME/layouts/$former.json"; done
echo "layout: $FALLBACK_LAYOUT"

# 2. Mods: own ones only when they still link into a gh44-omnia checkout (this one, or the worktree
# desk-try.sh linked gh44-desk from), then the old gh44-files.
for mod in "$ENTRY"/mods/*/; do
  mod="${mod%/}" name=$(basename "$mod") target="$APP_HOME/mods/$name"
  [ -L "$target" ] || continue
  case "$(readlink "$target")" in "$mod" | */gh44-omnia/mods/"$name") rm "$target" ;; esac
done
rm -rf "$APP_HOME/mods/gh44-files"
echo "mods: removed"
SKILLS_HOME="${CLAUDE_SKILLS_HOME:-$HOME/.claude/skills}"
# The lead skill earlier versions installed, when ours.
for former in gh44-make-lead make-lead; do
  target="$SKILLS_HOME/$former"
  if [ -L "$target" ]; then case "$(readlink "$target")" in */gh44-omnia/skills/*) rm "$target" ;; esac
  elif [ -e "$target/.gh44-omnia" ]; then rm -rf "$target"
  fi
done
echo "skills: removed"
BIN_HOME="${OMNIA_BIN_HOME:-$HOME/.local/bin}"
for command in "$BIN_HOME"/omnia-*; do
  [ -L "$command" ] || continue
  case "$(readlink "$command")" in "$ENTRY"/bin/* | */gh44-omnia/bin/*) rm "$command" ;; esac
done
rm -rf "${OMNIA_SHARE_HOME:-$HOME/.local/share/gh44-omnia}"
echo "commands: removed"
# Omnia's SessionStart hook in Claude's settings, then the rule earlier versions put in ~/.claude/rules.
SETTINGS="${CLAUDE_SETTINGS_FILE:-$HOME/.claude/settings.json}"
OURS='(.command // "") | test("(^|/)omnia-rules\"?$")'
if [ -f "$SETTINGS" ] && [ ! -L "$SETTINGS" ] && jq -e "[.hooks.SessionStart[]?.hooks[]? | select($OURS)] | length > 0" "$SETTINGS" > /dev/null 2>&1; then
  cp "$SETTINGS" "$SETTINGS.bak-$(date +%Y%m%d-%H%M%S)"
  tmp=$(mktemp)
  jq --indent 2 ".hooks.SessionStart |= (map(.hooks |= map(select($OURS | not))) | map(select(.hooks | length > 0)))
    | if .hooks.SessionStart == [] then del(.hooks.SessionStart) else . end" "$SETTINGS" > "$tmp" && mv "$tmp" "$SETTINGS"
fi
RULES_HOME="${CLAUDE_RULES_HOME:-$HOME/.claude/rules}"
for target in "$RULES_HOME"/omnia-*.md; do
  if [ -L "$target" ]; then case "$(readlink "$target")" in */gh44-omnia/rules/*) rm "$target" ;; esac
  elif grep -qs "^# Omnia" "$target"; then rm "$target"
  fi
done
echo "rules: removed"
# Omnia's Claude Code mods and their folder marketplace.
if command -v claude > /dev/null 2>&1; then
  claude plugin uninstall gh44-agent-session@gh44-omnia > /dev/null 2>&1 || true
  claude plugin uninstall gh44-agent-mail@gh44-omnia > /dev/null 2>&1 || true
  claude plugin uninstall gh44-conversation@gh44-omnia > /dev/null 2>&1 || true
  claude plugin marketplace remove gh44-omnia > /dev/null 2>&1 || true
  echo "Claude mods: removed"
fi

# 3. Keys and settings: the copy from before Omnia (.bak-pre-omnia, else the oldest .bak-<stamp>
# from an older setup), or none for Herdr's defaults. Later backups are Omnia's own copies.
for name in keys.json settings.json; do
  backup="$APP_HOME/$name.bak-pre-omnia"
  [ -e "$backup" ] || backup=$(ls -d "$APP_HOME/$name".bak-[0-9]* 2> /dev/null | sort | head -1 || true)
  if [ -n "$backup" ]; then
    mv "$backup" "$APP_HOME/$name"
    echo "$name: restored $(basename "$backup")"
  else
    rm -f "$APP_HOME/$name"
    echo "$name: Herdr defaults"
  fi
done

# Desk's key sections, also when the restored copy was made after desk-try.sh merged them.
KEYS="$APP_HOME/keys.json"
DESK_SECTIONS='del(.["layout:gh44-desk"], .["mod:gh44-desk"])'
if [ -f "$KEYS" ] && jq -e 'has("layout:gh44-desk") or has("mod:gh44-desk")' "$KEYS" > /dev/null 2>&1; then
  tmp=$(mktemp)
  jq --indent 2 "$DESK_SECTIONS" "$KEYS" > "$tmp" && mv "$tmp" "$KEYS"
  echo "keys.json: Desk's sections removed"
fi

# 4. Themes.
rm -f "$APP_HOME/themes/gh44-dark.json" "$APP_HOME/themes/gh44-light.json"
echo "herdr: uninstalled"
