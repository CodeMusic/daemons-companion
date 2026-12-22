#!/bin/bash
# C-618: the hub writes an image of its own card to the household's backup drive, weekly (daemons-hearth-image.timer).
#
#   sudo /usr/local/sbin/daemons-hearth-image           (what the timer runs: image-setup.sh's root-owned copy of this file)
#   sudo /usr/local/sbin/daemons-hearth-image --still   (the companion stopped while the card is read, then started again:
#                                                         a still image, the one to take before moving to a new card)
#
# The whole card (/dev/mmcblk0), read with dd, compressed with zstd, streamed over ssh with the hub's own key
# (/root/.ssh/hearth_image) to roverbyteseer, where that key can do nothing but hub/image-receive.sh: it lands as a
# .part and is kept only when the hub says, afterwards, how many bytes it sent. The receiver keeps the newest four.
# roverbyteseer's host key is pinned in /etc/daemons-hearth-image.known_hosts by image-setup.sh: root's batch ssh can
# accept none, and until 2026-12-22 every Sunday's image failed on it ("Host key verification failed").
#
# Taken while the hub runs, the image is crash-consistent at best: the system boots from it, but its data folder may be
# mid-write -- restore the store from the newest backup after (docs/HUB.md). Taken --still, the store is whole as well.
# Restore (a card at least as large as the hub's: 64 GB since 2026-12-22):
#   zstd -dc hearth-<date>.img.zst | sudo dd of=/dev/rdiskN bs=4m   (a Mac)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "image: run it with sudo" >&2; exit 1; }
STILL=0
for a in "$@"; do case "$a" in --still) STILL=1 ;; *) echo "image: --still, or nothing" >&2; exit 64 ;; esac; done
CONF=/etc/daemons-hearth-image.conf
[ -r "$CONF" ] && . "$CONF"
DEST=${DEST:-roverbyte@roverbyteseer}
KEY=${KEY:-/root/.ssh/hearth_image}
DEV=${DEV:-/dev/mmcblk0}
KNOWN=${KNOWN:-/etc/daemons-hearth-image.known_hosts}
HOST=${DEST#*@}
NAME="hearth-$(date +%F).img.zst"
SSH=(ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30
     -o UserKnownHostsFile="$KNOWN" -o HostKeyAlias="$HOST" -o StrictHostKeyChecking=yes "$DEST")

[ -b "$DEV" ] || { echo "image: no $DEV" >&2; exit 1; }
[ -s "$KNOWN" ] || { echo "image: no host key for $HOST in $KNOWN -- run hub/image-setup.sh again (your password)" >&2; exit 1; }

# roverbyteseer may not answer yet: the hub has just booted and its name does not resolve, or roverbyteseer is asleep or
# restarting (20 Dec 2026, one try and the week was lost). Asked again every 30 s for up to 15 minutes; a host key that
# is not the pinned one ends it at once.
ERR=$(mktemp); trap 'rm -f "$ERR"' EXIT
answered=0
for _ in $(seq 1 30); do
  if out=$("${SSH[@]}" ping 2>"$ERR") && [[ "$out" == pong* ]]; then answered=1; break; fi
  if grep -qi "host key" "$ERR"; then
    cat "$ERR" >&2
    echo "image: $HOST's host key is not the one pinned in $KNOWN -- check it, then run hub/image-setup.sh --rescan" >&2; exit 1
  fi
  sleep 30
done
[ "$answered" = 1 ] || { cat "$ERR" >&2; echo "image: $DEST did not answer for the hub's key in 15 minutes" >&2; exit 1; }

# --still: the companion and its helpers stopped while the card is read, each started again however this ends
stopped=()
if [ "$STILL" = 1 ]; then
  for s in daemons-companion daemons-companion-screen daemons-companion-bridges daemons-companion-lora; do
    systemctl is-active -q "$s" && { systemctl stop "$s"; stopped+=("$s"); }
  done
  trap 'rm -f "$ERR"; for s in "${stopped[@]}"; do systemctl start "$s" || true; done' EXIT
  echo "image: still -- stopped ${stopped[*]:-nothing}; each starts again when the image is done"
fi

start=$(date +%s); sync
COUNT=$(mktemp)
dd if="$DEV" bs=4M status=none | zstd -1 -q -c | tee >(wc -c > "$COUNT") | "${SSH[@]}" "put $NAME"
sleep 1; bytes=$(tr -d ' ' < "$COUNT"); rm -f "$COUNT"
"${SSH[@]}" "done $NAME $bytes"
echo "image: $NAME, $((bytes / 1048576)) MB, in $(( ($(date +%s) - start) / 60 )) min"
