#!/bin/sh
# Herdr's hot reload does not follow the symlinks into this repo.
# Check the mods, then switch layouts away and back so they load fresh.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
for dir in "$HERE"/gh44-omnia/mods/*/; do herdr-app check "$APP_HOME/mods/$(basename "$dir")"; done
herdr-app do layout.switch '{"name":"main"}' >/dev/null
herdr-app do layout.switch '{"name":"gh44-omnia"}' >/dev/null
echo "reloaded"
