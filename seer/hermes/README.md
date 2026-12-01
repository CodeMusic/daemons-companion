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
| `daemons_action` | a meeting's action item ticked done, or open again | **on the hub** |
| `daemons_ticket_new` | a new ticket, as lane `hermes` | **in Redmine**, and only with its own lane key |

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
`~/Projects/DAEMONS`, for `tools/tickets.py`), `DAEMONS_HERMES_KEYFILE`. Its log is `~/.hermes/logs/daemons-mcp.log`.

## Next (C-699)

A morning brief as one of Hermes's scheduled jobs -- yesterday's meetings and their open action items, and the lanes'
tickets waiting on you -- sent over Hermes's own messaging gateway, once you say where it should go.
