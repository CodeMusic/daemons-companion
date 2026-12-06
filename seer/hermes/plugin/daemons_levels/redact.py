"""Keeps the BlueBubbles password out of Hermes's logs.

BlueBubbles can only sign a webhook by its URL, so Hermes registers `...?password=<the server's password>`, and aiohttp's
access log prints every request line whole into agent.log. A filter on that logger takes the value out first.
"""
from __future__ import annotations

import logging
import re

LOGGER = "aiohttp.access"
_SECRET = re.compile(r"([?&](?:password|guid|token)=)[^&\s\"']*", re.I)


class Redact(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            msg = record.getMessage()
        except Exception:
            return False                # a line that cannot be read cannot be shown clean
        record.msg, record.args = _SECRET.sub(r"\1***", msg), ()
        return True


def install() -> None:
    log = logging.getLogger(LOGGER)
    if not any(isinstance(f, Redact) for f in log.filters):
        log.addFilter(Redact())
