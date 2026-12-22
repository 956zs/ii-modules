#!/bin/bash
# Builds an isolated copy of the installed shell with demo data. The live tree is only read.
# usage: prepare.sh <locale> <run directory>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
locale=$1 run=$2
config=$run/home/.config/illogical-impulse
rm -rf "$run"
mkdir -p "$run"/{home/.cache/quickshell/notifications,home/.local/share,home/.local/state/quickshell/user/generated,xdg,out,demo,bin} "$config"/{modules,translations}
chmod 700 "$run/xdg"

cp -a ~/.config/quickshell/ii "$run/ii"
# Stock files keep only the bar-slot host, the clock and the reply field; the other patches need a
# real session.
node "$here/strip-fences.mjs" "$run/ii" host clock_popup_slim inline_reply
rm -rf "$run/ii/mod/my_widget"
iimod init my_widget --dir "$run/ii/mod" > /dev/null
for id in ${PREVIEWS_SOURCE:-}; do
  target=$run/ii/mod/$id
  rm -rf "$target"
  cp -a "$repo/modules/$id" "$target"
  { echo "module qs.mod.$id"; for file in "$target"/[A-Z]*.qml; do file=$(basename "$file"); echo "${file%.qml} 1.0 $file"; done; } > "$target/qmldir"
done

# A time zone in which the clock reads 14:26 right now.
off=$((866 - ($(date +%s) / 60) % 1440))
[ $off -ge -700 ] || off=$((off + 1440))
[ $off -le 840 ] || off=$((off - 1440))
sign=-; [ $off -ge 0 ] || sign=+
printf 'DMO%s%02d:%02d' "$sign" $((${off#-} / 60)) $((${off#-} % 60)) > "$run/tz"

node "$here/demo-data.mjs" "$run/demo" "$config" "$off" "$locale"
node "$here/tweak.mjs" "$run/ii" "$here/harness" "$run/demo"
cp "$run/demo/osu-state.json" "$run/xdg/"
jq -n --arg locale "$locale" '{
  language: {ui: $locale},
  time: {format: "hh:mm", dateFormat: "ddd, dd/MM"},
  bar: {cornerStyle: 1, weather: {enable: false}, utilButtons: {showScreenRecord: false}},
  iimp: {
    enabledBar: ["aula_keys", "battery_trend", "memory_center", "my_widget", "network_traffic", "osu_indicator", "screentime"],
    enabledWindow: [], barPagesJson: "{}", barPlacementsJson: "{}", barOrderJson: "[]"
  }
}' > "$config/config.json"
cp ~/.config/illogical-impulse/translations/{zh_TW,en_US}.json "$config/translations/" 2> /dev/null || true
for id in ${PREVIEWS_SOURCE:-}; do
  words=$repo/modules/$id/translations/$locale.json merged=$config/translations/$locale.json
  [ -f "$words" ] || continue
  [ -f "$merged" ] || echo '{}' > "$merged"
  jq -s '.[0] + .[1]' "$merged" "$words" > "$run/merged.json" && mv "$run/merged.json" "$merged"
done
ln -s ~/.local/share/fonts "$run/home/.local/share/fonts"
[ ! -d ~/.config/fontconfig ] || ln -s ~/.config/fontconfig "$run/home/.config/fontconfig"

# Commands the shell calls: a few answer with demo values, the rest do nothing.
cp "$here"/bin/* "$run/bin/"
ln -s "$repo/modules/aula_keys/tests/feeder.sh" "$run/bin/aulactl"
for name in bluetoothctl brightnessctl cava cliphist ddcutil easyeffects hyprctl hyprsunset loginctl notify-send pactl playerctl ss systemctl upower wl-paste; do
  ln -s /usr/bin/true "$run/bin/$name"
done
printf '#!/bin/sh\nexec sleep 600\n' > "$run/bin/nethogs"
chmod +x "$run/bin/nethogs"
echo '{"screens":[{"name":"DP-1","x":0,"y":0,"width":2560,"height":1440,"logicalDpi":96,"logicalBaseDpi":96,"dpr":1}]}' > "$run/screen.json"
