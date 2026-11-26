#!/usr/bin/env bash
# Measures the 3D garden in headless chromium (software WebGL): frame time, draw calls and triangles per
# frame, for each quality setting, at three places. Local development only; the dev server must be running
# (npm run dev -- --port 48731) and seeded (npm run seed:local -- --count 500).
#
# Frame times from software WebGL say little about a real GPU; draw calls and triangles do not depend on
# the machine. Usage: scripts/garden-perf.sh [label]
set -euo pipefail
cd "$(dirname "$0")/.."
LABEL="${1:-garden}"
for Q in low medium high; do
  PRISM_SIZE="${PRISM_SIZE:-1280,900}" node scripts/shot-cdp.mjs "/garden?3d=1&q=$Q" ready:180000 wait:"${SETTLE:-12000}" \
    "eval:'$LABEL $Q overlook ' + JSON.stringify(__garden.stats())" \
    "eval:(()=>{const p=__garden.place(Math.min(__garden.stats().corners, 300)); __garden.view(p.vx,1.65,p.vz,p.x,p.z,-0.03); return 1})()" ready:60000 wait:"${SETTLE:-12000}" \
    "eval:'$LABEL $Q in-a-grove ' + JSON.stringify(__garden.stats())" \
    "eval:(()=>{const p=__garden.place(Math.min(__garden.stats().corners, 300)); __garden.view(p.vx+30,45,p.vz+40,p.x,p.z,-0.5); return 1})()" wait:"${SETTLE:-12000}" \
    "eval:'$LABEL $Q from-above ' + JSON.stringify(__garden.stats())" 2>&1 | grep -E "eval|error" | sed 's/^eval → //'
done
