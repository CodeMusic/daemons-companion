#!/usr/bin/env bash
# C-696: the Android app started at the Retroid Pocket 5's shape, paired with a made-up companion and pressed with a
# gamepad's buttons only; a picture of each step goes in look/. Fails if the app stops, never pairs, or a button does nothing.
#   .github/android-look.sh           (an emulator or a device on adb, daemons.apk beside it, server/ installed)
set -euo pipefail
cd "$(dirname "$0")/.."
APP=com.codemusic.daemonscompanion OUT="$PWD/look"
mkdir -p "$OUT"
(cd server && npx tsx test/scratch_companion.ts "$OUT/../scratch-companion")
(cd server && COMPANION_CONFIG="$OUT/../scratch-companion/config.json" exec npx tsx src/main.ts) > "$OUT/companion.log" 2>&1 &
companion=$!
trap 'kill $companion 2>/dev/null || true; adb logcat -d > "$OUT/logcat.txt" 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -fsS -o /dev/null http://127.0.0.1:4730/api/today && break; sleep 1; done

adb shell wm size 1920x1080; adb shell wm density 420
adb reverse tcp:4730 tcp:4730
adb logcat -G 8M || true; adb logcat -c || true
adb install -r daemons.apk
code="$(curl -fsS -X POST http://127.0.0.1:4730/api/pair/code | python3 -c 'import json,sys; print(json.load(sys.stdin)["code"])')"
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "look: $1"; }
press() { for k in "$@"; do adb shell input gamepad keyevent "$k"; sleep 0.6; done; }
words() { adb exec-out uiautomator dump /dev/tty 2>/dev/null || true; }
alive() { adb shell pidof $APP >/dev/null || { echo "look: the app stopped ($1)" >&2; adb logcat -d -s AndroidRuntime:E ReactNativeJS:E | tail -40 >&2; exit 1; }; }

adb shell am start -W -a android.intent.action.VIEW -d "'daemons://pair?server=http%3A%2F%2F127.0.0.1%3A4730&code=$code'" $APP
for _ in $(seq 40); do sleep 2; alive "at its start"; words | grep -q "TODAY" && break; done
sleep 6; shot 01-today
words | grep -q "TODAY" || { echo "look: it never paired" >&2; exit 1; }
press DPAD_DOWN DPAD_DOWN DPAD_DOWN; shot 02-ring
cmp -s "$OUT/01-today.png" "$OUT/02-ring.png" && { echo "look: the buttons did nothing" >&2; exit 1; }
n=3
for t in game daemon journey library you places aether; do press BUTTON_R1; sleep 3; press DPAD_DOWN; alive "$t"; shot "$(printf %02d $n)-$t"; n=$((n + 1)); done
press BUTTON_START; sleep 1; shot 10-menu
adb shell dumpsys input > "$OUT/input.txt" || true
words > "$OUT/words.xml"; grep -q "HOW TO PLAY" "$OUT/words.xml" || { echo "look: START opened no menu" >&2; exit 1; }
press DPAD_DOWN BUTTON_A; sleep 3; shot 11-settings
press DPAD_DOWN; sleep 1; shot 12-settings-first
press DPAD_DOWN DPAD_DOWN DPAD_DOWN; sleep 1; shot 13-settings-down
press BUTTON_R2; sleep 5; alive "the game"; shot 14-game-title
press BUTTON_R2; sleep 2; alive "back from the game"; shot 15-swapped-back

# C-837: stand-ins for games held (never a real ROM), so GAME has something to list: first it asks which game the one save
# is from, then GAMES lists them, each with its own
adb shell am force-stop $APP
adb root >/dev/null; sleep 3; adb wait-for-device; adb reverse tcp:4730 tcp:4730
held=/data/data/$APP/files/game
adb shell "mkdir -p $held"
for g in content content-testing context; do
  e=CONTENT; [[ $g == context* ]] && e=CONTEXT
  t=false; [[ $g == *-testing ]] && t=true
  adb shell "echo stand-in > $held/$g.gba; echo '{\"edition\":\"$e\",\"release\":\"0.0.0\",\"sha1\":\"$g\",\"from\":\"stand-in\",\"at\":\"\",\"testing\":$t}' > $held/$g.json"
done
adb shell "chown -R \$(stat -c %u:%g /data/data/$APP/files) $held; restorecon -R $held"
adb shell am start -W -n $APP/.MainActivity
sleep 14; alive "started with games"
# a controller joined to the device, as this one is, turns handheld mode on with its first press and does nothing else
# (the Retroid's is built in, so there the first press counts)
press DPAD_DOWN; sleep 2; press BUTTON_R2; sleep 5; alive "the question"; shot 16-which-game
press DPAD_DOWN; sleep 1; shot 17-which-game-second
# CONTENT, the first: the made-up save has a daemon out, and a testing game is refused until everyone is home
press DPAD_UP BUTTON_A; sleep 5; alive "the answer"; shot 18-title-with-games
curl -fsS http://127.0.0.1:4730/api/save/games | tee "$OUT/games.json"; echo
python3 -c 'import json,sys; g=json.load(open(sys.argv[1])); sys.exit(0 if g["placed"] and g["games"] else "look: the answer never reached the companion")' "$OUT/games.json"
for i in 1 2 3 4; do press DPAD_DOWN; shot "19-title-row-$i"; done
press BUTTON_A; sleep 4; alive "GAMES"; shot 20-after-a
echo "look: done"
