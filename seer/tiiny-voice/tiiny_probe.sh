# Runs ON the Tiiny, sent by tiiny_read.sh over ssh: how its computer is, one fact a line. Read only.
for z in /sys/class/thermal/thermal_zone*/temp; do echo "temp $(cat "$z" 2>/dev/null)"; done
awk '/^MemAvailable:/ {print "mem", $2}' /proc/meminfo
awk '{print "up", $1}' /proc/uptime
df -Pk / /data | awk 'NR > 1 {print "disk", $6, $4}'
units=$(systemctl --failed --no-legend --plain) && echo units_ok
[ -z "$units" ] || printf '%s\n' "$units" | awk '{print "failed", $1}'
