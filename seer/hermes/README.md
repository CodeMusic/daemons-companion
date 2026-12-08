# Hermes, behind the hub (C-699)

[Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research's open agent) runs on roverbyteseer and
thinks with the Tiiny, through roverbyteseer's LiteLLM. `daemons_mcp.py` is the one door it has into the household's
DAEMONS: an MCP server over stdio, with no dependencies beyond Python 3.9.

## What it can do

| tool | what it does | changes anything? |
|---|---|---|
| `daemons_meetings` | the recent meetings, each with its summary and its **open** action items | no |
| `daemons_meeting` | one meeting whole (its transcript only when asked) | no |
| `daemons_today` | the day as the app's front page shows it: the carried daemon, the day, the season | no |
| `daemons_ticket` | one ticket from Redmine | no |
| `daemons_lane_tickets` | a lane's open tickets | no |
| `daemons_waiting_on_you` | the questions the lanes have put to you in Redmine, still unanswered | no |
| `daemons_action` | a meeting's action item ticked done, or open again | **on the hub** |
| `daemons_ticket_new` | a new ticket, as lane `hermes` | **in Redmine**, only with its own lane key, ten a day at most |

**Never**: a paid model (this server calls no model at all), a device, driver or motor (DAEMONS EMBODIED's gate),
or a message sent on your behalf. Nothing personal goes into a ticket.

## Setting it up

1. **Pair it with the hub**, once: make a PAIR code on the hub (THE ENGINE ROOM, or the app's pairing), then on
   roverbyteseer:
   ```sh
   python3 seer/hermes/daemons_mcp.py pair 123456
   ```
   Its own key is kept in `~/.hermes/daemons-companion.json` (0600), outside every repository. Forget **Hermes** in the
   hub's paired list to stop it at once.
2. **Give it a lane of its own** (optional; without one it reads tickets but never opens one): a Redmine user
   `lane-hermes`, and its key as `REDMINE_KEY_HERMES=` in `~/.redmine.env`.
3. **Register it with Hermes**, then restart Hermes's gateway:
   ```sh
   hermes mcp add daemons --command python3 --args "$HOME/Projects/daemons-companion/seer/hermes/daemons_mcp.py"
   ```
4. Check what it can reach: `python3 seer/hermes/daemons_mcp.py check`.

Settings, from the environment: `DAEMONS_HUB` (default `http://daemons-hearth:4730`), `DAEMONS_REPO` (default
`~/Projects/DAEMONS`, for `tools/tickets.py` as its `origin/main` has it, copied to `~/.hermes/daemons-tools`), `DAEMONS_HERMES_KEYFILE`. Its log is `~/.hermes/logs/daemons-mcp.log`.

## Hermes by level (C-743 to C-747; `docs/HERMES.md`)

Who may text Hermes, and what each one may use, is kept on the hub (`/api/hermes/*`, home and tailnet only). The Owner
is TEXTING's trainer list; everyone else is a person the Owner added as Family, Friend or Acquaintance, and a stranger's
first text waits as a request. Two plugins carry it into Hermes: `plugin/daemons_levels` (the door and the tool gate,
failing closed when the hub cannot answer) and `plugin/daemons_pools` (each chat only its own memory pool).

**Install** (on the machine Hermes runs on, after the hub is deployed with `/api/hermes/*`):

1. Back up `~/.hermes/config.yaml`, `~/.hermes/.env` and `~/.hermes/memories/`.
2. `seer/hermes/plugin/install.sh` (copies both plugins into `~/.hermes/plugins/`).
3. `python3 seer/hermes/plugin/move_memory.py --write` (Hermes's own memory into the Owner's pool, a backup kept).
4. In `config.yaml`: `memory.memory_enabled: false`, `memory.user_profile_enabled: false`,
   `memory.provider: daemons_pools`, `memory.nudge_interval: 0`, `skills.creation_nudge_interval: 0`, and
   `daemons_levels` under `plugins.enabled`. In `.env`: `DAEMONS_LEVELS_MEDIA_DIRS` names ACE-Step's output folders.
5. The Owner's handles on TEXTING's trainer list (`POST /api/text/settings {"trainer": ...}`) and in
   `BLUEBUBBLES_ALLOWED_USERS` exactly as BlueBubbles sends them.
6. `launchctl kickstart -k gui/$(id -u)/ai.hermes.gateway`; `hermes plugins list` shows `daemons_levels` enabled and
   `hermes memory status` shows `daemons_pools`. After every Hermes update, check both again.

**Rollback**: put back the three backups, remove the two folders from `~/.hermes/plugins/`, restart the gateway.

**The commands** (C-748 to C-750; `docs/HERMES.md` 7) are answered by the plugin, without the model: `speak <words>`,
*show me what you look like*, *sing your song*, *which daemons*, `become <name>`, *back to RoverByte*, `@name: ...` for
one message, and stopping the new-daemon texts. **Updating**: deploy the hub first, copy `~/.hermes/plugins/daemons_levels`
aside, run `install.sh`, restart the gateway. To go back, put that copy in place and restart; the newer hub still serves
the older plugin.

**Email** (C-769; `docs/HERMES.md` 11): `python3 seer/hermes/plugin/mail_setup.py` takes an inbox's app password and tries
it, `--check` tries those it has, `--remove ADDRESS` takes one out. Restart the gateway after. With none, email is off.

**The project's daemons** (C-767; `docs/HERMES.md` 13): `~/.daemons-text.json`, mode 0600, `{"key": "<64 random hex digits>",
"account": "<an admin's name on EUDAIMONIA>"}`, on the machine that runs Hermes, EUDAIMONIA and FIELDS. Without it only the ticket
commands work. Deleting it turns the rest off at once. What the Owner can text is in the wiki, *Texting RoverByte*.

## The morning brief

Every day at 07:30 Hermes sends a text to its iMessage home chat (BlueBubbles): the day, the meetings since yesterday
with their open action items, what is still open from earlier in the week, and the questions waiting on you in Redmine.
**No model writes it**: `daemons_mcp.py brief` writes the words, and the job delivers them as they are (`--no-agent`), so
nothing of a meeting goes to any model on the way (C-726). Try it with `python3 seer/hermes/daemons_mcp.py brief`.

Set it up (once, on roverbyteseer):
```sh
cp seer/hermes/daemons_brief.py ~/.hermes/scripts/
hermes cron create "30 7 * * *" --name "DAEMONS morning brief" --script daemons_brief.py --no-agent --deliver bluebubbles
```
`hermes cron list` shows it; `hermes cron pause <id>` stops it.
