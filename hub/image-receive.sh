#!/bin/bash
# C-618: roverbyteseer's side of the hub's weekly image -- the ONLY thing the hub's key may run there. Its line in
# ~/.ssh/authorized_keys (image-setup.sh prints it):
#
#   command="$HOME/bin/hearth-image-receive",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 ...
#
#   ping                  -> pong, and the images kept
#   put  <name>           -> stdin to <name>.part
#   done <name> <bytes>   -> keeps <name> only if its .part is exactly that long; then the newest KEEP are kept
# A name is hearth-YYYY-MM-DD.img.zst and nothing else, so the key writes nowhere but DIR.
#
# C-824: and the hub's nightly backups of its store and the save (hub/backup.sh), sent off the card every night by
# hub/offcard.sh, into BDIR -- readable by this user alone, for they hold every key and secret the companion has:
#   blist                 -> the backups kept
#   bput  <name>          -> stdin to <name>.part
#   bdone <name> <bytes>  -> keeps <name> only if its .part is exactly that long; then the newest BKEEP of each kind
# A backup's name is companion-YYYY-MM-DD.sqlite or save-YYYY-MM-DD.sav and nothing else.
set -euo pipefail
DIR=${HEARTH_IMAGES:-/Volumes/ROVER_DATA/ARCHIVES/HUB IMAGES}
BDIR=${HEARTH_BACKUPS:-/Volumes/ROVER_DATA/ARCHIVES/HUB BACKUPS}
KEEP=4
BKEEP=14
read -r cmd name bytes extra <<< "${SSH_ORIGINAL_COMMAND:-}"
valid() { [[ "$1" =~ ^hearth-[0-9]{4}-[0-9]{2}-[0-9]{2}\.img\.zst$ ]]; }
bvalid() { [[ "$1" =~ ^(companion-[0-9]{4}-[0-9]{2}-[0-9]{2}\.sqlite|save-[0-9]{4}-[0-9]{2}-[0-9]{2}\.sav)$ ]]; }
DRIVE=${HEARTH_DRIVE:-/Volumes/ROVER_DATA/ARCHIVES}                  # the drive must be there: never fill the boot disk instead
[ -d "$DRIVE" ] || { echo "no drive at $DRIVE" >&2; exit 1; }
size() { stat -f %z "$1" 2>/dev/null || stat -c %s "$1"; }
case "$cmd" in
  ping) mkdir -p "$DIR"; echo pong; ls -1 "$DIR" | grep -E '^hearth-.*\.img\.zst$' || true ;;
  put)  valid "$name" || { echo "bad name" >&2; exit 2; }
        mkdir -p "$DIR"; cat > "$DIR/$name.part" ;;
  done) valid "$name" && [[ "$bytes" =~ ^[0-9]+$ ]] || { echo "bad request" >&2; exit 2; }
        have=$(size "$DIR/$name.part")
        [ "$have" = "$bytes" ] || { rm -f "$DIR/$name.part"; echo "short: $have of $bytes bytes, not kept" >&2; exit 3; }
        mv -f "$DIR/$name.part" "$DIR/$name"
        ls -1t "$DIR" | grep -E '^hearth-.*\.img\.zst$' | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$DIR/$old"; done
        echo "kept $name" ;;
  blist) mkdir -p -m 700 "$BDIR"; ls -1 "$BDIR" | grep -E '^(companion-.*\.sqlite|save-.*\.sav)$' || true ;;
  bput) bvalid "$name" || { echo "bad name" >&2; exit 2; }
        mkdir -p -m 700 "$BDIR"; umask 077; cat > "$BDIR/$name.part" ;;
  bdone) bvalid "$name" && [[ "$bytes" =~ ^[0-9]+$ ]] || { echo "bad request" >&2; exit 2; }
        have=$(size "$BDIR/$name.part")
        [ "$have" = "$bytes" ] || { rm -f "$BDIR/$name.part"; echo "short: $have of $bytes bytes, not kept" >&2; exit 3; }
        mv -f "$BDIR/$name.part" "$BDIR/$name"
        for kind in companion save; do   # by the date in the name, newest first: a copy sent late never outlives a newer one
          { ls -1 "$BDIR" | grep -E "^$kind-[0-9-]+\.(sqlite|sav)$" || true; } | sort -r | tail -n +$((BKEEP + 1)) |
            while read -r old; do rm -f "$BDIR/$old"; done   # (none of a kind yet is no failure: pipefail)
        done
        echo "kept $name" ;;
  *)    echo "the hub's image key only puts images and backups" >&2; exit 2 ;;
esac
