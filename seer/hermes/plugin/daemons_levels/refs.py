"""C-770: nothing a guest sends makes Hermes read a file.

Hermes expands `@file:`, `@folder:`, `@git:`, `@url:`, `@diff` and `@staged` in a text into what they name, before the
model sees it and so before the tool gate could refuse. In v0.13.0 that is broken in the gateway (its call fails and is
swallowed); an update that mended it would hand a guest the owner's files. So it is off twice over:

- the gateway's own call is replaced by one that expands nothing (`install`). This is the one that covers everything,
  for a reference can also come in a file's name, a voice note's transcript or what is written in a photo;
- and the `@` is taken out of such a reference in a guest's words at the door (`plain`), should an update move the call.

The gateway only: in Hermes's own terminal, where only the owner types, references work as ever.
"""
from __future__ import annotations

import functools
import os
import re

ORIGINAL = "_daemons_levels_expand"
CALL = "preprocess_context_references_async"
# any `@word:x` -- so a kind an update adds is covered too; `@name: hello` has its space -- and the two with no colon. A run of @ goes whole: one left
# behind would make a reference of what follows.
_REF = re.compile(r"(?<![\w/])@+(?=\w+:\S|(?:diff|staged)\b)", re.IGNORECASE)


def plain(text: str) -> str:
    return _REF.sub("", text)


def install(module) -> bool:
    """Replace `module`'s expansion (agent/context_references.py), once. False when it is not there to replace."""
    current = getattr(module, CALL, None)
    result = getattr(module, "ContextReferenceResult", None)
    if current is None or result is None:
        return False
    original = getattr(current, ORIGINAL, current)

    @functools.wraps(original)
    async def expand(message, *args, **kwargs):
        if os.environ.get("_HERMES_GATEWAY") == "1":        # set by gateway/run.py; read at each call
            return result(message=message, original_message=message)
        return await original(message, *args, **kwargs)

    setattr(expand, ORIGINAL, original)
    setattr(module, CALL, expand)
    return True
