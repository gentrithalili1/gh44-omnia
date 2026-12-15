#!/usr/bin/env bash
# Renders docs/preview.html to gh44-omnia/preview.png, the Herdr gallery card: a 1600x1000 page at 2x
# (3200x2000), so the screenshots in it keep their own resolution and stay readable.
# Uses Chrome or Edge headless; set BROWSER to point at another Chromium.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$HERE/../gh44-omnia/preview.png"
WIDTH=1600
HEIGHT=1000

for candidate in "${BROWSER:-}" google-chrome chromium chrome msedge \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; do
  [ -n "$candidate" ] || continue
  if command -v "$candidate" > /dev/null 2>&1 || [ -x "$candidate" ]; then browser=$candidate; break; fi
done
[ -n "${browser:-}" ] || { echo "no Chrome or Edge found; set BROWSER" >&2; exit 1; }

page="$HERE/preview.html"
command -v cygpath > /dev/null && page=$(cygpath -w "$page") && out=$(cygpath -w "$OUT") || out=$OUT
"$browser" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
  --virtual-time-budget=5000 --window-size="$WIDTH,$HEIGHT" --screenshot="$out" "file:///$page" > /dev/null 2>&1
echo "rendered $OUT"
