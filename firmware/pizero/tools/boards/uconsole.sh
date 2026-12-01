#!/usr/bin/env bash
# C-514: a ClockworkPi uConsole (a CM4) made ready for DAEMONS, once, on the device with sudo. Run by tools/install.sh,
# or:  sudo ~/daemons-zero/src/tools/boards/uconsole.sh [user] [desktop]      then reboot
#
# The uConsole is a computer with a desktop of its own (Rex's Bookworm, or ClockworkPi's image): its screen, keyboard,
# sound and cells already work there, so this adds nothing for them. It adds only what DAEMONS needs:
#   - the HackerGadgets AIO's lines in config.txt, where they are missing (HackerGadgets' guide): SPI1 for its SX1262,
#     the UART for its GPS, I2C for its RTC. Nothing is powered on here: the AIO v2's modules each have a power line
#     (GPS 27, LoRa 16, SDR 7, its USB 23), and DAEMONS asks for one only when a routine needs it.
#   - C-649, THE GRIMOIRE's session: labwc as a kiosk, DAEMONS its session, ROOMS full screen, SUPER + ESC back; the
#     panel turned by wlr-randr (UCONSOLE_TRANSFORM, 90 until seen on the device).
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

# C-649: THE GRIMOIRE's session (docs/OS.md 2) -- labwc as a kiosk on the uConsole's screen, DAEMONS its session (it
# ends when DAEMONS does), the ROOMS opened in it full screen, SUPER + ESC back to DAEMONS. labwc is Raspberry Pi OS's
# own compositor; foot, Chromium, SDR++ and PCManFM are the first ROOMS (the user's, 2026-11-30); wlrctl finds DAEMONS's
# window to bring it back; wlr-randr turns the panel.
want=(labwc wlrctl wlr-randr foot pcmanfm libsdl2-2.0-0)
missing=(); for p in "${want[@]}"; do dpkg -s "$p" >/dev/null 2>&1 || missing+=("$p"); done
((${#missing[@]})) && apt-get install -y -qq "${missing[@]}"
for p in chromium chromium-browser; do dpkg -s "$p" >/dev/null 2>&1 && break; done || apt-get install -y -qq chromium || true
dpkg -s sdrpp >/dev/null 2>&1 || apt-get install -y -qq sdrpp 2>/dev/null || echo "SDR++ is not in this system's packages: its room waits for it"
browser=$(command -v chromium || command -v chromium-browser || echo chromium)

lab=/home/$user/.config/daemons/labwc
install -d -o "$user" -g "$user" "$lab"
cat > "$lab/rc.xml" <<'EOF'
<?xml version="1.0"?>
<!-- C-649: THE GRIMOIRE's kiosk (tools/boards/uconsole.sh): every window the whole screen and unframed; SUPER + ESC
     brings DAEMONS (its window's app id is "daemons") back in front, the room still running behind it -->
<labwc_config>
  <keyboard>
    <keybind key="W-Escape">
      <action name="Execute" command="wlrctl toplevel focus app_id:daemons" />
    </keybind>
  </keyboard>
  <windowRules>
    <windowRule identifier="*" serverDecoration="no">
      <action name="Maximize" />
    </windowRule>
  </windowRules>
</labwc_config>
EOF
# the panel is 720x1280: turned a quarter to be held landscape (90, or 270 if it comes out upside down: seen on the device)
printf 'wlr-randr --output DSI-1 --transform %s >/dev/null 2>&1 &\n' "${UCONSOLE_TRANSFORM:-90}" > "$lab/autostart"
chown "$user:" "$lab/rc.xml" "$lab/autostart"

rooms=/home/$user/.config/daemons/rooms.conf
[[ -f $rooms ]] || { cat > "$rooms" <<EOF
# C-649: THE GRIMOIRE's ROOMS, one a line: NAME = command. Each opens the whole screen; SUPER + ESC comes back.
THE LITANY = foot
THE BROWSER = $browser
THE SDR = sdrpp
FILES = pcmanfm
EOF
chown "$user:" "$rooms"; }

# C-650: THE SANCTUM's SCREEN row sets the backlight: the video group (the user is in it) may write its brightness
cat > /etc/udev/rules.d/90-daemons-backlight.rules <<'EOF'
SUBSYSTEM=="backlight", ACTION=="add", RUN+="/bin/chgrp video /sys/class/backlight/%k/brightness", RUN+="/bin/chmod g+w /sys/class/backlight/%k/brightness"
EOF
udevadm control --reload-rules 2>/dev/null; udevadm trigger --subsystem-match=backlight --action=add 2>/dev/null || true

# A login session for the kiosk, as cage's own service does it: its own PAM entry, the seventh console
cat > /etc/pam.d/daemons-grimoire <<'EOF'
auth     required pam_unix.so nullok
account  required pam_unix.so
session  required pam_unix.so
session  required pam_systemd.so
EOF

# The service on a uConsole: THE GRIMOIRE's session; the desktop and DAEMONS never both, since each wants the whole
# screen; and after DEPART (it ends DAEMONS cleanly, and the session with it) the desktop, unless the uConsole is
# shutting down
install -d /etc/systemd/system/daemons@.service.d
cat > /etc/systemd/system/daemons@.service.d/uconsole.conf <<EOF
[Unit]
Conflicts=display-manager.service getty@tty7.service
After=display-manager.service systemd-user-sessions.service plymouth-quit-wait.service

[Service]
ExecStart=
ExecStart=/usr/bin/labwc -C $lab -S /usr/bin/daemons-zero
PAMName=daemons-grimoire
TTYPath=/dev/tty7
TTYReset=yes
TTYVHangup=yes
TTYVTDisallocate=yes
StandardInput=tty-fail
StandardOutput=journal
StandardError=journal
UtmpIdentifier=tty7
UtmpMode=user
Environment=SDL_VIDEODRIVER=wayland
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
