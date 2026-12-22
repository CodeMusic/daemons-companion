#!/bin/bash
# C-825: the hub's root filesystem grown to the end of its card -- after the hub moves to a bigger card (a clone of the
# old one, or its image written to the new: docs/HUB.md). Run it ON THE HUB (your password); it reboots, and the root
# filesystem grows as the hub starts again (resize2fs, once, by a one-shot service):
#
#   ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/grow-root.sh'          (grow, then reboot)
#   ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/grow-root.sh --check'  (only say what it would do)
#
# Only the partition table changes, and only the root partition's end: its start, name, type, unique GUID and attribute
# flags are kept (the boot chain finds the root by them), and every other partition is left as it is. First the GPT's
# backup copy moves to the card's real end (a clone carries it at the old card's end), then the root partition is
# written again from the same start to the end. It refuses unless the root partition is the last on the card.
# (phase0.sh did the same for M5's 1 GB image on the first card.)
set -euo pipefail
CHECK=0; DEV=${DEV:-/dev/mmcblk0}; PART=${PART:-5}
for a in "$@"; do case "$a" in --check) CHECK=1 ;; *) echo "grow-root: --check, or nothing" >&2; exit 64 ;; esac; done
[ "$(id -u)" = 0 ] || [ -f "$DEV" ] || { echo "grow-root: run it with sudo" >&2; exit 1; }
SGDISK=$(command -v sgdisk || echo /usr/sbin/sgdisk)

info() { "$SGDISK" -i "$PART" "$DEV" 2>/dev/null; }
field() { info | awk -F': ' -v k="$1" '$1 == k {print $2}'; }
start=$(field "First sector" | awk '{print $1}')
end=$(field "Last sector" | awk '{print $1}')
guid=$(field "Partition unique GUID")
type=$(field "Partition GUID code" | awk '{print $1}')
name=$(info | sed -n "s/^Partition name: '\(.*\)'$/\1/p")
attrs=$(field "Attribute flags")
[[ "$start" =~ ^[0-9]+$ && "$end" =~ ^[0-9]+$ && -n "$guid" && -n "$type" ]] || { echo "grow-root: cannot read partition $PART of $DEV" >&2; exit 1; }
# the root partition must be the last: nothing may lie after it
last=$("$SGDISK" -p "$DEV" 2>/dev/null | awk '/^ +[0-9]+ /{print $1, $3}' | sort -k2 -n | tail -1 | awk '{print $1}')
[ "$last" = "$PART" ] || { echo "grow-root: partition $PART is not the last on $DEV (partition $last is) -- not touching it" >&2; exit 1; }
sectors=$(( $( [ -b "$DEV" ] && blockdev --getsz "$DEV" || echo $(( $(stat -c %s "$DEV") / 512 )) ) ))
newend=$(( sectors - 34 ))                  # the backup GPT takes the card's last 33 sectors
echo "grow-root: $DEV is $(( sectors * 512 / 1000000000 )) GB; partition $PART ('$name') runs $start..$end ($(( (end - start + 1) * 512 / 1000000000 )) GB)"
(( newend - end > 2048 )) || { echo "grow-root: it already reaches the card's end -- nothing to do"; exit 0; }
echo "grow-root: it will run $start..$newend ($(( (newend - start + 1) * 512 / 1000000000 )) GB), keeping GUID $guid, type $type, flags $attrs"
[ "$CHECK" = 1 ] && exit 0

"$SGDISK" -e "$DEV" >/dev/null                               # the backup GPT to the card's real end
"$SGDISK" -d "$PART" "$DEV" >/dev/null
"$SGDISK" -a 1 -n "$PART:$start:$newend" -c "$PART:$name" -t "$PART:$type" -u "$PART:$guid" "$DEV" >/dev/null
"$SGDISK" -A "$PART:=:$attrs" "$DEV" >/dev/null 2>&1 || "$SGDISK" -A "$PART:set:2" "$DEV" >/dev/null   # phase0 set bit 2
# what it became, checked before anything restarts
now_start=$(field "First sector" | awk '{print $1}'); now_end=$(field "Last sector" | awk '{print $1}')
[ "$now_start" = "$start" ] && [ "$now_end" = "$newend" ] && [ "$(field "Partition unique GUID")" = "$guid" ] \
  || { echo "grow-root: the new table is not what was meant -- check it (sgdisk -p $DEV) before rebooting" >&2; info >&2; exit 1; }
echo "grow-root: partition $PART now runs $now_start..$now_end; GUID, type, name and flags kept"
[ -b "$DEV" ] || exit 0                                      # a test on a file stops here

cat > /etc/systemd/system/resizefs.service <<EOF
[Unit]
Description=Grow the root filesystem to its partition (C-825, once)
Wants=systemd-udevd.service systemd-udev-trigger.service
After=systemd-remount-fs.service systemd-udevd.service

[Service]
Type=oneshot
ExecStart=/sbin/resize2fs ${DEV}p${PART}
ExecStartPost=/bin/systemctl disable resizefs.service

[Install]
WantedBy=basic.target
EOF
systemctl enable -q resizefs.service
sync
echo "grow-root: rebooting in 5 s -- the filesystem grows as the hub starts (a minute or two more than usual)"
sleep 5
systemctl reboot
