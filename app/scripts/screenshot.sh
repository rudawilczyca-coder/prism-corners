#!/usr/bin/env bash
# Headless screenshot of a local page (default: the 3D garden), using snap chromium with software WebGL.
# Usage: scripts/screenshot.sh [url-path] [output.png] [width,height]
# The dev server must be running: npm run dev -- --port 48731
set -euo pipefail
BASE="${PRISM_BASE:-http://127.0.0.1:48731}"
PATH_="${1:-/garden?3d=1}"
OUT="${2:-screenshots/garden.png}"
SIZE="${3:-1280,900}"
# Snap chromium cannot write outside its own area or into hidden folders, so shoot there and copy.
WORK="$HOME/snap/chromium/common/prism-shot"
mkdir -p "$WORK" "$(dirname "$OUT")"
# A fresh profile every time: a kept one serves yesterday's JS from its cache after a rebuild.
rm -rf "$WORK/profile" "$WORK/shot.png"
(cd "$WORK" && timeout 120 chromium --headless=new --no-sandbox --use-gl=angle --use-angle=swiftshader \
  --enable-unsafe-swiftshader --ignore-gpu-blocklist --hide-scrollbars --window-size="$SIZE" \
  --virtual-time-budget=9000 --user-data-dir="$WORK/profile" --screenshot="$WORK/shot.png" "$BASE$PATH_" 2>&1 \
  | grep -v 'update.go' || true)
cp "$WORK/shot.png" "$OUT"
echo "saved $OUT"
