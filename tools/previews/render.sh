#!/bin/bash
# Redraws every module picture on the site. See README.md.
# usage: render.sh [output directory for a trial run]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
work=${PREVIEWS_WORK:-${XDG_CACHE_HOME:-$HOME/.cache}/ii-previews}
for tool in qs node jq magick dbus-run-session iimod; do
  command -v "$tool" > /dev/null || { echo "render.sh: $tool is not installed" >&2; exit 1; }
done

mkdir -p "$work"
pids=()
for locale in zh_TW en_US; do
  { "$here/prepare.sh" "$locale" "$work/$locale" && "$here/session.sh" "$locale" "$work/$locale"; } > "$work/$locale.log" 2>&1 &
  pids+=($!)
done
failed=0
for pid in "${pids[@]}"; do wait "$pid" || failed=1; done
grep -H . "$work"/{zh_TW,en_US}.log | sed "s|^$work/||"
[ "$failed" = 0 ] || exit 1

output=$repo/site/public/previews sizes=$repo/site/src/content/previews.json
if [ $# -gt 0 ]; then mkdir -p "$1"; output=$1 sizes=$1/previews.json; fi
node "$here/pack.mjs" "$work" "$output" "$sizes"
