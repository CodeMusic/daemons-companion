from daemons_levels.levels import CREATIVE_MCP, CREATIVE_TOOLS, WEB_TOOLS, allowed

OWNER = {"id": "owner", "tools": "owner", "web": True}
CREATIVE = {"id": "friend", "tools": "creative", "web": False}
CREATIVE_WEB = {"id": "friend", "tools": "creative", "web": True}
CHAT = {"id": "guest", "tools": "chat", "web": True}


def test_owner_allows_everything():
    for t in ("terminal", "read_file", "cronjob", "send_message", "mcp_daemons_meetings", "anything_new"):
        assert allowed(OWNER, t)


def test_creative_refuses_terminal_files_code_cron_send_message_session_search_memory_browser():
    for t in ("terminal", "process", "read_file", "write_file", "patch", "search_files", "execute_code",
              "delegate_task", "cronjob", "send_message", "session_search", "memory", "browser_navigate",
              "browser_click", "skill_manage", "todo", "unknown_tool", ""):
        assert not allowed(CREATIVE, t), t


def test_creative_allows_creative_tools():
    for t in CREATIVE_TOOLS:
        assert allowed(CREATIVE, t)
    assert {"clarify", "text_to_speech", "vision_analyze"} <= CREATIVE_TOOLS


def test_creative_allows_creative_mcp_only():
    assert CREATIVE_MCP == ("mcp_rover_song_", "mcp_music_video_", "mcp_rock_opera_", "mcp_pixelbyte_",
                            "mcp_rover_speak_", "mcp_sheet_notes_")
    assert allowed(CREATIVE, "mcp_rover_song_make")
    assert allowed(CREATIVE, "mcp_pixelbyte_text2image_start")
    assert not allowed(CREATIVE, "mcp_daemons_meetings")
    assert not allowed(CREATIVE, "mcp_daemons_rover_song_x")
    assert not allowed(CREATIVE, "mcp_rover_other")        # a shorter prefix must not match
    assert not allowed(CREATIVE, "mcp_rover_song")        # the prefix needs its tool part


def test_web_only_when_level_says():
    for t in WEB_TOOLS:
        assert not allowed(CREATIVE, t)
        assert allowed(CREATIVE_WEB, t)
    assert WEB_TOOLS == {"web_search", "web_extract"}


def test_chat_allows_only_clarify():
    assert allowed(CHAT, "clarify")
    for t in ("text_to_speech", "web_search", "mcp_rover_song_make", "terminal", "vision_analyze"):
        assert not allowed(CHAT, t)


def test_none_level_allows_nothing():
    for t in ("clarify", "terminal", "mcp_rover_song_make", "web_search"):
        assert not allowed(None, t)


def test_malformed_level_fails_closed():
    assert not allowed({}, "clarify")
    assert not allowed({"tools": "bogus"}, "clarify")
    assert not allowed({"tools": "creative", "web": "yes"}, "web_search")


def test_creative_may_use_the_pool_tools():
    """C-746: daemons_pools' two tools; the provider itself refuses them when the chat has no pool."""
    for t in ("pool_remember", "pool_forget"):
        assert allowed(CREATIVE, t) and allowed(OWNER, t)
        assert not allowed(CHAT, t) and not allowed(None, t)
    assert not allowed(CREATIVE, "pool_other")
