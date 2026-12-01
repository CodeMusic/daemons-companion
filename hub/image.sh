#!/bin/bash
# C-618: the hub writes an image of its own card to the household's backup drive, weekly (daemons-hearth-image.timer).
#
#   sudo /usr/local/sbin/daemons-hearth-image      (what the timer runs: image-setup.sh's root-owned copy of this file)
#
# The whole card (/dev/mmcblk0), read with dd, compressed with zstd, streamed over ssh with the hub's own key
# (/root/.ssh/hearth_image) to roverbyteseer, where that key can do nothing but hub/image-receive.sh: it lands as a
# .part and is kept only when the hub says, afterwards, how many bytes it sent. The receiver keeps the newest four.
#
# The image is taken while the hub runs, so it is crash-consistent at best: the system boots from it, but its data
# folder may be mid-write -- the household's data comes back from the vault's backups, not from here.
# Restore (a card of 32 GB or more):  zstd -dc hearth-<date>.img.zst | sudo dd of=/dev/rdiskN bs=4m   (a Mac)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "image: run it with sudo" >&2; exit 1; }
CONF=/etc/daemons-hearth-image.conf
[ -r "$CONF" ] && . "$CONF"
DEST=${DEST:-roverbyte@roverbyteseer}
KEY=${KEY:-/root/.ssh/hearth_image}
DEV=${DEV:-/dev/mmcblk0}
NAME="hearth-$(date +%F).img.zst"
SSH=(ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30 "$DEST")

[ -b "$DEV" ] || { echo "image: no $DEV" >&2; exit 1; }
"${SSH[@]}" "ping" | grep -q '^pong' || { echo "image: $DEST does not answer for the hub's key" >&2; exit 1; }
start=$(date +%s); sync
COUNT=$(mktemp)
dd if="$DEV" bs=4M status=none | zstd -1 -q -c | tee >(wc -c > "$COUNT") | "${SSH[@]}" "put $NAME"
sleep 1; bytes=$(tr -d ' ' < "$COUNT"); rm -f "$COUNT"
"${SSH[@]}" "done $NAME $bytes"
echo "image: $NAME, $((bytes / 1048576)) MB, in $(( ($(date +%s) - start) / 60 )) min"
