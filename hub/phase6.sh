#!/bin/bash
# C-168 Phase 6: the hub's LoRa433 as a gateway for broadcasts (HUB.md Phase 6; hub/lora433.py). Run it ON THE HUB, once,
# with the module stacked and its CS switch on SPI4's chip select:
#
#   ssh -t debian@daemons-hearth 'sudo bash /opt/daemons-companion/hub/phase6.sh'
#
# Gives the daemons user the module's SPI (and the GPIO chips, for an RST line named in lora.json) by a udev rule,
# reads the module's version register -- and stops there, starting nothing, if no SX1278 answers -- then installs and
# starts daemons-companion-lora.service. It transmits at 433 MHz, 10 dBm (the user, 2026-10-18: it may transmit on 433).
# Safe to run again.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "phase6: run it with sudo" >&2; exit 1; }
CODE=/opt/daemons-companion
DATA=/var/lib/daemons-companion
dpkg -s python3-spidev >/dev/null 2>&1 || apt-get install -y -q python3-spidev
dpkg -s python3-libgpiod >/dev/null 2>&1 || apt-get install -y -q python3-libgpiod
cat > /etc/udev/rules.d/60-daemons-lora.rules <<'RULES'
# C-168 Phase 6: the LoRa433's SPI and the GPIO chips, for the companion's daemons user (hub/lora433.py)
SUBSYSTEM=="spidev", KERNEL=="spidev0.0", GROUP="daemons", MODE="0660"
SUBSYSTEM=="gpio", KERNEL=="gpiochip*", GROUP="daemons", MODE="0660"
RULES
udevadm control --reload-rules
udevadm trigger --subsystem-match=spidev --subsystem-match=gpio
sleep 1
if ! sudo -u daemons DAEMONS_STATE=$DATA python3 "$CODE/hub/lora433.py" --probe; then
  echo "phase6: no SX1278 answered on /dev/spidev0.0 -- nothing installed. Check the module is stacked and its CS" >&2
  echo "        switch is on SPI4's chip select, then run this again." >&2
  exit 1
fi
install -m 0644 "$CODE/hub/systemd/daemons-companion-lora.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q --now daemons-companion-lora.service
sleep 3
systemctl is-active daemons-companion-lora.service
echo "phase6: the LoRa433 gateway runs; journalctl -u daemons-companion-lora says what it hears and sends."
