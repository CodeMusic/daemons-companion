#!/usr/bin/env bash
# Singing (companion C-710): the keyed door that sings a daemon's verse in its own voice, :4003. The voice is the Tiiny's
# (through LiteLLM, seer/litellm); this needs only numpy, ffmpeg and the rubberband program.
set -euo pipefail
SEER="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; . "$SEER/lib/service.sh"
command -v ffmpeg >/dev/null || { echo "   singing needs ffmpeg (brew install ffmpeg / apt install ffmpeg)" >&2; exit 1; }
if ! command -v rubberband >/dev/null; then
  if command -v brew >/dev/null; then brew install rubberband >/dev/null
  elif command -v apt-get >/dev/null; then sudo apt-get install -y rubberband-cli >/dev/null
  else echo "   singing needs the rubberband program (brew install rubberband / apt install rubberband-cli)" >&2; exit 1; fi
fi
PY="$(command -v python3)"
"$PY" -c "import numpy" 2>/dev/null || "$PY" -m pip install --user numpy >/dev/null
seer_service singing "" "$PY" "$SEER/singing/singing.py"
seer_wait http://127.0.0.1:4003/health 20 && echo "   singing: up on :4003" || { echo "   singing: not answering"; exit 1; }
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4003/v1/sing/make -d '{}')
[ "$code" = 401 ] && echo "   singing: refuses a request with no key" || { echo "   singing: answered $code with no key"; exit 1; }
