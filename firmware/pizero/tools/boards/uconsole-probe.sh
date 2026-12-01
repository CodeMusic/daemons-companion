#!/usr/bin/env bash
# C-514: what this uConsole really is, the first day -- run on the device, read on the computer:
#   BOARD=uconsole tools/install.sh <user>@<uconsole> probe        (tools/probe.sh, then this, into build/)
# It reads and changes nothing: no module is powered, no line driven, no chip asked, no radio tuned. It leaves out
# serial numbers, MAC addresses, IMEIs and network addresses. tools/probe.sh (every board's) is the first half; this is
# what only a uConsole has: its core, its keyboard's three devices, the HackerGadgets AIO, the modem and the SIM's slot.
set -u
say() { printf '\n== %s\n' "$*"; }
run() { "$@" 2>&1 || true; }

say "the core (a CM4 says 'Compute Module 4')"
run cat /proc/device-tree/model; echo
run grep -E '^(Revision)' /proc/cpuinfo
for c in /boot/firmware/config.txt /boot/config.txt; do
  [[ -f $c ]] && { echo "-- $c: the uConsole's and the AIO's lines"; grep -nE 'uconsole|devterm|clockwork|audremap|spi|uart|i2c|rtc|vc4|cma|DAEMONS' "$c"; }
done
for c in /boot/firmware/cmdline.txt /boot/cmdline.txt; do [[ -f $c ]] && { echo "-- $c"; tr ' ' '\n' < "$c" | grep -E 'console|video|fbcon|rotate'; }; done

say "which image (Rex's Bookworm, ClockworkPi's own, another)"
run cat /etc/os-release
run ls /etc/apt/sources.list.d
run dpkg -l 2>/dev/null | grep -iE 'clockwork|uconsole|devterm' | awk '{print $2, $3}'

say "the screen and the desktop holding it"
run systemctl get-default
run systemctl is-active display-manager lightdm sddm greetd
run sh -c 'ls /sys/class/drm; for m in /sys/class/drm/card*-*/modes; do echo "$m: $(head -1 $m)"; done'
command -v fbset >/dev/null && run fbset -i

say "the keyboard: keys, trackball, joystick (by name)"
run sh -c "grep -E '^(N|H|B: KEY|B: REL|B: ABS)' /proc/bus/input/devices"
run ls -l /dev/input/by-id

say "the AIO: its radios on USB, SPI1, the UART (nothing opened)"
for d in /sys/bus/usb/devices/*; do
  [[ -f $d/idVendor ]] || continue
  printf '%s %s:%s %s %s\n' "$(basename $d)" "$(cat $d/idVendor)" "$(cat $d/idProduct)" "$(cat $d/manufacturer 2>/dev/null)" "$(cat $d/product 2>/dev/null)"
done
run ls -l /dev/spidev* /dev/ttyS0 /dev/ttyAMA* /dev/ttyUSB* /dev/rtc* /dev/i2c-* 2>/dev/null
echo "-- its v2 power lines, read only (GPS 27, LoRa 16, SDR 7, USB 23; LoRa DIO1 26, BUSY 24, RESET 25; PPS 6)"
command -v pinctrl >/dev/null && for g in 27 16 7 23 26 24 25 6 18; do run pinctrl get $g; done
run cat /sys/class/rtc/rtc0/name
command -v rtl_test >/dev/null && echo "rtl-sdr's tools: installed" || echo "rtl-sdr's tools: not installed"

say "the modem and the SIM's slot (the 4G board), nothing sent to it"
run ls /dev/cdc-wdm* /dev/ttyUSB* 2>/dev/null
command -v mmcli >/dev/null && run mmcli -L
run sh -c 'ls /usr/local/bin | grep -iE "uconsole|4g"'

say "sound and the microphone"
run cat /proc/asound/cards
run arecord -l
run amixer scontrols

say "the cells (the AXP228)"
for s in /sys/class/power_supply/*; do
  [[ -e $s ]] || continue
  echo "-- $s"; grep -viE 'serial|manufacture' "$s/uevent" 2>/dev/null
done
