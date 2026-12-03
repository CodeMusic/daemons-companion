#!/bin/bash
# C-618: roverbyteseer's side of the hub's weekly image -- the ONLY thing the hub's key may run there. Its line in
# ~/.ssh/authorized_keys (image-setup.sh prints it):
#
#   command="$HOME/bin/hearth-image-receive",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 ...
#
#   ping                 -> pong, and the images kept
#   put  <name>          -> stdin to <name>.part
#   done <name> <bytes>  -> keeps <name> only if its .part is exactly that long; then the newest KEEP are kept
# A name is hearth-YYYY-MM-DD.img.zst and nothing else, so the key writes nowhere but DIR.
set -euo pipefail
DIR=${HEARTH_IMAGES:-/Volumes/ROVER_DATA/ARCHIVES/HUB IMAGES}
KEEP=4
read -r cmd name bytes extra <<< "${SSH_ORIGINAL_COMMAND:-}"
valid() { [[ "$1" =~ ^hearth-[0-9]{4}-[0-9]{2}-[0-9]{2}\.img\.zst$ ]]; }
DRIVE=${HEARTH_DRIVE:-/Volumes/ROVER_DATA/ARCHIVES}                  # the drive must be there: never fill the boot disk instead
[ -d "$DRIVE" ] || { echo "no drive at $DRIVE" >&2; exit 1; }
mkdir -p "$DIR"
case "$cmd" in
  ping) echo pong; ls -1 "$DIR" | grep -E '^hearth-.*\.img\.zst$' || true ;;
  put)  valid "$name" || { echo "bad name" >&2; exit 2; }
        cat > "$DIR/$name.part" ;;
  done) valid "$name" && [[ "$bytes" =~ ^[0-9]+$ ]] || { echo "bad request" >&2; exit 2; }
        have=$(stat -f %z "$DIR/$name.part" 2>/dev/null || stat -c %s "$DIR/$name.part")
        [ "$have" = "$bytes" ] || { rm -f "$DIR/$name.part"; echo "short: $have of $bytes bytes, not kept" >&2; exit 3; }
        mv -f "$DIR/$name.part" "$DIR/$name"
        ls -1t "$DIR" | grep -E '^hearth-.*\.img\.zst$' | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$DIR/$old"; done
        echo "kept $name" ;;
  *)    echo "the hub's image key only puts images" >&2; exit 2 ;;
esac
