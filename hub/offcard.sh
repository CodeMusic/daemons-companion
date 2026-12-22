#!/bin/bash
# C-824: the hub's nightly backups of its store and the save (hub/backup.sh, kept on the card) sent off it, every night
# (daemons-hearth-offcard.timer, after the backup), to roverbyteseer's backup drive -- over the image's own key, which
# there may put images and backups and nothing else (hub/image-receive.sh), with roverbyteseer's host key pinned as the
# image pins it (C-618). Only what roverbyteseer does not hold yet is sent: the first night all of them, each night
# after that night's two. Each lands as a .part and is kept only once roverbyteseer holds every byte; it keeps 14 of each.
#
#   sudo /usr/local/sbin/daemons-hearth-offcard      (what the timer runs: image-setup.sh's root-owned copy of this file)
#
# Restore: copy the newest companion-<date>.sqlite from ROVER_DATA/ARCHIVES/HUB BACKUPS and start the hub from it
# (docs/HUB.md, "Rebuilding the hub from nothing", step 7).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "offcard: run it with sudo" >&2; exit 1; }
CONF=/etc/daemons-hearth-image.conf
[ -r "$CONF" ] && . "$CONF"
DEST=${DEST:-roverbyte@roverbyteseer}
KEY=${KEY:-/root/.ssh/hearth_image}
KNOWN=${KNOWN:-/etc/daemons-hearth-image.known_hosts}
SRC=${SRC:-/var/lib/daemons-companion/backups}
HOST=${DEST#*@}
SSH=(ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30
     -o UserKnownHostsFile="$KNOWN" -o HostKeyAlias="$HOST" -o StrictHostKeyChecking=yes "$DEST")
[ -s "$KNOWN" ] || { echo "offcard: no host key for $HOST in $KNOWN -- run hub/image-setup.sh again (your password)" >&2; exit 1; }
[ -d "$SRC" ] || { echo "offcard: no backups at $SRC" >&2; exit 1; }

# what roverbyteseer holds -- asked again every 30 s for up to 15 minutes, as the image asks; a host key that is not the
# pinned one ends it at once
ERR=$(mktemp); trap 'rm -f "$ERR"' EXIT
held=""; answered=0
for _ in $(seq 1 30); do
  if held=$("${SSH[@]}" blist 2>"$ERR"); then answered=1; break; fi
  if grep -qi "host key" "$ERR"; then
    cat "$ERR" >&2; echo "offcard: $HOST's host key is not the one pinned in $KNOWN -- run hub/image-setup.sh --rescan" >&2; exit 1
  fi
  grep -q "only puts images" "$ERR" && { echo "offcard: $HOST's receiver is older than this: copy hub/image-receive.sh to ~/bin/hearth-image-receive there" >&2; exit 1; }
  sleep 30
done
[ "$answered" = 1 ] || { cat "$ERR" >&2; echo "offcard: $DEST did not answer in 15 minutes" >&2; exit 1; }

sent=0; failed=0
for f in "$SRC"/companion-*.sqlite "$SRC"/save-*.sav; do
  [ -f "$f" ] || continue
  name=$(basename "$f")
  grep -qxF "$name" <<< "$held" && continue
  [ -n "$(find "$f" -mmin -10)" ] && continue          # still being written, perhaps: tomorrow night sends it
  bytes=$(stat -c %s "$f")
  if "${SSH[@]}" "bput $name" < "$f" && "${SSH[@]}" "bdone $name $bytes" >/dev/null; then sent=$((sent + 1))
  else failed=$((failed + 1)); echo "offcard: $name was not kept" >&2; fi
done
echo "offcard: $sent sent; $(grep -c . <<< "$held" || true) held there before$([ "$failed" -gt 0 ] && echo "; $failed not kept")"
[ "$failed" = 0 ]
