# What a Hermes plugin can do (C-751)

*The write-up HERMES.md 8 step 8 asked for: every place a plugin can attach in Hermes Agent v0.13.0
(`hermes_cli/plugins.py`), what we built on each, and what else they open. Nothing in section 4 is decided.*

Our two plugins are `seer/hermes/plugin/daemons_levels` (the hooks, the email adapter) and `daemons_pools` (memory).
There are two because Hermes runs a memory provider in a mode where its hooks do nothing.

## 1. Hooks

A hook is a function Hermes calls at one moment. **Can** says what its answer changes.

| Hook | When | Can | Here |
|---|---|---|---|
| `pre_gateway_dispatch` | a message arrives, before Hermes's own allow-list | drop it, rewrite it or let it by | `door.py`: strangers held, levels kept, commands answered with no model (C-745, C-748, C-765) |
| `pre_llm_call` | before each turn | add words to this turn only; told the sender | `perspective.py`: the form's card |
| `pre_tool_call` | before each tool | **refuse it: the only hook that can** | `gate.py`: each level's tools, the daily limit |
| `transform_tool_result` | a tool has answered | replace the result | `media.py`: no path a guest may not send |
| `transform_llm_output` | the reply is written | replace the reply | `media.py`; `names.py`: the daemon's name first |
| `transform_terminal_output` | the terminal has answered | replace it | not used |
| `post_tool_call`, `post_llm_call` | after a tool, after a turn | watch (a tool's time taken) | not used |
| `pre_api_request`, `post_api_request` | each call to a model | watch (model, tokens, time taken) | not used |
| `on_session_start`, `_end`, `_finalize`, `_reset` | a chat starts, each turn ends, it closes, it is reset | watch | not used |
| `subagent_stop` | a helper agent ends | watch | not used |
| `pre_approval_request`, `post_approval_response` | Hermes asks to run something risky, and is answered | watch; it cannot answer | not used |

## 2. Other places to attach

| Place | What it adds | Here |
|---|---|---|
| `register_platform` | a place Hermes talks | `post.py`: email (C-769) |
| `memory.provider` | what a chat remembers; one only | `daemons_pools` (C-746) |
| an MCP server in `config.yaml` (no plugin) | tools | `seer/hermes/daemons_mcp.py`: meetings and tickets |
| `register_tool` | a tool inside Hermes | not used: an MCP server also serves other programs |
| `register_command`, `register_cli_command` | a `/command`, a `hermes` subcommand | not used: our commands are plain words |
| `register_context_engine` | how a long chat is shortened; one only | not used |
| `register_image_gen_provider` | what draws pictures | not used: `pixelbyte` is an MCP server |
| `register_skill` | a skill, loaded only when named | not used |
| `dispatch_tool` | a plugin runs a tool itself | not used: by our rule no guest's words start one that way |
| `inject_message` | words put into a chat | **terminal chats only; does nothing by text** |
| a `dashboard/` folder | pages in Hermes's own dashboard | not used: our pages are in EUDAIMONIA and THE ENGINE ROOM |
| `~/.hermes/hooks`, `hooks:` in `config.yaml` | scripts run on events | not used |
| wrapping one of Hermes's classes | what no hook reaches | `attach.py` (every file sent, C-754), `once.py` (a text posted twice, C-758) |

**Wrapping is the last resort.** An update to Hermes can move the method; each wrapper logs an error when it finds
nothing to wrap, and has a test. Run the tests before updating Hermes.

## 3. What building on them taught

- **A hook that fails is ignored.** Hermes logs the error and carries on, so a guard must catch its own and refuse.
- **The first answer wins** for both `transform_` hooks: one plugin's change hides another's. Ours share one function.
- **Who is asking** comes from `get_session_env("HERMES_SESSION_USER_ID")`. The `session_id` a tool hook gets is empty.
- **No hook covers everything.** A text that arrives during a reply skips the dispatch hook, and a reply cut off for
  length skips `transform_llm_output`. So each rule is kept in two places.
- **Work with no chat has no sender.** Hermes's background review runs outside every gate; while it is on, no guest is
  let in.
- **Hooks run on the gateway's one loop.** Anything slow (the hub, a file) goes to a worker thread, or every chat waits.
- **`seen.json` and its like live beside the code**, so an install must keep them (`install.sh` does).

## 4. What else could be built

**Small** is a day or less, **medium** a few days, **large** a week or more.

| Plugin | On | Size |
|---|---|---|
| **The paid-model alarm**: texts the owner if a call goes to a model that costs money | `post_api_request` | small |
| **The ledger**: each turn's model, tokens and time, shown in THE ENGINE ROOM | `post_api_request`, `post_tool_call` | small |
| **"Still working"**: a line by text when a reply has taken two minutes | `pre_tool_call`, a timer | small |
| **Approval waiting**: an owner's approval also rings the phone app (it is still answered where Hermes asked) | `pre_approval_request` | small |
| **Secrets kept in**: keys and passwords taken out of terminal output before a model reads it | `transform_terminal_output` | small |
| **Voice notes heard**: a spoken iMessage turned to words by our own machines, then answered as a text | `pre_gateway_dispatch` | medium |
| **The 1:1**: text a lane's daemon, through FIELDS (C-756, C-767: designed apart) | `pre_gateway_dispatch` | medium |
| **The day's diary**: what each chat made, kept in its own pool, for THE REVERIE | `on_session_finalize` | medium |
| **THE AETHER as a place**: the app's chat reaches Hermes as a text does | `register_platform` | large |
| **Our own shortening**: a long chat summed up by the Tiiny, each pool kept apart | `register_context_engine` | large |

**First, if any**: the paid-model alarm. It watches and changes nothing, and it guards the rule that a guest never
costs money (HERMES.md 1), which today rests on Hermes's settings alone.
