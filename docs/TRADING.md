# Trading between players (C-218, C-219)

*Asked 2026-10-28: "a trading mechanism ... we send one daemon out to the app and another user can trade with -- it
would suggest we need to make some server on the hub that allows different users (with different saves) to connect,
which relates to the profile feature". Decided the same day by multiple choice; the choices are recorded below.*

## What was decided

| Question | Chosen | Why |
|---|---|---|
| How a trade works | **Send it AWAY, swap at SYNC.** A daemon already AWAY is offered on the hub; another player takes it with one of theirs; each player's next SYNC writes the daemon they receive into the slot their own left. | Nobody needs to be online at the same moment, and it runs on the save writing the companion already does (C-185's gift, C-184's marker). The game's own TRADE CENTER over an emulated link cable is a later ticket (C-221). |
| Two kinds | **TRADE IT** (it becomes theirs) or **LEND IT** (a loan both sides agree to). | A loan is the owner's to **call home** from the app. Each side then hands back the daemon it borrowed, as it is now, and gets its own back. |
| Rules | **As in FireRed.** The original trainer is kept (boosted experience, obedience up to your MARKS), CONTENT and CONTEXT trade freely, and **trade evolutions happen as a daemon arrives**. A loaned daemon does not trade-evolve. | It is FireRed's rule. Invariant 3 means the type chart is the same on both sides anyway. |
| Who can reach it | **The home network and the tailnet.** The hub (CoreMP135) is the exchange; nothing is on the internet. | Off the tailnet is decided (C-278, 2026-11-03): **`api.daemons.codemusic.ca` to roverbyteseer**, nearer release; decided first through a Cloudflare Tunnel, the door moved to the Mac mini's Apache by C-408 (2026-11-18). Proximity links: NFC and LoRa are designed in `docs/LINKS.md` (C-222, DRAFT), Bluetooth is C-246's. |
| Identity | **A player name plus the device's pairing; a password is optional**, and only for joining as the same player from a second device. | Kids may play: there is no email and nothing they must remember. |
| Fairness | **A daemon is locked while it is offered, and the swap is atomic.** | See below. |

## How it fits together

```
 the app / the site                 this player's companion                 THE EXCHANGE (the hub)
 YOU -> TRADE ---- /api/trade/* ---> tradelink.ts ---- /api/exchange/* ----> exchange.ts
                                     (the save: save/trade.ts)               players, offers, the ledger
 SYNC ----------- /api/sync -------> beforeSync: fetch the inbox,           inbox / handback / written
                                     hand back what a loan asks for
                                     core.sync -> writer.ts `trade`
                                     afterSync: tell the exchange
```

- **The exchange** (`server/src/commons/exchange.ts`) lives on the hub, in the hub companion's own store. Its **players** are
  names with device tokens (only each token's hash is kept) and an optional password (scrypt, never the password
  itself). A new player's device joins with an **invite code** made on the hub's site or on a paired phone: eight
  letters, used once, valid for fifteen minutes. Being on the tailnet is not enough to join.
- **A companion's link** (`server/src/game/tradelink.ts`) reaches the exchange **in the same process** when this companion
  is the hub, or **over the network** at the address set in TRADE's THE HUB (`trade.hub`). The app and the site only
  ever talk to their own companion.
- **The save's half** (`server/src/game/save/trade.ts`) reads an AWAY daemon's whole 80-byte record. The exchange gets the
  record and nothing else from the save. The writer (`syncSave`'s `trade` option) puts the arriving record into the slot
  the departing daemon left. The arriving daemon is set AWAY, marked for the game to finish on load (unusedRibbons
  bit 2, as C-184), and, in the party, given its level and stats.
- **Trades follow the game, not the file.** Every offer and delivery is keyed by the game's own identity (name, ID
  No., secret ID), so a delivery is written only into the game it was meant for, whichever save the companion is
  reading now (C-215).

## Fairness: no daemon kept and traded at once

- An offered daemon is in **one trade at a time**, and a borrowed one cannot be offered onward.
- **The swap is agreed in one write** of the exchange, so two players cannot both take the same offer.
- **The ledger**: once a daemon has left a game in a trade, that game cannot offer it again. A restored older save that
  still holds it is refused. A daemon that legitimately comes back (traded back, or a loan returned) belongs to its
  game again.
- **Each delivery is written once**: SYNC keeps what it wrote until the exchange has heard.
- **The game's lock** (DAEMONS T-467): the game will not bring a daemon on offer home. Until it does, the writer will
  not trade away a daemon the game has brought home, and that trade waits.

## Phases

1. **Profiles and trading on the tailnet** (C-218, C-219). Built 2026-10-28: the exchange, the link, the save
   writing, TRADE on the YOU tab (app and site), tests (`server/test/trade.test.ts`) and a run on two companions with
   synthetic saves. Still needed:
   - **The game's half (DAEMONS T-467)**: the lock while a daemon is offered, a received daemon finished on load (the
     INDEX, "FIRST MET: A TRADE"), and trade evolutions, with none for a loan.
   - ~~The phone hosting alone~~ (built: `app/platform/local.ts` trades through the hub named in THE HUB).
   - ~~Rate limits on join~~ (built: eight wrong tries from one address in ten minutes, then a pause).
2. **Pair trade evolutions** (DAEMONS T-468): two species that each evolve only when traded for the other. Design
   first, in the game's bible.
3. **Later**, each with its own ticket:
   - **Daemons meet and chat** (C-220): two daemons sent out appear together on the app or a device, and talk through
     the LLM modules, each in its own personality.
   - **The link cable** (C-221): the game's own TRADE CENTER, and link battles between two app emulators through the
     hub.
   - **A lobby beyond the tailnet** (C-222), plus proximity links over Bluetooth, LoRa and NFC. **The forward path**
     (decided 2026-10-28): for now a new player needs the tailnet, which is fine before a real release. For a launch
     with many players, **a multi-user exchange runs on roverbyteseer, on a codemusic subdomain over https**, and it
     talks to each home's inner hub (the CoreMP135), which keeps its own players, saves and devices. The incoming
     **Tiiny AI** gives roverbyteseer room for many requests and larger models, which C-220's chats would use. What
     already fits it: the exchange speaks HTTP with a per-player token, and a companion's THE HUB takes any address,
     so pointing it at the public exchange is a change of address. What it will need: https, accounts and abuse
     handling decided first (kids), and the home hub passing its players' trades through. **Made a decision
     2026-11-03 (C-278)**: `api.daemons.codemusic.ca` -> a **Cloudflare Tunnel** -> roverbyteseer, never the home hub.
     The tunnel dials out, so no port is opened and Cloudflare holds https and the abuse; roverbyteseer serves only
     what is shared (accounts, the exchange, friends, THE COMMONS, the Tiiny's AI), and a home hub keeps its devices,
     saves and settings and dials out to it. For beta testers before then, Tailscale Funnel on roverbyteseer.
     **Moved by C-408 (2026-11-18)**: the door is the Mac mini's Apache, which proxies the name to roverbyteseer as it
     does for n8n and PRAXIS (`docs/OPENING.md`); the tunnel stays possible as a fallback.
   - ~~**Friends and gifts** (C-223)~~ -- built 2026-10-29: a friends list, a gift with no return (an item or a daemon), and shared dreams.
   - **Battles** (C-224): one player's daemons against another's, through the hub, outside the link cable as well.

Every word the player reads is DRAFT.

## A daemon given (C-223, built 2026-10-29)

GIVE IT, beside TRADE IT and LEND IT, offers an AWAY daemon as a gift, to anyone or to one player, with nothing asked
back. Another player's TAKE IT accepts it, and nothing of theirs is offered. Then:
- **The giver's next SYNC** lets the daemon go. A box slot is emptied; a party member is removed and the party closed
  up behind it. The last daemon in a party is never given; that gift waits.
- **The receiver's next SYNC** writes the daemon into the first empty box slot, AWAY, the way a trade's arrives:
  TRADED_IN, marked for the game to finish on load, with no partner named. A full PC makes it wait.
- **The ledger** keeps a restored save from giving the same daemon again.

The exchange calls it kind `gift`. Its deliveries are `<id>:give` (the giver's, with no record) and `<id>:swap` (the
receiver's, with `out` 0).

## A daemon in the household's hoard (C-641, built 2026-11-30, DRAFT)

*The user, 2026-11-30, by multiple choice:* a daemon put in THE HOARD (THE AETHER, `docs/AETHER.md`) **moves** there -- it
leaves the party or the PC as a real trade does, so there is never a copy -- and anyone in the household can bring it into
their own game. It is a gift split in two and held between (`server/src/commons/exchange.ts`, `toHoard`, `fromHoard`):

| state | where the daemon is | what moves it on |
|---|---|---|
| LEAVING | still in its game, kept AWAY (`locked`) | that game's next SYNC writes a `give` (as a gift given): it leaves |
| HELD | in the household's hoard only, in no game; the LEDGER says it left that game | a member TAKES it into theirs |
| ARRIVING | reserved for one game; no one else may take it | that game's next SYNC writes a `swap` with nothing leaving: the first empty box |
| ARRIVED | in the taker's game, that game's again | -- |

Only a HELD daemon can be taken, so it is never in two games; a LEAVING one cannot also be offered in a trade, and a restored
save still holding it is refused. Its putter may call it off while LEAVING; its taker while ARRIVING (it goes back to HELD).
**It is a trade only across players** (*the user, 2026-12-01, by multiple choice*). Taken by **another member** it
arrives as a gift does -- GIFTED and TRADED_IN, so it trade-evolves, and under C-346's blank names when its putter is a
profile and the taker not their friend. Taken back by **the one who put it in**, it is their own coming home: the record
as it left, its names and original trainer kept, written as a loan's RETURN is (`arriving(..., { phase: "return" })`) --
no TRADED_IN, no GIFTED, no marker, so no trade evolution. The exchange's delivery carries `own: true`, the SYNC's
TradeIn `own`, and RECEIVED shows it as kind `own`, from THE HOARD (DRAFT). Which game it goes back into does not
matter: the same player is the same trainer.
On a home hub every player is the household; on THE COMMONS, only a home's own players. The companion's requests are
`/api/trade/hoard/put` (`{personality}`), `.../take` (`{id}`) and `.../calloff`, and `GET /api/trade` carries `hoard`;
the app's THE AETHER > THE HOARD > DAEMONS asks them. It needs the companion joined to THE EXCHANGE (YOU, TRADE).

## OUT TOGETHER: daemons that meet (C-220, first piece built 2026-10-28)

A player sends one AWAY daemon **out** (TRADE, OUT TOGETHER: SEND OUT). It stays out for twelve hours, until it is
called back, or until another one is sent in its place. Nothing leaves the game. A player whose daemon is out can
**MEET** any other daemon that is out, and the two talk in four short lines, taking turns. Both players see the meeting
afterwards on TRADE, with the two pictures facing each other (the last thirty meetings are kept).

- **Who says the lines.** On the hub, its Module LLM says each turn in the speaker's voice
  (`server/src/together.ts`). Every meeting uses one fixed setup (`MEET_SETUP`), so all meetings share a single
  thinker. A turn the module cannot start within the talk deadline uses a written line instead (DRAFT): the first
  meeting while that thinker is being set up, a busy module, or no module at all, as on a phone hosting alone. The
  goodbye is always written.
- **Routes.** On the exchange, `/api/exchange/{out,back,meet}`: `out` with a daemon sends it out, and `out` without
  one lists who is out and the meetings. On a companion, `/api/trade/{out,back,meet}`, where `out` takes the
  `personality` of an AWAY daemon in this save. `GET /api/trade` carries `out`.
- **Not yet.** Meetings work within one home only; THE COMMONS does not carry them. The boards do not show meetings
  yet. Meetings within a home now also happen on their own: every quarter hour the hub meets two daemons that are out
  together, one pair at a time, and not the same two again within six hours.

## Dreams shared (C-223, first piece built 2026-10-29)

SHARE on a dream (DAEMON, DREAMS) tells it to the other players at home. TRADE's DREAMS SHARED lists the dreams, the
newest first, each with its daemon's picture. A player can UNSHARE their own. Each player keeps at most three shared,
the hub keeps forty, and the same dream cannot be shared twice. The exchange's routes are `dreams`, `share` and
`unshare`; on a companion they are `/api/trade/share` (a dream's `id`) and `/api/trade/unshare`. Sharing works within
one home only, as OUT TOGETHER does.

## THE COMMONS: trading between homes (C-222, first round built 2026-10-28)

*Decided by multiple choice, 2026-10-28: through the home hub; the home hub vouches for its players; friends only;
built and run on the tailnet first.*

```
 a player's phone / device ──> its HOME HUB (CoreMP135) ──> THE COMMONS (roverbyteseer:4750, tailnet only)
                                players, saves, devices      homes, friends, the trades between homes
```

- **Homes, not people.** A hub registers its home once (THE COMMONS card on the hub's TRADE: the commons' address
  and the home's name). It waits until **the keeper approves it on the commons' own machine**
  (`hub/commons.sh homes`, then `hub/commons.sh approve h1`).
- **The hub vouches for its players.** The first time a player trades on the commons, the hub asks for a token for
  them, and they appear there as "KIT · KIT HOUSE". No password, nothing personal.
- **Friends only.** Each approved home has a friend code. One home asks with the other's code, and the other accepts
  on its hub. Until then neither sees the other's players or offers.
- **Devices never change address.** Phones and boards go on talking only to their hub. The hub's exchange shows the
  friends' offers beside the home's own (their ids begin `c:`), and passes every request for one to the commons. An
  offer is made to THIS HOME or to FRIENDS' HOMES. SYNC fetches both inboxes.
- **If the commons does not answer**, the home's own trading goes on as before.
- **Battles go the same way** (C-422, DRAFT): a friend's home's players are listed in BATTLE beside the home's own (as
  "KIT · KIT HOUSE", their ids `c:`), live when they are online and by CHALLENGE (C-421) when not -- to one of them, or
  open to FRIENDS' HOMES. The commons fights it in its own arena (`battleroute.ts` `exchangeBattle`, within the same
  reach as trades), and each home gives its own daemon its experience. The home asks the commons who is online at
  most four seconds at a time; a commons that does not answer leaves the home's own battles as they were. Tested in
  `server/test/battle_commons.test.ts`: three homes over HTTP, two friends battling live and by challenge, the
  stranger seeing neither.
- **Code:** `server/src/commons/commons.ts` (homes, approval, friends, reach), `commons_api.ts` and `commons_main.ts` (its
  own HTTP server and database), `commonslink.ts` (the hub's side), and `keys.ts`. Trades are `exchange.ts`'s, with a
  reach rule. Tested end to end in `server/test/commons.test.ts`: two homes over HTTP, approved, friends, traded, each
  SYNC writing its own save.

### Running the commons on roverbyteseer

It runs as roverbyteseer's `roverbyte` user, beside its other services, from a checkout at
`~/Projects/daemons-companion`, under the LaunchAgent `ca.codemusic.daemons.commons`. It listens on the machine's
tailnet address only (port 4750): neither the internet nor the house's network reaches it, until accounts and abuse
are decided (C-226).

```sh
hub/commons.sh install      # once: npm ci, the LaunchAgent, started now and at login
hub/commons.sh update       # pull, npm ci, restart
hub/commons.sh homes        # the keeper's list;  hub/commons.sh approve h1  lets a home in
```

### Where it goes next (the user, 2026-10-28)

- **No Tailscale for a player** (C-228): install the app, choose your ROM, make an account, and it all works. Devices
  ship pre-flashed, and the app updates their firmware over the air.
- **Personal accounts** (C-226), once security allows, most likely on a cloud service with security groups. The
  commons moves there from roverbyteseer, which first serves internal testing with the Tiiny AI.
- **A lobby like Nintendo's** (C-227): friends, invite codes and players detected nearby, safe for kids.

## Daemons meeting (C-220)

*The user, 2026-10-29, by multiple choice: in the app and on a device; three ways to meet (an invitation to a friend's
daemon, devices near each other, during a trade); lines written by the model and filtered, no player text.*

- **OUT TOGETHER** (the iOS lane's, `together.ts`): an AWAY daemon sent out for twelve hours meets another player's,
  four short lines; the hub also meets two out together on its own each quarter hour.
- **The filter** (`meetsafe.ts`): every line the model writes passes it or a written line is said instead -- no way out
  of the game, nothing about a person, nothing rude, no made-up name, at most 120 letters. Shared dreams (C-223) too.
- **The trade hello**: when a trade or loan is agreed, its two daemons meet once.
- **Across THE COMMONS**: a daemon sent out is out at home and on the commons; friends' homes' daemons out are listed
  beside the home's and met on the commons, which also meets friends' daemons on its own. The commons' lines come
  from an OpenAI-compatible model named in `commons.env` beside its database (roverbyteseer's LiteLLM; the Tiiny AI
  later) -- never in this repository -- or are written when none is named.
- **Next**: the boards (C-245) and meeting nearby (C-246), the hardware lane's.

## An item given (C-223)

GIVE AN ITEM offers up to 99 of an item from the bag's ITEMS or BALLS pockets, or from the PC. Key items, berries and PLUGINs are never offered: in the game, a berry or a PLUGIN added to the bag brings its case with it. Nothing comes back. Once someone takes it, the giver's next SYNC removes the items: from the bag first (its quantities are XOR the low 16 bits of the encryption key, and an emptied slot closes up), then from the PC. **Only after that write** does the receiver's next SYNC put them in their PC: stacked onto the same item while the total stays at or under 999, else in the first empty slot, else it waits. The giver can call it off until their SYNC has removed it. A restored save could give the same item twice, because items, unlike daemons, have no identity. It works once `profile_layout.json` names the PC's items (`pc_items`); without that, nothing is written.

## In the household: swap, a shared space, care seen on both (C-327, server built 2026-11-11, DRAFT)

*The user, 2026-11-11: "many of them should work not just to another account but within the house-hold".* Between one
home's own devices (the phone is one, by its widget's id) nothing goes through the exchange and nothing is written to
the save -- `server/src/devices/household.ts`, answered by the hub and by a phone alone (`routes.ts`):

| | Request | What it does |
|---|---|---|
| Who carries whom | `GET /api/household` | `carrying` (device id -> its daemon), `unplaced` (away, in no device), `spaces` |
| SWAP | `POST /api/household/swap` `{ a?, b }` | the two devices exchange daemons; one carrying none takes the other's. `a` is the asker (`?device=` / `x-device`) when left out |
| TOGETHER | `POST /api/household/together` `{ a?, b }` | the two daemons share one space for twelve hours; a device is in one space at a time |
| Apart | `POST /api/household/apart` `{ device? }` | ends the asker's space |

While in a space, every device's `GET /api/device/state` carries **`together`**: `{ device, side, since, until,
daemon: { slot, species, name, nickname, level, art, artKey }, care }` -- `side` is where **its own** daemon stands
(`left` for `a`, `right` for `b`), the other on the other side; `daemon.art` is fetched as the device's own is.
`care` is the last care given on either device in the last 90 seconds, `{ kind: feed|water|train, by, at, mine }`, or
null: each device draws it once per `at` -- C-302's PROVISION for the kind in the middle, a daemon either side eating.
A care given on either counts for **both** daemons' bonds (within each one's nine a day).

## The link cable: the spike (C-221, 2026-11-12)

*The question: can the app's game -- EmulatorJS's mGBA core in a web view, one per phone -- be joined to another
player's, so FireRed's own TRADE CENTER and link battles work through the hub?* **Not as it stands.** What was found:

- **The core has no link to give.** mGBA links games only on one computer ("Local (same computer) link cable support";
  networked play is under *Planned features* in its README). Its networked link is mGBA issue #2379, open since 2021,
  aimed at 0.12 and not shipped; the maintainer is rewriting the multiplayer code for it.
- **RetroArch's netplay is not a cable.** It runs one game on two machines in step and sends the inputs; its FAQ says
  GBA netplay is not possible with it. EmulatorJS's netplay is the same idea, and the app turns it off.
- **Two games in one core does exist.** *mGBA Splitscreen* (libretro, MPL 2.0, github.com/Spuds0588/mgba-splitscreen)
  runs 2-4 GBA instances inside one core, joined by mGBA's own lockstep link driver, so the games' own link menus work.
  Afterplay's online link cable is this shape: the **host runs both games** (mGBA Dual, `gba_link_2p`), the other
  player sees their game streamed and sends only their buttons; both games start from their last in-game save and save
  states are off for the session. Whether FireRed's trade runs clean on it is not documented.

**The ways forward** (the choice is the user's):

1. **The hub runs both games** (the Afterplay shape): mGBA, linked locally, on roverbyteseer; each phone sends its
   buttons and is sent its screen. The games' own TRADE CENTER and link battles, unchanged. The cost: a video stream per
   player (the tailnet, then C-278), latency in a battle, and both saves carried to the hub and back at the session's
   ends (C-188's mirror already does the carrying).
2. **A link of our own in the core**: the EmulatorJS mGBA core rebuilt to wasm with a link driver whose transfers go over
   a socket through the hub, in lockstep. Each phone keeps its own game and its own screen. The cost: our own core
   build, kept against EmulatorJS's releases, and the lockstep timing over a network that mGBA itself has not finished.
3. **No cable**: the trade stays AWAY-and-SYNC (C-219), battles stay C-224's own, and the TRADE CENTER is drawn in the
   companion instead. Nothing new to run.
4. **Wait for mGBA 0.12** and take its networked link into the core when it lands.

**Chosen 2026-11-12: 1, the hub runs both games.** *The first step the same day*: `seer/linkhost/` -- mGBA 0.10.5's
lockstep cable, two games headless on one machine, each screen and its buttons over HTTP -- and on it CONTENT and
CONTEXT (DEBUG builds, copies of their saves) met at the Cable Club, entered the TRADE CENTER and traded DEADLOCK for
CODEMUSAI; both saves hold the trade. Next: on roverbyteseer, and each screen in the app's GAME tab.

*Recommended: 1, as a spike on roverbyteseer first -- two games, one trade, played from two browsers -- because it
needs nothing of the core changed and is how the one product doing this does it.*
