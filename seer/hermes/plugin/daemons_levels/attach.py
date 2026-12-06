"""C-754 (docs/HERMES.md 2): the attachment chokepoint -- no file leaves over iMessage for anyone but the owner's own
DM unless it lies under the folders a guest may be sent (media.py `default_media_roots`).

Why a chokepoint as well as media.py's two transform hooks (Hermes v0.13.0):
  - run_agent.py returns the model's partial response after three length-continuations (`"partial": True`), and a turn
    that was interrupted, without running `transform_llm_output`; the gateway still extracts `MEDIA:` tags and bare
    paths from what it gets (gateway/platforms/base.py extract_media / extract_local_files, run.py's streaming
    delivery);
  - memory-provider tools (run_agent.py, `_memory_manager.handle_tool_call`) never pass model_tools.py, so never
    `transform_tool_result`;
  - the send_message tool and cron deliver files through the same adapter class, outside any turn.
Every one of those ends in BlueBubblesAdapter._send_attachment (gateway/platforms/bluebubbles.py): send_image (after
cache_image_from_url), send_image_file, send_voice, send_video and send_document call it, send_animation goes through
send_image, and the base class's send_multiple_images and play_tts through those. No other code in Hermes posts to
BlueBubbles' /api/v1/message/attachment.

Who the file goes to is read from the chat the adapter is about to send to, never from the session context (a send
from cron, send_message or the gateway's delivery may have none): the chat id is resolved the way the adapter
resolves it (`_resolve_chat_guid`, which can turn a bare address into a GROUP's guid, since it matches participants),
and it is the owner's one-to-one chat only when that guid is `<service>;-;<handle>` with the handle one of the owner
handles (BLUEBUBBLES_ALLOWED_USERS). `;+;` is a group -- the adapter's own rule (get_chat_info, the webhook's
`isGroup`) -- and a group is never the owner's, even one the owner is in: a file sent there reaches every member.
Anything else, or a guid that cannot be resolved, is not the owner's DM. The send then goes to the guid judged.

A refused file is skipped: nothing is uploaded, the caption is not sent, a failed SendResult comes back (the gateway
logs it and sends nothing in its place), and a warning is logged. The wrapper never raises into the gateway; on an
error it refuses.

The wrapper goes on the CLASS, not on an instance: the gateway makes a new adapter on every (re)connect
(gateway/run.py `_create_adapter`), and send_message makes its own (tools/send_message_tool.py `_send_bluebubbles`),
so only the class is shared by all of them. Installing again (a second register(), a reloaded plugin) replaces the
wrapper rather than wrapping it: the original method is kept on the wrapper, so there is only ever one layer, and the
newest guard decides.
"""
from __future__ import annotations

import asyncio
import functools
import logging

log = logging.getLogger("daemons_levels.attach")

ORIGINAL = "_daemons_levels_original"
REFUSED = "daemons_levels: this file may not be sent to this chat"


class _Refused:
    """Stands in for Hermes's SendResult when it cannot be imported (tests, a bare import)."""

    def __init__(self, error):
        self.success, self.message_id, self.error, self.raw_response, self.retryable = False, None, error, None, False


def _refused():
    try:
        from gateway.platforms.base import SendResult
        return SendResult(success=False, error=REFUSED)
    except Exception:
        return _Refused(REFUSED)


def owner_dm_guid(guid, owners) -> bool:
    """Is `guid` the owner's one-to-one chat: `<service>;-;<handle>`, the handle one of `owners`, no group marker."""
    if not isinstance(guid, str) or not guid or ";+;" in guid:
        return False
    service, sep, handle = guid.partition(";-;")
    if not sep or not service or ";" in service or not handle or ";" in handle:
        return False
    return handle in (owners or ())


def _kind(guid) -> str:
    if not isinstance(guid, str) or not guid:
        return "an unresolved chat"
    if ";+;" in guid:
        return "a group"
    if ";-;" in guid:
        return "a one-to-one chat that is not the owner's"
    return "a chat of unknown kind"


class AttachmentGuard:
    """`owners`: a callable giving the owner handles now; `allowed`: a callable judging a path (media.path_inside)."""

    def __init__(self, owners, allowed):
        self.owners = owners
        self.allowed = allowed

    async def target(self, adapter, chat_id, file_path):
        """The guid to send this file to, or None to refuse it. Never raises."""
        guid = None
        try:
            guid = await adapter._resolve_chat_guid(chat_id)
            if not isinstance(guid, str) or not guid:
                log.warning("daemons_levels: withheld an attachment: the chat could not be resolved")
                return None
            if owner_dm_guid(guid, self.owners()):
                return guid
            if isinstance(file_path, str) and self.allowed(file_path):
                return guid
            log.warning("daemons_levels: withheld an attachment to %s: %s is outside the folders a guest may be "
                        "sent", _kind(guid), file_path)
            return None
        except Exception:
            log.exception("daemons_levels: the attachment guard failed; withholding the file from %s", _kind(guid))
            return None


def install(cls, guard, namer=None) -> bool:
    """Put `guard` on `cls._send_attachment`, replacing any wrapper this plugin put there before. False (and nothing
    changed) when the class has no such method. `namer(chat_id, path, given name)` (C-759), run off the loop, gives the name
    iMessage shows, or None to leave it; whatever goes wrong there, the file goes under the name it had."""
    current = getattr(cls, "_send_attachment", None)
    if current is None:
        return False
    original = getattr(current, ORIGINAL, current)

    @functools.wraps(original)
    async def _send_attachment(self, chat_id, file_path, filename=None, *args, **kwargs):
        try:
            guid = await guard.target(self, chat_id, file_path)
        except Exception:
            guid = None
        if guid is None:
            return _refused()
        if namer is not None:
            try:
                filename = await asyncio.to_thread(namer, chat_id, file_path, filename) or filename
            except Exception:
                log.exception("daemons_levels: could not name a file; sending it as it is")
        return await original(self, guid, file_path, filename, *args, **kwargs)

    setattr(_send_attachment, ORIGINAL, original)
    try:
        del _send_attachment.__wrapped__        # functools.wraps: keep ORIGINAL the one way back
    except AttributeError:
        pass
    cls._send_attachment = _send_attachment
    return True
