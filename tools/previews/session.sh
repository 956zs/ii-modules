#!/bin/bash
# Runs the prepared copy offscreen, cut off from the real session, and grabs its frames.
# usage: session.sh <locale> <run directory>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
locale=$1 run=$2 home=$2/home
env -i HOME="$home" USER=demo TERM=dumb TZ="$(cat "$run/tz")" LANG="$locale.UTF-8" LC_ALL="$locale.UTF-8" \
  XDG_CONFIG_HOME="$home/.config" XDG_CACHE_HOME="$home/.cache" XDG_STATE_HOME="$home/.local/state" \
  XDG_DATA_HOME="$home/.local/share" XDG_RUNTIME_DIR="$run/xdg" \
  PATH="$run/bin:$(dirname "$(command -v node)"):/usr/bin" \
  DBUS_SYSTEM_BUS_ADDRESS=unix:path=/nonexistent \
  QT_QPA_PLATFORM="offscreen:configfile=$run/screen.json" \
  FEEDER_HOLD="KeyZ:1.90:press,KeyX:0.35" \
  timeout 150 dbus-run-session -- bash "$here/grab.sh" "$run" "$here/palettes"
