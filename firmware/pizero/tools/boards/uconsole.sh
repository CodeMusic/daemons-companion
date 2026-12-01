#!/usr/bin/env bash
# C-514: a ClockworkPi uConsole (a CM4) made ready for DAEMONS, once, on the device with sudo. Run by tools/install.sh,
# or:  sudo ~/daemons-zero/src/tools/boards/uconsole.sh [user] [desktop]      then reboot
#
# The uConsole is a computer with a desktop of its own (Rex's Bookworm, or ClockworkPi's image): its screen, keyboard,
# sound and cells already work there, so this adds nothing for them. It adds only what DAEMONS needs:
#   - the HackerGadgets AIO's lines in config.txt, where they are missing (HackerGadgets' guide): SPI1 for its SX1262,
#     the UART for its GPS, I2C for its RTC. Nothing is powered on here: the AIO v2's modules each have a power line
#     (GPS 27, LoRa 16, SDR 7, its USB 23), and DAEMONS asks for one only when a routine needs it.
#   - the screen's turn: the panel is 720x1280, held landscape, so the canvas is turned a quarter (ZERO_ROTATE, in a
#     drop-in for daemons@.service; 1 or 3 is seen on the first day).
#   - C-646 (the user, 2026-11-30: "it does boot right into it, though you can exit to go back"): DAEMONS at boot, the
#     whole screen, on THE THRESHOLD. DEPART there starts the desktop; the desktop's DAEMONS launcher gives the screen
#     back (the service conflicts with the display manager, and a polkit rule lets this user start it, nothing else).
#     With "desktop" instead: the desktop at boot as before, and DAEMONS one launcher away.
# Everything here is DRAFT until seen on this uConsole (docs/PIBOARDS.md).
set -euo pipefail
source "$(dirname "$0")/common.sh"
mode=${2:-}

# The AIO's lines, only those config.txt does not already carry (Rex's image has some of them)
aio=""
for line in "dtparam=spi=on" "dtoverlay=spi1-1cs" "enable_uart=1" "dtparam=i2c_arm=on" "dtoverlay=i2c-rtc,pcf85063a"; do
  awk -v m="# DAEMONS uconsole (C-457)" '$0 == m { skip = !skip; next } !skip' "$cfg" | grep -qxF "$line" || aio+="$line"$'\n'
done
printf '%s' "$aio" | config_lines uconsole

# The GPS's UART is the serial console's unless the console is taken off it (HackerGadgets' guide)
cmd=$boot/cmdline.txt
if grep -q 'console=serial0,115200' "$cmd"; then
  cp "$cmd" "$cmd.before-daemons"
  sed -i 's/console=serial0,115200 *//' "$cmd"
  echo "kernel: the serial console taken off the GPS's UART ($cmd; the old one kept)"
fi
usermod -aG spi,i2c,gpio,dialout,plugdev "$user" 2>/dev/null || true
# The SDR's LISTEN (receive only) reads one sweep with rtl-sdr's rtl_power; its package keeps the TV driver off the stick
dpkg -s rtl-sdr >/dev/null 2>&1 || apt-get install -y -qq rtl-sdr
# The AIO v2 starts its modules off. DAEMONS powers the LoRa module (GPIO16) only once this says so; a v1 has no such
# line. Written off; the user turns it on by editing it after checking which AIO this is (docs/CAPS.md).
conf=/home/$user/.config/daemons/aio.conf
[[ -f $conf ]] || { install -d -o "$user" -g "$user" "$(dirname "$conf")"
  printf '# C-514: the HackerGadgets AIO -- "power = on" lets DAEMONS power its LoRa module (a v2 only)\npower = off\n' > "$conf"
  chown "$user:" "$conf"; }

# The service on a uConsole: the screen's turn (and for running daemons-zero by hand: ZERO_ROTATE=1 daemons-zero); the
# desktop and DAEMONS never both, since each wants the whole screen; and after DEPART (it ends DAEMONS cleanly) the
# desktop, unless the uConsole is shutting down
install -d /etc/systemd/system/daemons@.service.d
cat > /etc/systemd/system/daemons@.service.d/uconsole.conf <<EOF
[Unit]
Conflicts=display-manager.service
After=display-manager.service

[Service]
Environment=ZERO_ROTATE=${UCONSOLE_ROTATE:-1}
ExecStopPost=+/bin/sh -c '[ "\$\$SERVICE_RESULT" = success ] && [ "\$\$(systemctl is-system-running)" != stopping ] && systemctl start --no-block display-manager.service || true'
EOF

# Back from the desktop: a launcher that starts DAEMONS (which stops the desktop), and leave for this user to start
# this one service -- nothing else -- without a password
cat > /etc/polkit-1/rules.d/50-daemons-uconsole.rules <<EOF
// C-646: the uConsole's desktop gives the screen back to DAEMONS (tools/boards/uconsole.sh)
polkit.addRule(function (action, subject) {
  if (action.id == "org.freedesktop.systemd1.manage-units" && subject.user == "$user" &&
      action.lookup("unit") == "daemons@$user.service" && action.lookup("verb") == "start")
    return polkit.Result.YES;
});
EOF
install -d -o "$user" -g "$user" "/home/$user/.local/share/applications"
cat > "/home/$user/.local/share/applications/daemons-whole-screen.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=DAEMONS
Comment=Back into DAEMONS, the whole screen (the desktop closes; DEPART brings it back)
Exec=systemctl start --no-block daemons@$user.service
Icon=daemons
Categories=Game;
EOF
chown "$user:" "/home/$user/.local/share/applications/daemons-whole-screen.desktop"

start_at_boot uconsole   # the board kept, the service installed and enabled
if [[ $mode == desktop ]]; then
  systemctl disable "daemons@$user.service" >/dev/null
  systemctl set-default graphical.target >/dev/null
  echo "the desktop at boot; DAEMONS from its launcher"
else
  systemctl set-default multi-user.target >/dev/null
  echo "DAEMONS at boot; DEPART on THE THRESHOLD starts the desktop (sudo uconsole.sh $user desktop to keep the desktop first)"
fi
echo "now: sudo reboot"
