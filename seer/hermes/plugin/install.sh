#!/bin/bash
# C-747: copy the two Hermes plugins into Hermes's plugins folder (a copy, never a link: an edit in this checkout must
# not change the live agent until it is installed again). Writes nothing else -- the config, the memory move and the
# restart are in seer/hermes/README.md, "Hermes by level".
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dest="${HERMES_HOME:-$HOME/.hermes}/plugins"
mkdir -p "$dest"
for p in daemons_levels daemons_pools; do
  rsync -a --delete --exclude __pycache__ --exclude seen.json --exclude daily.json --exclude notify.json --exclude takes.json --exclude contacts.json --exclude contacts-kept \
    --exclude .gitignore \
    "$here/$p/" "$dest/$p/"
  echo "installed $p -> $dest/$p"
done
echo "restart the gateway for it to take effect: launchctl kickstart -k gui/\$(id -u)/ai.hermes.gateway"
