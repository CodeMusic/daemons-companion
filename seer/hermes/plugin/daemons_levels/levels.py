"""C-745: what each level of texter may use (docs/HERMES.md section 2). Fail closed: anything not named is refused.

Hermes names an MCP tool `mcp_<server>_<tool>` with every character outside [A-Za-z0-9_] turned into `_` (the spike,
HERMES.md section 8 step 0), so the creative servers are matched by their exact prefixes below.
"""
from __future__ import annotations

CREATIVE_TOOLS: frozenset[str] = frozenset({
    "chat", "vision_analyze", "text_to_speech", "clarify", "skills_list", "skill_view",
    "pool_remember", "pool_forget",     # daemons_pools (C-746): it refuses them itself in a chat with no pool
})
CREATIVE_MCP: tuple[str, ...] = (
    "mcp_rover_song_", "mcp_music_video_", "mcp_rock_opera_", "mcp_pixelbyte_",
    "mcp_rover_speak_", "mcp_sheet_notes_",
)
WEB_TOOLS: frozenset[str] = frozenset({"web_search", "web_extract"})
CHAT_TOOLS: frozenset[str] = frozenset({"clarify"})


def allowed(level: dict | None, tool: str) -> bool:
    """May a texter at `level` (the hub's HType, or None for an unknown or unreachable one) use `tool`?"""
    if not isinstance(level, dict) or not isinstance(tool, str):
        return False
    kind = level.get("tools")
    if kind == "owner":
        return True
    if kind == "chat":
        return tool in CHAT_TOOLS
    if kind == "creative":
        if tool in CREATIVE_TOOLS:
            return True
        if tool in WEB_TOOLS:
            return level.get("web") is True
        return tool.startswith(CREATIVE_MCP)
    return False
