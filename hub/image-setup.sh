#!/bin/bash
# C-618: set up the hub's weekly image of itself. Run it ON THE HUB (your password):
#
#   ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/image-setup.sh'          (set up, or bring up to date)
#   ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/image-setup.sh --now'    (and take an image now)
#   ... image-setup.sh --rescan      (pin the receiving machine's host key again: it was rebuilt, or DEST changed)
#
# Installs zstd, makes the hub's own key (/root/.ssh/hearth_image) if there is none, pins the receiving machine's host
# key (/etc/daemons-hearth-image.known_hosts), and installs and starts daemons-hearth-image.timer (Sundays, 03:30, at the
# lowest priority; a missed Sunday runs at the next boot). Then it asks roverbyteseer with the hub's key, and if that key
# is not let in there yet, prints the one line roverbyteseer's ~/.ssh/authorized_keys needs, which lets it run
# hub/image-receive.sh and nothing else. Safe to run again: the key and the pinned host key are kept, and a changed
# image.sh is installed.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "image-setup: run it with sudo" >&2; exit 1; }
NOW=0; RESCAN=0
for a in "$@"; do case "$a" in --now) NOW=1 ;; --rescan) RESCAN=1 ;; *) echo "image-setup: --now, --rescan, or nothing" >&2; exit 64 ;; esac; done
CODE=/opt/daemons-companion
CONF=/etc/daemons-hearth-image.conf
KNOWN=/etc/daemons-hearth-image.known_hosts
command -v zstd >/dev/null || apt-get install -y -q zstd
install -d -m 0700 /root/.ssh
[ -f /root/.ssh/hearth_image ] || ssh-keygen -q -t ed25519 -N "" -C "daemons-hearth image" -f /root/.ssh/hearth_image
[ -f "$CONF" ] || printf 'DEST=roverbyte@roverbyteseer\nKEY=/root/.ssh/hearth_image\nDEV=/dev/mmcblk0\n' > "$CONF"
. "$CONF"; DEST=${DEST:-roverbyte@roverbyteseer}; HOST=${DEST#*@}
# root runs a root-owned copy, never the clone's (the clone belongs to the daemons user: running its copy as root would let
# anything that can write the clone run as root -- deploy.sh keeps the same rule); run this again after image.sh changes
install -o root -g root -m 0755 "$CODE/hub/image.sh" /usr/local/sbin/daemons-hearth-image
install -m 0644 "$CODE/hub/systemd/daemons-hearth-image.service" "$CODE/hub/systemd/daemons-hearth-image.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q --now daemons-hearth-image.timer
systemctl list-timers daemons-hearth-image.timer --no-pager 2>/dev/null | head -2 || true   # head closes the pipe: never let pipefail end the script here
echo

# the receiving machine's host key, pinned for root's batch ssh (until 2026-12-22 every image failed for want of it).
# Taken by ssh-keyscan as this runs, at home or on the tailnet: compare the fingerprint it prints with what the receiving
# machine says for its own (on roverbyteseer: ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub).
if [ ! -s "$KNOWN" ] || [ "$RESCAN" = 1 ]; then
  if ssh-keyscan -t ed25519 -T 10 "$HOST" 2>/dev/null | grep -q ssh-ed25519; then
    ssh-keyscan -t ed25519 -T 10 "$HOST" 2>/dev/null | grep ssh-ed25519 > "$KNOWN.new"
    install -o root -g root -m 0644 "$KNOWN.new" "$KNOWN"; rm -f "$KNOWN.new"
  else
    echo "image-setup: $HOST did not answer ssh-keyscan -- is it on, and is this hub on the tailnet? Run this again." >&2; exit 1
  fi
fi
echo "image-setup: $HOST's host key, pinned: $(ssh-keygen -lf "$KNOWN" | awk '{print $2}')"

# the hub's key, asked as the image will ask it
if out=$(ssh -i /root/.ssh/hearth_image -o BatchMode=yes -o ConnectTimeout=20 -o UserKnownHostsFile="$KNOWN" \
           -o HostKeyAlias="$HOST" -o StrictHostKeyChecking=yes "$DEST" ping 2>&1) && [[ "$out" == pong* ]]; then
  echo "image-setup: $HOST answers for the hub's key; images kept there: $(echo "$out" | tail -n +2 | wc -l)"
else
  echo "$out" | tail -3 >&2
  echo
  echo "image-setup: $HOST did not take the hub's key. Add this line to its ~/.ssh/authorized_keys (and copy hub/image-receive.sh to ~/bin/hearth-image-receive there), then run this again:"
  echo "command=\"\$HOME/bin/hearth-image-receive\",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty $(cat /root/.ssh/hearth_image.pub)"
  exit 1
fi

if [ "$NOW" = 1 ]; then
  systemctl start --no-block daemons-hearth-image.service
  echo "image-setup: an image is being taken now, at the lowest priority (half an hour or more): journalctl -fu daemons-hearth-image"
fi
