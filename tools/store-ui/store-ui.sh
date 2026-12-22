#!/bin/bash
# The real Settings window with the Modules page, in its own home, D-Bus and
# compositor. Nothing in the live shell, its config or its modules is touched.
#
#   store-ui.sh new <dir> [locale] [palette]  copy the installed shell into <dir>
#   store-ui.sh sync <dir>                    build iimod, put it and the page in
#   store-ui.sh open <dir>                    (re)start the window on the page
#   store-ui.sh js <dir> '<code>'             run code; the names are in Harness.qml
#   store-ui.sh click <dir> '<text>'          click what shows that text
#   store-ui.sh shot <dir> <file.png>         take a picture of the window
#   store-ui.sh iimod <dir> <args…>           this checkout's iimod inside <dir>
#   store-ui.sh stop <dir>
#
# IIMOD_CATALOG_URL=file://… uses another catalog.
# Needs qs, kwin_wayland, dbus-run-session, magick, node, jq and cargo.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/../.." && pwd)
usage() { sed -n '5,14s/^# *//p' "$0"; exit 2; }
[ $# -ge 2 ] || usage
verb=$1 run=$(realpath -m "$2")
shift 2

home=$run/home
ii=$home/.config/quickshell/ii
config=$home/.config/illogical-impulse
[ "$verb" = new ] || [ -f "$run/locale" ] || { echo "not made by 'store-ui.sh new': $run" >&2; exit 1; }
locale=$(cat "$run/locale" 2>/dev/null || true)
inside=(env -i HOME="$home" USER=demo TERM=dumb LANG="$locale.UTF-8" LC_ALL="$locale.UTF-8"
  XDG_CONFIG_HOME="$home/.config" XDG_CACHE_HOME="$home/.cache" XDG_STATE_HOME="$home/.local/state"
  XDG_DATA_HOME="$home/.local/share" XDG_RUNTIME_DIR="$run/xdg"
  PATH="$run/bin:$home/.local/bin:/usr/bin" DBUS_SYSTEM_BUS_ADDRESS=unix:path=/nonexistent
  IIMOD_NO_QS=1 IIMOD_NO_SYSTEMD=1 IIMOD_CATALOG_URL="${IIMOD_CATALOG_URL:-https://ii.n1cat.xyz/catalog.json}")

call() { "${inside[@]}" timeout 15 qs -p "$ii/settings.qml" ipc --any-display call store_ui "$@"; }

stop() {
  [ -f "$run/session.pid" ] || return 0
  touch "$run/stop"
  for _ in $(seq 50); do [ -f "$run/session.pid" ] || return 0; sleep 0.1; done
  echo "the session in $run did not stop" >&2
  return 1
}

# Runs inside dbus-run-session until <dir>/stop exists or the window closes.
session() {
  trap 'rm -f "$run/session.pid"' EXIT
  echo $$ > "$run/session.pid"
  kwin_wayland --virtual --width 1500 --height 1000 --no-lockscreen --no-global-shortcuts \
    --no-kactivities --socket store-ui > "$run/kwin.log" 2>&1 &
  local kwin=$!
  for _ in $(seq 60); do [ -S "$XDG_RUNTIME_DIR/store-ui" ] && break; sleep 0.1; done
  WAYLAND_DISPLAY=store-ui QT_QPA_PLATFORM=wayland qs -p "$ii/settings.qml" > "$run/qs.log" 2>&1 &
  local qs=$!
  while [ ! -e "$run/stop" ] && kill -0 "$qs" 2>/dev/null; do sleep 0.1; done
  kill "$qs" "$kwin" 2>/dev/null || true
  wait || true
}

case $verb in
  new)
    [ ! -e "$run" ] || { echo "exists: $run" >&2; exit 1; }
    locale=${1:-zh_TW} palette=${2:-dune}
    mkdir -p "$run"/{xdg,bin} "$home"/.config/quickshell "$home"/.local/{bin,share} \
      "$home"/.local/state/quickshell/user/generated "$config"/{modules,translations}
    chmod 700 "$run/xdg"
    echo "$locale" > "$run/locale"
    cp -a ~/.config/quickshell/ii "$ii"
    rm -rf "$ii/mod"
    node "$repo/tools/previews/strip-fences.mjs" "$ii" none
    cp "$repo/tools/previews/palettes/$palette.json" "$home/.local/state/quickshell/user/generated/colors.json"
    : > "$home/.local/state/quickshell/user/first_run.txt"
    magick "$repo/site/public/wallpapers/$palette.webp" "$run/wallpaper.png"
    jq -n --arg locale "$locale" --arg wall "$run/wallpaper.png" \
      '{language: {ui: $locale}, background: {wallpaperPath: $wall}}' > "$config/config.json"
    [ ! -d ~/.local/share/fonts ] || ln -s ~/.local/share/fonts "$home/.local/share/fonts"
    ln -s "$repo/tools/iimod/target/debug/iimod" "$home/.local/bin/iimod"
    for name in hyprctl notify-send systemctl pkexec; do ln -s /usr/bin/true "$run/bin/$name"; done
    ;;
  sync)
    cargo build --manifest-path "$repo/tools/iimod/Cargo.toml"
    # The same generation with other content is refused on purpose; here it is the point.
    rm -rf "$home/.local/share/iimp/host" "$ii/mod/iimp"
    "${inside[@]}" iimod reapply
    ;;
  open)
    stop
    rm -f "$run/stop"
    node "$here/inject.mjs" "$ii"
    setsid "${inside[@]}" dbus-run-session -- bash "$here/store-ui.sh" session "$run" > "$run/session.log" 2>&1 < /dev/null &
    for _ in $(seq 60); do [ "$(call ping 2>/dev/null || true)" = pong ] && break; sleep 0.15; done
    call run 'win.currentPage = win.pages.length - 1; return "open"'
    ;;
  session) session ;;
  js) call run "$1" ;;
  click) call click "$1" ;;
  shot)
    file=$(realpath -m "$1")
    rm -f "$file"
    ground=$(call shot "$file")
    for _ in $(seq 60); do [ -s "$file" ] && break; sleep 0.05; done
    sleep 0.1
    magick "$file" -background "$ground" -flatten "$file"
    ;;
  iimod) "${inside[@]}" iimod "$@" ;;
  stop) stop ;;
  *) usage ;;
esac
