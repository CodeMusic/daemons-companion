#!/bin/bash
# C-618: set up the hub's weekly image of itself. Run it ON THE HUB, once (your password):
#
#   ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/image-setup.sh'
#
# Installs zstd, makes the hub's own key (/root/.ssh/hearth_image) if there is none, and installs and starts
# daemons-hearth-image.timer (Sundays, 03:30, at the lowest priority; a missed Sunday runs at the next boot). Then it
# prints the one line roverbyteseer's ~/.ssh/authorized_keys needs, which lets that key run hub/image-receive.sh and
# nothing else. Safe to run again: the key is kept, and a changed image.sh is installed.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "image-setup: run it with sudo" >&2; exit 1; }
CODE=/opt/daemons-companion
command -v zstd >/dev/null || apt-get install -y -q zstd
install -d -m 0700 /root/.ssh
[ -f /root/.ssh/hearth_image ] || ssh-keygen -q -t ed25519 -N "" -C "daemons-hearth image" -f /root/.ssh/hearth_image
[ -f /etc/daemons-hearth-image.conf ] || printf 'DEST=roverbyte@roverbyteseer\nKEY=/root/.ssh/hearth_image\nDEV=/dev/mmcblk0\n' > /etc/daemons-hearth-image.conf
# root runs a root-owned copy, never the clone's (the clone belongs to the daemons user: running its copy as root would let
# anything that can write the clone run as root -- deploy.sh keeps the same rule); run this again after image.sh changes
install -o root -g root -m 0755 "$CODE/hub/image.sh" /usr/local/sbin/daemons-hearth-image
install -m 0644 "$CODE/hub/systemd/daemons-hearth-image.service" "$CODE/hub/systemd/daemons-hearth-image.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q --now daemons-hearth-image.timer
systemctl list-timers daemons-hearth-image.timer --no-pager 2>/dev/null | head -2 || true   # head closes the pipe: never let pipefail end the script here
echo
echo "image-setup: add this line to roverbyteseer's ~/.ssh/authorized_keys (and copy hub/image-receive.sh to ~/bin/hearth-image-receive there):"
echo "command=\"\$HOME/bin/hearth-image-receive\",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty $(cat /root/.ssh/hearth_image.pub)"
