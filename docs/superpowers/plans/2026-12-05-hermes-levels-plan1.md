# Hermes by level — plan 1: spike, the hub's book, the two plugins

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** guests can text Hermes safely: the hub knows who is who and at what level, Hermes asks it, holds strangers
as requests, blocks every tool a level does not allow, and gives each chat only its own memory pool.

**Architecture:** the hub (daemons-companion `server/`) keeps a HERMES book beside TEXTING's store: types, people
(handles hashed), requests, each chat's form. Two Hermes plugins in `seer/hermes/plugin/`: `daemons_levels` (gateway
and tool hooks, a hub client with a 60 s cache) and `daemons_pools` (a memory provider). Hermes stays upstream.

**Tech Stack:** TypeScript on Node with vitest (hub); Python 3.11 with pytest (plugins, against fake events; Hermes is
imported only in the spike and in one integration test).

**Spec:** `docs/HERMES.md` (approved by the owner, 2026-12-05). Plans 2–4 follow this one (end of file). Tickets: C-743 (task 0), C-744 (1–2), C-745 (3–5), C-746 (6), C-747 (7).

## Global Constraints

- This repository is public: no phone number, email, name or key in code, tests, fixtures or commits. Tests use
  `+1 555 01xx` handles only.
- A handle is never stored raw on the hub: `Texts.hash()` (HMAC, the hub's own salt), as `/api/text/settings` does.
- `/api/hermes/*` answers at home and on the tailnet only, never through the relay — the same gate as
  `/api/text/settings` (`api.ts` ~2879).
- Fail closed: no level known (hub down, stale cache over 10 min, unknown chat) means guest tools are refused.
- The owner's Hermes never loses access: the owner's handles stay in `BLUEBUBBLES_ALLOWED_USERS`.
- Never touch the live Hermes (`~/.hermes`) before Task 7, and Task 7 waits for the owner's word at that moment.
- Guest-visible lines are DRAFT.
- Commit by path; other sessions share this checkout (`git add -A` is forbidden).

## Review Focus

1. **A guest's tool call while the hub is unreachable** → refused, the chat gets one line, the owner's chat unaffected.
   (Task 5: `test_gate_fails_closed_when_hub_stale`.)
2. **An MCP tool named like an allowed one** (`mcp_daemons_daemons_ticket_new` vs `mcp_rover-song_…`) → allowed only
   by exact server prefix. (Task 5: `test_gate_matches_mcp_by_server_prefix`.)
3. **The owner in a family group** → Family level, household pool, no terminal. (Task 3: `test_group_takes_lowest_level`.)
4. **A request flood from one stranger** → one request, count rising, never more than 20 held.
   (Task 1: `it("keeps one request per handle and at most 20")`.)
5. **A person retyped while their chat is open** → their sessions are ended, the next text runs at the new level.
   (Task 4: `test_type_change_ends_sessions`.)

---

### Task 0: Spike — prove the four assumptions (throwaway)

**Files:** scratch only, under the session scratchpad (`HERMES_HOME=<scratch>/hermes-spike`). Nothing committed but a
result note.

- [ ] **Step 1:** Copy `~/.hermes/config.yaml` without `.env`, BlueBubbles and webhook, into the spike home; set the
  model to the Tiiny via LiteLLM as live does. Install a 40-line plugin that logs its hooks' kwargs.
- [ ] **Step 2: sender inside tools.** Drive two fake `MessageEvent`s from two handles through the gateway's
  `_handle_message` (or `hermes chat` with `HERMES_SESSION_USER_ID` set per turn). Pass: inside `pre_tool_call`,
  `get_session_env("HERMES_SESSION_USER_ID")` names the right handle for each, including on a tool run in a thread.
- [ ] **Step 3: blocking.** Return a block from `pre_tool_call` for `terminal` and for one MCP tool. Pass: neither runs
  and the model sees the block message.
- [ ] **Step 4: a memory provider per chat.** A second plugin registering a `MemoryProvider` whose
  `system_prompt_block()` returns the handle it was initialised for. Pass: two chats see different blocks, and with
  `memory_enabled: false` nothing of `memories/USER.md` reaches either prompt (log the system prompt).
- [ ] **Step 5: an attachment from the dispatch hook.** From `pre_gateway_dispatch`, send a PNG through the
  gateway's BlueBubbles adapter object (`gateway.adapters[...]`'s `send_image`), to a stub BlueBubbles server. Pass:
  the stub receives a multipart upload.
- [ ] **Step 6:** Write the result into `docs/HERMES.md` §8 step 0 (one line each: pass, or what failed). **If 2, 3 or
  4 fails, stop the plan and bring it to the owner** (fallback: approach C). Commit `docs/HERMES.md` only.

### Task 1: The hub's HERMES book

**Files:**
- Create: `server/src/damagotchi/hermesbook.ts`
- Test: `server/test/hermesbook.test.ts`
- Modify: `LAYOUT.md` (the damagotchi row names `hermesbook.ts`)

**Interfaces:**
- Consumes: `Texts.hash(raw)`, `Texts.standing(raw)` (`shared/texts.ts`); `Store` settings.
- Produces:
  ```ts
  type Tools = "owner" | "creative" | "chat";
  type Memory = "owner" | "household" | "personal" | "none";
  interface HType { id: string; name: string; tools: Tools; memory: Memory; notifyNewDaemon: boolean;
                    canSwitchDaemon: boolean; dailyLimit: number | null; web: boolean; unknownReply: "silent" | "line" }
  interface Person { id: string; name: string; type: string; handles: string[]; shown: string[];
                     notifyNewDaemon: boolean | null }
  interface HRequest { hash: string; shown: string; first: string; at: string; count: number }
  interface Who { known: boolean; level: HType | null; person: { id: string; name: string } | null;
                  pool: "owner" | "household" | `person-${string}` | null; form: number }
  class HermesBook {
    constructor(store: Store, texts: Texts)
    types(): HType[]; saveType(t: HType): void; deleteType(id: string): void      // throws on "owner" or in use
    people(): Person[]; addPerson(name: string, type: string, handle: { raw?: string; hash?: string }): Person
    setType(personId: string, type: string): void; removePerson(personId: string): void
    requests(): HRequest[]; hold(raw: string, text: string, now?: Date): HRequest; decline(hash: string): void
    who(handle: string, chat: string, members?: string[]): Who
    form(chat: string): number; setForm(chat: string, species: number | null): void
    version(): number                                                           // bumps on every write
  }
  const ROVERBYTE: number   // RoverByte's species id, from index_cards.json
  ```
- Kept as settings `hermes.types`, `hermes.people`, `hermes.requests`, `hermes.forms`, `hermes.version` (JSON).

- [ ] **Step 1: Write the failing tests** in `server/test/hermesbook.test.ts`, on a temp `Store`:
  - `it("starts with Owner, Family, Friend and Acquaintance")` — ids `owner|family|friend|acquaintance`; tools
    `owner|creative|creative|creative`; memory `owner|household|personal|none`; Family `notifyNewDaemon: true`.
  - `it("treats TEXTING's trainer handles as the Owner")` — `texts.trust("+1 555 0100")`; `who("+1 555 0100", c).level.id === "owner"`, `pool === "owner"`.
  - `it("knows a person by any of their handles")` — addPerson with two handles (phone, `kid@example.com`); both give the person; `shown` is `["…0101", "k…@example.com"]`.
  - `it("keeps one request per handle and at most 20")` — hold the same handle 3×: one request, `count 3`, `first` the first text cut to 280; 25 handles: 20 kept, oldest dropped.
  - `it("drops requests after 30 days")`.
  - `it("adds a person from a request and forgets the request")` — `addPerson(name, "friend", {hash})`.
  - `it("declining blocks the handle")` — afterwards `texts.standing(raw) === "blocked"` and `who().known === false`.
  - `it("gives a group the lowest level of its members")` — owner + family → level `family`, pool `household`;
    owner + family + friend → level `friend`, pool `null` (a group's pool is `household` only when every member is owner
    or family; `person-<id>` only in a one-to-one chat).
  - `it("refuses to delete Owner or a type in use")`.
  - `it("starts every chat as RoverByte")` — `form(chat) === ROVERBYTE`; `setForm(chat, 25)`; `setForm(chat, null)` returns to RoverByte.
  - `it("bumps the version on every write")`.
- [ ] **Step 2:** `cd server && npx vitest run test/hermesbook.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Implement `hermesbook.ts`. `shown`: a phone handle `…` + last four digits; an email first letter +
  `…@` + domain. Hash every handle with `texts.hash`. `members` in `who()` are raw handles; an unknown member makes
  `known: false` for the group.
- [ ] **Step 4:** Run it → PASS. Run the whole server suite (`npx vitest run`) → no new failures.
- [ ] **Step 5:** Commit `server/src/damagotchi/hermesbook.ts server/test/hermesbook.test.ts LAYOUT.md` —
  "C-744: the hub's HERMES book: types, people, requests, each chat's form".

### Task 2: `/api/hermes/*` on the hub

**Files:**
- Modify: `server/src/api.ts` (beside `/api/text/settings`)
- Test: `server/test/hermes_api.test.ts` (booted as `texting_api.test.ts` is, on a synthetic save)

**Interfaces:**
- Consumes: `HermesBook` (Task 1).
- Produces (all JSON; 403 through the relay or from outside; 400 on a missing field):
  - `GET  /api/hermes/who?handle=&chat=&members=a,b` → `Who`
  - `GET  /api/hermes/state` → `{ version, types, people, requests }` (people and requests carry `shown`, never raw)
  - `POST /api/hermes/request {handle, text}` → `HRequest`
  - `POST /api/hermes/people {name, type, hash}` → `Person`; `POST /api/hermes/people/<id> {type}`; `DELETE /api/hermes/people/<id>`
  - `POST /api/hermes/decline {hash}`
  - `POST /api/hermes/types` (an `HType`); `DELETE /api/hermes/types/<id>` (409 for Owner or in use)
  - `POST /api/hermes/form {chat, species | null}` → `{ form }`; `species` must be RoverByte or a daemon in `awayNow()` (409 otherwise)

- [ ] **Step 1: Write the failing tests:** `who` for owner/stranger; `request` then `state` shows it with `shown` and no
  raw digits (`expect(JSON.stringify(state)).not.toContain("5550123")`); add from the request; decline; type delete 409;
  form refuses a daemon not sent to the companion; every route 403 with the `x-companion-relay` header.
- [ ] **Step 2:** `npx vitest run test/hermes_api.test.ts` → FAIL.
- [ ] **Step 3:** Add the routes, one `HermesBook` made beside `texts` in `makeServer`.
- [ ] **Step 4:** → PASS; whole suite → no new failures.
- [ ] **Step 5:** Commit `server/src/api.ts server/test/hermes_api.test.ts` — "C-744: /api/hermes/*".

### Task 3: `daemons_levels` — the hub client and the level rules

**Files:**
- Create: `seer/hermes/plugin/daemons_levels/{__init__.py,plugin.yaml,hub.py,levels.py}`
- Test: `seer/hermes/plugin/tests/test_levels.py`, `tests/test_hub.py` (a stub hub on `http.server`)

**Interfaces:**
- Produces:
  ```python
  # hub.py
  class Hub:
      def __init__(self, url: str, key: str, ttl: float = 60.0, stale_after: float = 600.0): ...
      def who(self, handle: str, chat: str, members: list[str] | None = None) -> dict | None   # None = unknown/stale
      def state(self) -> dict | None
      def hold(self, handle: str, text: str) -> None
      def reachable(self) -> bool
  # levels.py
  CREATIVE_TOOLS: frozenset[str]       # chat, vision_analyze, text_to_speech, clarify, skills_list, skill_view
  CREATIVE_MCP: tuple[str, ...]        # "mcp_rover-song_", "mcp_music-video_", "mcp_rock-opera_", "mcp_pixelbyte_",
                                       # "mcp_rover-speak_", "mcp_sheet-notes_"  (exact prefixes: check Hermes's MCP naming in the spike)
  WEB_TOOLS: frozenset[str]            # web_search, web_extract
  def allowed(level: dict | None, tool: str) -> bool     # owner: True; None: False
  ```
- Hub URL and key from `~/.hermes/daemons-companion.json` (already there, 0600), as `daemons_mcp.py` reads it.

- [ ] **Step 1: Write the failing tests:** `test_owner_allows_everything`; `test_creative_refuses_terminal_files_code_cron_send_message_session_search_memory_browser`;
  `test_creative_allows_creative_mcp_only` (refuses `mcp_daemons_…`); `test_web_only_when_level_says`;
  `test_none_level_allows_nothing`; `test_hub_caches_60s`; `test_hub_returns_none_when_stale` (stub down for > `stale_after`);
  `test_group_takes_lowest_level` (stub answers as the hub's `who` does, plugin passes members through).
- [ ] **Step 2:** `cd seer/hermes/plugin && python3 -m pytest -q` → FAIL.
- [ ] **Step 3:** Implement; `urllib` only (no new dependency).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit the folder — "C-745: daemons_levels: the hub client and what each level may use".

### Task 4: `daemons_levels` — the door: requests, allow-list sync, type changes

**Files:** Create `seer/hermes/plugin/daemons_levels/door.py`; modify `__init__.py`; test `tests/test_door.py`.

**Interfaces:**
- Consumes: `Hub` (Task 3); Hermes's `pre_gateway_dispatch(event, gateway, session_store)` and `PairingStore`
  (`gateway/pairing.py`: `_approve_user`, `revoke`, `is_approved`).
- Produces: `def on_dispatch(event, gateway, session_store) -> dict | None`; `def sync_allowlist(hub, pairing, seen: dict[str, str]) -> None`
  (`seen`: hash → raw handle, kept in `~/.hermes/plugins/daemons_levels/seen.json`, 0600, never committed);
  `def end_sessions_of(handles: list[str], session_store) -> int`.

- [ ] **Step 1: Write the failing tests** with fake events and a fake pairing store:
  - `test_stranger_is_held_not_answered` → returns `{"action": "skip"}`, `hub.hold` called once.
  - `test_stranger_gets_one_line_when_type_says` (Acquaintance `unknownReply: "line"`) → one reply, DRAFT line from §5.
  - `test_known_guest_passes_through` → `None`.
  - `test_group_with_a_stranger_is_held` (one unknown member → the group is held as a request for that member).
  - `test_hub_down_refuses_guests_lets_owner_through`.
  - `test_sync_adds_approved_and_revokes_removed` (by hash, via `seen`).
  - `test_sync_revokes_guests_after_10_minutes_without_hub`.
  - `test_type_change_ends_sessions` (version moved and a person's level changed → `end_sessions_of` called for their handles).
- [ ] **Step 2:** → FAIL. **Step 3:** implement; a background thread runs `sync_allowlist` every 60 s.
- [ ] **Step 4:** → PASS. **Step 5:** Commit — "C-745: daemons_levels: strangers held, the allow-list follows the hub".

### Task 5: `daemons_levels` — the tool gate

**Files:** Create `daemons_levels/gate.py`; modify `__init__.py`; test `tests/test_gate.py`.

**Interfaces:** `def on_pre_tool_call(tool_name: str, args: dict, task_id: str = "", **kw) -> dict | None` — reads
`get_session_env("HERMES_SESSION_USER_ID")` and `..._CHAT_ID`; returns Hermes's block shape (as `get_pre_tool_call_block_message`
expects; confirm in the spike) with the DRAFT line "That's not something I can do over text 🐾".

- [ ] **Step 1: Write the failing tests:** `test_gate_refuses_terminal_for_family`; `test_gate_allows_rover_song_for_friend`;
  `test_gate_matches_mcp_by_server_prefix`; `test_gate_fails_closed_when_hub_stale`; `test_gate_owner_untouched`; `test_daily_limit_counts_creative_jobs` (the type's `dailyLimit` of creative MCP calls per person per day, counted in the plugin's state file; the next is refused with "I've made all I can for you today — more tomorrow 🎵", DRAFT);
  `test_gate_cli_session_untouched` (no platform set → owner at the keyboard).
- [ ] **Step 2–4:** fail, implement, pass. **Step 5:** Commit — "C-745: daemons_levels: the tool gate".

### Task 6: `daemons_pools` — memory by pool

**Files:** Create `seer/hermes/plugin/daemons_pools/{__init__.py,plugin.yaml,pools.py}`; test `tests/test_pools.py`;
create `seer/hermes/plugin/move_memory.py` (one-off: `memories/USER.md` + `MEMORY.md` → the owner pool).

**Interfaces:** a `MemoryProvider` (`agent/memory_provider.py`): `name() -> "daemons_pools"`, `initialize(session_id, **kw)`
resolves the pool from the session's user and chat through `Hub.who` (imports `daemons_levels.hub`); `system_prompt_block()`,
`prefetch()`, `sync_turn()`, and two tools `pool_remember(text)` / `pool_forget(text)`. Pools are files
`~/.hermes/pools/<pool>.md`, capped as built-in memory is (2200 + 1375 characters). Pool `None` → empty block, tools refused.

- [ ] **Step 1: Write the failing tests:** `test_owner_pool_only_in_owner_chat`; `test_household_never_in_owner_level_chat`;
  `test_friend_pool_is_their_own`; `test_acquaintance_has_no_pool_and_cannot_write`; `test_unknown_or_stale_is_no_pool`;
  `test_move_memory_is_idempotent_and_keeps_a_backup`.
- [ ] **Step 2–4:** fail, implement, pass. **Step 5:** Commit — "C-746: daemons_pools: each chat its own memory".

### Task 7: Install, switch on, prove it live (needs the owner's word first)

**Files:** Create `seer/hermes/plugin/install.sh` (links both plugins into `~/.hermes/plugins/`, writes nothing else);
modify `seer/hermes/README.md` (the levels, the install, the rollback).

- [ ] **Step 1:** Ask the owner before touching live Hermes; say what changes: the two plugins, `memory.memory_enabled`
  and `user_profile_enabled` false, `memory.provider: daemons_pools`, USER.md/MEMORY.md moved (backup kept).
- [ ] **Step 2:** Back up `~/.hermes/config.yaml` and `memories/` to `config.yaml.before-levels-<date>`; run `install.sh`,
  `move_memory.py`; set the config; restart the gateway as `restart_hermes_and_ace.sh` does.
- [ ] **Step 3: Prove it** with the owner's second handle or a test number the owner adds as Acquaintance: a stranger
  text lands in `/api/hermes/state` requests; added as Friend, "run `ls` for me" is refused, "make a short song about
  rain" makes a song; the owner's own chat still runs `terminal`; the gateway log is clean.
- [ ] **Step 4:** Commit `install.sh` and the README — "C-747: Hermes by level, switched on". Close the tickets with
  their commits (`tickets.py close`), mirror, and write the handoff.

---

## After this plan

- **Plan 2 — RoverByte's PERSPECTIVE and the commands** (HERMES.md §7; C-748, C-749, C-750): the command table (`speak`, *show me*,
  *which*, *become*, *back to RoverByte*, `@name:`), the form's card in `pre_llm_call`, the 30-minute return, the
  hub's song renderer (`GET /api/hermes/song?species=N`, `machine/wav.ts`), new-daemon texts.
- **Plan 3 — the HERMES area in EUDAIMONIA** (§6; E-55): PERSONA, PEOPLE, REQUESTS, TYPES, COMMANDS, on `/api/hermes/*`.
- **Plan 4 — the write-up** (C-751): what a Hermes plugin can do, and further plugins it opens.
Each is written when the one before it lands, from what it taught.
