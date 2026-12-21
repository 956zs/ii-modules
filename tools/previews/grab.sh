#!/bin/bash
# Started by session.sh: opens every frame, then saves each one in each palette at 2x.
set -u
run=$1 palettes=$2 out=$1/out
frames="clock pill-aula_keys pill-battery_trend pill-memory_center pill-my_widget pill-network_traffic pill-osu_indicator pill-screentime
  TrafficPopup MemPopup ScreentimePopup BatteryPopup OsuPopup overlay-aula
  popup-reply panel-memory panel-battery panel-screentime panel-discord page-animation_tuner"
harness() { timeout 10 qs -p "$run/ii" ipc call harness "$@" 2>> "$out/ipc.err"; }

qs -p "$run/ii" > "$out/qs.log" 2>&1 &
shell=$!
trap 'kill $shell 2> /dev/null' EXIT
for _ in $(seq 1 60); do [ "$(harness ping)" = pong ] && break; sleep 0.3; done
[ "$(harness ping)" = pong ] || { echo "the shell did not start, see $out/qs.log"; exit 1; }
sleep 2
harness traffic "$(cat "$run/demo/traffic.json")" > /dev/null
for id in screentime battery_trend aula_keys discord_notifs; do harness main "$id" > /dev/null; done
harness page animation_tuner > /dev/null
# A real notification over the private bus, so the module decides by itself to show its field.
say() { jq -r ".$1" "$run/demo/reply.json"; }
gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
  --method org.freedesktop.Notifications.Notify "KDE Connect" 0 "" "$(say from)" "$(say body)" \
  "['inline-reply', '$(say action)']" "{'x-kde-reply-placeholder-text': <'$(say hint)'>}" 60000 > /dev/null
sleep 1
echo "reply: $(harness reply "$(say typed)")"
harness press memory_center > /dev/null
sleep 4
harness tune > /dev/null
sleep 1

failed=0
for palette in dune tea ice tulip; do
  mkdir -p "$out/$palette"
  cp "$palettes/$palette.json" "$run/home/.local/state/quickshell/user/generated/colors.json"
  sleep 0.4; harness theme > /dev/null; sleep 1; harness repaint > /dev/null; sleep 0.5
  for frame in $frames; do
    result=$(harness snap "$frame" "$out/$palette/$frame.png" 2)
    [ "$result" = ok ] || { echo "$palette $frame: ${result:-no answer}"; failed=1; }
  done
  sleep 1.5 # grabs are saved after the call returns
done
echo "$(find "$out" -name '*.png' | wc -l) frames"
exit $failed
