#!/usr/bin/env bash
# Start the companion: its server, then its app.
#
#   ./bindCompanion.sh                the server, then the app as a site in your browser (web is the default)
#   ./bindCompanion.sh ios            the server, then the app in the iOS Simulator (needs Xcode)
#   ./bindCompanion.sh android        the server, then the app in an Android emulator (needs Android Studio)
#   ./bindCompanion.sh server         only the server, in this terminal
#   ./bindCompanion.sh app [web|ios|android]
#                                     only the app, against a server you started yourself
#   ./bindCompanion.sh test           the server's type check and its tests
#   ./bindCompanion.sh always         keep the server running: started at login, restarted if it stops, and the Mac
#                                     kept awake while on power -- so the phone reaches it from anywhere (C-87)
#   ./bindCompanion.sh never          stop doing that
#   ./bindCompanion.sh phone          build the app for your iPhone (plugged in or on the same Wi-Fi) and install it
#                                     (needs Xcode and about 5 GB free; it installs once the phone is unlocked)
#   ./bindCompanion.sh retroid [branch]
#                                     put the newest Android build GitHub made (of main, or of a branch) on the Retroid
#                                     Pocket 5, or any Android device, plugged in with USB debugging on (C-696)
#   ./bindCompanion.sh --help
#
# ONE TERMINAL. The server runs in the background and writes to .logs/server.log; the app runs in the foreground,
# so Expo's own keys work from here: w opens the site, i the iOS Simulator, a the Android emulator, r reloads. So a
# session started as web can reach the others without starting again. Ctrl-C stops the app AND the server.
#
# If a server is already answering on the port, it is used rather than a second one started -- and left running
# when you stop, since this script did not start it.
#
# The DAEMONS family has a script of nearly this name: DAEMONS' bindDaemons.sh builds and runs the game. This one
# runs what you carry beside it.
#
# Node 24 (.nvmrc). If the node on your PATH is another version and Homebrew's node@24 is installed, it is used.
# On Linux -- the hub, a 32-bit ARM board with no Node 24 (C-168, docs/HUB.md) -- Node 22.13 or later, and /opt/node22
# first when it is there; `server` runs as one process (no watcher), and `always`/`never` are the hub's systemd unit.
# The server reads no save until server/config.json names one (a COPY, never the save the game is using), and
# calls no model until its AI is switched on -- see server/config.example.json.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PORT=4730
LOGS="$HERE/.logs"
SERVER_LOG="$LOGS/server.log"

usage() { awk 'NR >= 2 { if ($0 == "#" && ++blank == 2) exit; print }' "$0" | sed 's/^# \{0,1\}//'; }   # the header's title and its list of commands, all of them

mode=web target=web
case "${1:-web}" in
  web|ios|android) mode=both target="${1:-web}" ;;
  server)          mode=server ;;
  app)             mode=app target="${2:-web}" ;;
  test)            mode=test ;;
  phone)           mode=phone ;;
  retroid)         mode=retroid ;;
  always|never)    mode="$1" ;;
  -h|--help|help)  usage; exit 0 ;;
  *) echo "bindCompanion: unknown '$1' (try --help)" >&2; exit 64 ;;
esac
case "$target" in web|ios|android) ;; *) echo "bindCompanion: the app runs as web, ios or android, not '$target'" >&2; exit 64 ;; esac

# -- retroid: the Android app GitHub built, installed over USB (C-696) ---------------------------------------------------
if [[ $mode == retroid ]]; then
  for tool in gh adb; do command -v "$tool" >/dev/null || { echo "bindCompanion: needs $tool (brew install ${tool/adb/android-platform-tools})" >&2; exit 1; }; done
  branch="${2:-main}"
  device="$(adb devices | awk 'NR > 1 && $2 == "device" && !d { d = $1 } END { print d }')"
  [[ -n "$device" ]] || { echo "bindCompanion: no Android device found. On it: Settings, About, tap Build number seven times; then Developer options, USB debugging; plug it in and allow this computer." >&2; exit 1; }
  repo="$(git -C "$HERE" remote get-url origin | sed -E 's#^.*github\.com[:/]##; s#\.git$##')"
  run="$(gh run list -R "$repo" --workflow android.yml --branch "$branch" --limit 20 --json databaseId,conclusion,headSha -q '[.[] | select(.conclusion == "success")][0] | "\(.databaseId) \(.headSha[0:7])"')"
  [[ "$run" == [0-9]* ]] || { echo "bindCompanion: GitHub has no finished Android build of $branch" >&2; exit 1; }
  at="$(mktemp -d)"; trap 'rm -rf "$at"' EXIT
  echo "bindCompanion: fetching the Android build of $branch, ${run#* }"
  gh run download "${run%% *}" -R "$repo" -n daemons-android -D "$at"
  adb -s "$device" install -r "$at/daemons.apk"
  echo "bindCompanion: installed. Open DAEMONS on it and pair it (the site: SETTINGS, PAIR A PHONE)."
  exit 0
fi

# -- Node 24 (Linux: 22.13 or later) ---------------------------------------------------------------------------------
LINUX=""; [[ $(uname -s) == Linux ]] && LINUX=1
if [[ -n $LINUX ]]; then
  # node:sqlite needs no flag from 22.13; the hub's Node is Node 22's armv7l build in /opt/node22 (hub/phase1.sh)
  [[ -x /opt/node22/bin/node ]] && PATH="/opt/node22/bin:$PATH"
  ver="$(node -v 2>/dev/null | sed 's/^v//' || true)"
  major="${ver%%.*}" minor="${ver#*.}"; minor="${minor%%.*}"
  if [[ -z "$ver" ]] || (( major < 22 || (major == 22 && minor < 13) )); then
    echo "bindCompanion: needs Node 22.13 or later (found ${ver:-none}). On the hub it is /opt/node22 (hub/phase1.sh)." >&2
    exit 1
  fi
fi
want="$(tr -d '[:space:]v' < "$HERE/.nvmrc")"
have="$(node -v 2>/dev/null | sed 's/^v//; s/\..*//' || true)"
[[ -n $LINUX ]] && want="$have"
if [[ "$have" != "$want" ]]; then
  for brew in /opt/homebrew/opt/node@"$want"/bin /usr/local/opt/node@"$want"/bin; do
    if [[ -x "$brew/node" ]]; then PATH="$brew:$PATH"; have="$want"; break; fi
  done
fi
if [[ "$have" != "$want" ]]; then
  echo "bindCompanion: needs Node $want (found ${have:-none}). Install it (brew install node@$want, or nvm use)." >&2
  exit 1
fi

if [[ -n $LINUX && ( $mode == always || $mode == never ) ]]; then
  echo "bindCompanion: '$mode' is a Mac login agent. On Linux the server is kept running by a systemd unit (C-168" >&2
  echo "               Phase 2, docs/HUB.md), not by this script." >&2
  exit 64
fi

# -- dependencies, once ----------------------------------------------------------------------------------------------
need_install() { [[ ! -d "$HERE/$1/node_modules" ]]; }
for part in server app; do
  if [[ $mode == test && $part == app ]]; then continue; fi
  if [[ $mode == server && $part == app ]]; then continue; fi
  if [[ $mode == app && $part == server ]]; then continue; fi
  if need_install "$part"; then
    echo "bindCompanion: installing $part/ (first run)"
    (cd "$HERE/$part" && npm install --no-fund --no-audit)
  fi
done

answering() { curl -fsS -o /dev/null --max-time 1 "http://127.0.0.1:$PORT/api/today" 2>/dev/null; }
# C-168: once the hub is the companion's server (.hub: SERVER_ON_HUB=1), this computer never starts a second one --
# it would bring an old store back and split the phones between two. Through a tunnel the hub answers here instead.
hub_is_server() { [[ $(uname -s) != Linux && -f "$HERE/.hub" ]] && grep -q '^SERVER_ON_HUB=1' "$HERE/.hub"; }
refuse_for_hub() {
  local hub; hub="$(sed -n 's/^HUB=//p' "$HERE/.hub" | head -1)"
  echo "$1: the companion's server is the hub's now, so none is started here. Reach it first, in another terminal:" >&2
  echo "      ssh -N -L $PORT:127.0.0.1:$PORT ${hub:-debian@<the hub>}      -- then run this again." >&2
  exit 1
}


# -- phone: the app, built for a real iPhone and installed (C-27) -------------------------------------------------------
# The native project is generated from app.json (expo prebuild) and is not committed. Signed by the team in app.json
# (automatic signing registers the bundle id); a Release build carries its own JavaScript, so it runs without this Mac.
if [[ $mode == phone ]]; then
  export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8          # CocoaPods fails on a non-UTF-8 locale
  # Expo's precompiled modules are built by one Swift and refused by the next: Xcode 27.1 (Swift 6.4) could not load
  # ExpoModulesCore built with 6.3.1 (2026-10-16). From source they build with whatever Xcode is here.
  export EXPO_USE_PRECOMPILED_MODULES=0
  cd "$HERE/app"
  [[ -d node_modules ]] || npm install --no-fund --no-audit
  # Swift 6.4 (Xcode 27.1) writes `extension __ObjC::expo` in a .swiftinterface where 6.3 wrote `__ObjC.expo`, and
  # expo-modules-jsi's build-xcframework.sh strips only the dotted form -- the block left behind fails every importer
  # ("cannot find type '__ObjC::expo'"; expo/expo#50272, not in 57.x). Strip both, and rebuild its xcframework once.
  # Nothing to do once Expo's own script does it.
  jsi=node_modules/expo-modules-jsi/apple/scripts/build-xcframework.sh
  if [[ -f $jsi ]] && python3 - "$jsi" <<'PY'
import sys
p = sys.argv[1]; s = open(p).read()
old, new = r"/^extension __ObjC\./,/^}/d", r"/^extension __ObjC[.:]/,/^}/d"
if old not in s: sys.exit(1)                      # already patched, or Expo's script changed
open(p, "w").write(s.replace(old, new))
PY
  then
    rm -rf node_modules/expo-modules-jsi/apple/Products
    echo "bindCompanion: patched expo-modules-jsi for Swift 6.4 (__ObjC::); its xcframework is rebuilt"
  fi
  # Generate the native project again whenever app.json or the dependencies changed since it was made: a plugin added
  # later (C-55's Bluetooth permission) otherwise never reaches it, and iOS closes an app that touches Bluetooth
  # without its permission line -- the user's first PAIR crashed on exactly that.
  # And whenever a file is added to or removed from targets/ (the widget's): the project lists each by name, so a new one
  # (T-425's Instruments.swift) was never compiled and the build failed on it.
  targets_now="$(cd targets 2>/dev/null && find . -type f | sort)"
  if [[ ! -d ios || app.json -nt ios/.prebuilt || package.json -nt ios/.prebuilt || "$targets_now" != "$(cat ios/.prebuilt-targets 2>/dev/null)" ]]; then
    CI=1 npx expo prebuild --platform ios --no-install
    touch ios/.prebuilt
    printf '%s' "$targets_now" > ios/.prebuilt-targets
  fi
  (cd ios && pod install)
  # COMPANION_DEVICE (a name or a UDID, as `xcrun devicectl list devices` shows it) chooses which iPhone or iPad gets the
  # app -- the user's mom's iPad beside their own iPhone (2026-10-24); without it, the first one paired and available
  want="${COMPANION_DEVICE:-}"
  phone_id="$(xcrun devicectl list devices 2>/dev/null | awk -v want="$want" '/available \(paired\)|connected/ && $0 !~ /simulated/ && (want == "" || index($0, want)) { for (i=1;i<=NF;i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$/) { print $i; exit } }' || true)"   # awk stops reading at the first phone: under pipefail that SIGPIPE (141) would end the script
  [[ -n "$phone_id" ]] || { echo "bindCompanion: no ${want:+"$want, "}iPhone or iPad found -- plug it in (and trust this Mac), or put it on the same Wi-Fi with developer mode on." >&2; exit 1; }
  # a device named is built for itself, and registered with the team if it is new to it (its first install)
  destination="generic/platform=iOS"; register=()
  if [[ -n "$want" ]]; then destination="id=$phone_id"; register=(-allowProvisioningDeviceRegistration); fi
  team="$(python3 -c "import json; print(json.load(open('app.json'))['expo']['ios']['appleTeamId'])")"
  # C-91: a build anyone can read -- the commit it was made from and when (SETTINGS shows it, and whether the app has
  # changed since), and the commit count as iOS's own build number, where every build used to say 1
  export EXPO_PUBLIC_BUILD="$(git -C "$HERE" rev-parse --short HEAD) $(date '+%Y-%m-%d %H:%M')"
  plutil -replace CFBundleVersion -string "$(git -C "$HERE" rev-list --count HEAD)" ios/DAEMONScompanion/Info.plist
  echo "bindCompanion: building for $phone_id (team $team), build $EXPO_PUBLIC_BUILD"
  xcodebuild -workspace ios/DAEMONScompanion.xcworkspace -scheme DAEMONScompanion -configuration Release \
    -destination "$destination" -derivedDataPath ios/build -allowProvisioningUpdates ${register[@]+"${register[@]}"} \
    DEVELOPMENT_TEAM="$team" CODE_SIGN_STYLE=Automatic build | grep -E "error:|BUILD (SUCCEEDED|FAILED)"
  # built for any iPhone, so a locked phone does not stop the build; installing needs it unlocked
  until xcrun devicectl device install app --device "$phone_id" ios/build/Build/Products/Release-iphoneos/DAEMONScompanion.app; do
    echo "bindCompanion: unlock the iPhone to install -- trying again in 10 seconds (Ctrl-C to stop)"; sleep 10
  done
  echo "bindCompanion: installed. Open DAEMONS companion on the phone and pair it (the site: SETTINGS, PAIR A PHONE)."
  exit 0
fi

# -- always / never (C-87): the server as a login agent ------------------------------------------------------------------
# Away from home the phone reaches the companion through the relay, but only while the server runs and the Mac is
# awake. This makes both true: launchd starts it at login and again if it stops, and caffeinate -s keeps the Mac from
# sleeping while it is on power (on battery it sleeps as usual). The server's log goes to .logs/server-always.log.
AGENT="$HOME/Library/LaunchAgents/ca.codemusic.daemons-companion.plist"
if [[ $mode == always ]]; then
  hub_is_server && refuse_for_hub bindCompanion
  mkdir -p "$LOGS" "$(dirname "$AGENT")"
  cat > "$AGENT" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>ca.codemusic.daemons-companion</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string><string>-s</string>
    <string>/bin/bash</string><string>$HERE/bindCompanion.sh</string><string>server</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$LOGS/server-always.log</string>
  <key>StandardErrorPath</key><string>$LOGS/server-always.log</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
</dict>
</plist>
PLIST
  launchctl bootout "gui/$(id -u)" "$AGENT" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$AGENT"
  echo "bindCompanion: the server now runs whenever you are logged in, and keeps the Mac awake on power."
  echo "               If a server was already running in a terminal, stop that one: this takes over within 30 seconds."
  echo "               Log: .logs/server-always.log   Undo: ./bindCompanion.sh never"
  exit 0
fi
if [[ $mode == never ]]; then
  launchctl bootout "gui/$(id -u)" "$AGENT" 2>/dev/null || true
  rm -f "$AGENT"
  echo "bindCompanion: the server no longer starts by itself. Start it with ./bindCompanion.sh when you want it."
  exit 0
fi

# -- test -------------------------------------------------------------------------------------------------------------
if [[ $mode == test ]]; then
  cd "$HERE/server"
  npm run --silent typecheck
  # one slow core: the hub's whole suite takes about five minutes, and some tests take longer than vitest's 5 s alone
  [[ -n $LINUX ]] && exec npm test -- --maxWorkers=1 --testTimeout=120000 --hookTimeout=120000
  exec npm test
fi

# -- server only, in the foreground -------------------------------------------------------------------------------------
if [[ $mode == server ]]; then
  if answering; then echo "bindCompanion: a server is already answering on port $PORT." >&2; exit 1; fi
  hub_is_server && refuse_for_hub bindCompanion
  [[ -f "$HERE/server/config.json" ]] || echo "bindCompanion: no server/config.json -- running on defaults (no save read, AI off)."
  cd "$HERE/server"
  # Linux: one process, as the hub runs it (npm, tsx's watcher and the server would be three Node heaps: 65 MB is one)
  [[ -n $LINUX ]] && exec node --disable-warning=ExperimentalWarning --import tsx src/main.ts
  exec npm run --silent dev          # tsx watch: restarts itself when a source file changes
fi

# -- the server in the background, unless one is already up ------------------------------------------------------------
server_pid=""
stop_server() {
  if [[ -n "$server_pid" ]] && kill -0 "$server_pid" 2>/dev/null; then
    pkill -TERM -P "$server_pid" 2>/dev/null || true
    kill -TERM "$server_pid" 2>/dev/null || true
    echo "bindCompanion: server stopped."
  fi
  server_pid=""
}

if [[ $mode == both ]]; then
  if answering; then
    echo "bindCompanion: using the server already on port $PORT (it keeps running after this)."
  else
    hub_is_server && refuse_for_hub bindCompanion
    mkdir -p "$LOGS"
    [[ -f "$HERE/server/config.json" ]] || echo "bindCompanion: no server/config.json -- running on defaults (no save read, AI off)."
    (cd "$HERE/server" && exec npx tsx watch src/main.ts) >"$SERVER_LOG" 2>&1 &
    server_pid=$!
    trap stop_server EXIT
    trap 'stop_server; exit 130' INT TERM
    for _ in $(seq 1 60); do
      answering && break
      if ! kill -0 "$server_pid" 2>/dev/null; then
        echo "bindCompanion: the server stopped while starting. Its log:" >&2
        tail -n 20 "$SERVER_LOG" >&2
        exit 1
      fi
      sleep 0.25
    done
    answering || { echo "bindCompanion: the server did not answer in 15s -- see $SERVER_LOG" >&2; exit 1; }
    echo "bindCompanion: server on http://127.0.0.1:$PORT   (log: tail -f .logs/server.log)"
  fi
elif ! answering; then
  echo "bindCompanion: no server on port $PORT -- the app will show it cannot reach one. Start it: ./bindCompanion.sh server"
fi

# -- the app, in the foreground -----------------------------------------------------------------------------------------
# An Android emulator reaches this Mac at 10.0.2.2, not 127.0.0.1; the site and the iOS Simulator share its network.
if [[ $target == android ]]; then host=10.0.2.2; else host=127.0.0.1; fi
export EXPO_PUBLIC_DAEMONS_SERVER="http://$host:$PORT"
cd "$HERE/app"
echo "bindCompanion: the app ($target) -- keys: w site, i iOS, a Android, r reload, Ctrl-C stops everything"
npx expo start "--$target"
