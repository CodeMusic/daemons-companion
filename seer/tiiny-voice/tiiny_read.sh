#!/bin/sh
# C-818: reads how the Tiiny is every 30 s into TIINY_HEALTH_FILE, for the gate (tiiny_health.py).
# Its own service so ssh is started by sh: on a Mac, ssh started by Homebrew's Python is kept off the home network.
# --once reads once and exits.
HERE=$(cd "$(dirname "$0")" && pwd)
HOST=${TIINY_SSH:-tiiny}
OUT=${TIINY_HEALTH_FILE:-$HERE/../out/tiiny-health.txt}
while :; do
  mkdir -p "$(dirname "$OUT")"
  if ssh -o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=5 -o ServerAliveCountMax=2 -- "$HOST" 'sh -s' \
       < "$HERE/tiiny_probe.sh" > "$OUT.tmp" 2> "$OUT.err"; then
    mv "$OUT.tmp" "$OUT"
  else
    echo "$(date '+%Y-%m-%d %H:%M:%S') no reading of the Tiiny: $(tail -n 1 "$OUT.err" | cut -c1-200)"
    rm -f "$OUT.tmp"
  fi
  rm -f "$OUT.err"
  [ "$1" = --once ] && exit 0
  sleep 30
done
