# CHAT: writing to the daemons you have brought out

*C-795. Built; every word on its screens is DRAFT. The player's page is
[Chat with your daemons](https://github.com/CodeMusic/daemons-companion/wiki/Chat-with-your-daemons); the routes, field by
field, are in [Server API](https://github.com/CodeMusic/daemons-companion/wiki/Server-API#chat-c-795). This is how it works, for
someone changing it.*

**DAEMON › CHAT** lists every daemon out of the game, and any gone home that has something said. **The hub thinks**, as
that daemon: its own care, feelings, dream, bond and memory, whichever device carries it, or none (`factsOfDaemon` in
`api.ts`, `ownself.ts`). One daemon, one conversation, shared by every phone paired to the hub.

## 1. Where a conversation lives

In the hub's `texts` table (`shared/texts.ts`), the one [TEXTING](TEXTING.md) uses, as the rows whose sender **and** chat are
`app`. CHAT reads no other sender's rows, and the texting door refuses a sender called `app`, to write or to
forget; forgetting all of a daemon's texts there leaves the app's. The night reads that table
already, so what is written reaches the daemon's memory.

Two columns are CHAT's:

- **`turn`**, a turn's id: a UUID made on the phone, unique in the table. A turn sent twice is thought once and kept once.
- **`came`**, when a turn reached the hub, if that was after it was said. A page is in the order things were *said*; the night
  reads by when they *came*, since the night of the day a late one was said may be over.

A page is 40 turns. A message is at most 2,000 characters, an answer 4,000. A mind is handed the newest 12 turns or 2,000
words, whichever is less.

**Who is there is the save's to say.** A daemon is *home* (409) or *gone* (404) only when the whole save was read. A save that
cannot be read is *quiet* (503), and every conversation kept is still listed, by the name it had when last talked to
(setting `chat.met`).

## 2. Which mind answers

**On the hub, only minds at home, whatever the ring**, in turn: the Tiiny, by a model name that stays there; then the house: the hub's
endpoints at home, then its boards. Never n8n, never a cloud. A board reads 300 characters, so it is given the last two turns in a
line each, if there is room. Words unfit to say become the written line; only no words at all is *quiet*, and nothing is kept.

**On a phone**, THE MIND's ring for TALK decides, each mind waited on for 45 seconds (`platform/chatClient.ts`):

| ring | minds, in order |
|---|---|
| ANYWHERE | the hub, the player's own endpoint, this phone |
| AT HOME | the hub, that endpoint if it is at home, this phone |
| THIS PHONE | this phone |

The site has the hub alone. A hub lost in the last minute is asked last. *Home* and *gone* are answers: no other mind speaks for that
daemon. For the daemon the phone carries, the phone keeps a copy of its self from the hub; any other is told from its name and
INDEX entry. A phone hosting on its own has no CHAT, and nor does an older hub: the list says so.

### How far words go

- **A typed message** reaches a mind outside the house in one case: ANYWHERE, with an endpoint of the player's own that is out
  there. That endpoint is sent the last six turns.
- **THIS PHONE is about thinking.** The turn is still kept on the hub.
- **Away from home**, CHAT goes by the relay ([REMOTE](REMOTE.md)) only under ANYWHERE: it is the player's own n8n, which may keep
  what it carries. Under AT HOME and THIS PHONE, what is said, kept, read, dictated, spoken or sung of a chat goes to the hub's home address
  or the tailnet, or nowhere (`relayBarred` in `net.ts`, the ring read at each send, the answers waited for too). Out of reach that way is
  the hub out of reach: the phone answers, the turn is owed, kept pages are shown. Deleting carries no words, and may go by the
  relay. A spoken talk goes as TALK always did, but its turn, if the phone keeps it, goes by this rule.
- **Dictation** (`hearRing.ts`): ANYWHERE, the phone's ear, which may use Apple's servers where the phone cannot do it alone, else
  the hub's. AT HOME, the phone's only if it hears on the device, else the hub's. THIS PHONE, on the device or not at all. A recording the hub
  is asked to hear is marked `chat` (`meshHear`), so that the relay's rule above is kept for it too.
- **Speak** (`chatSay.ts`): ANYWHERE, any voice the hub has, n8n's too; AT HOME, the house's; THIS PHONE, the phone's own.
- **A song** about what was said: its words are always written at home. None under THIS PHONE.
- **What the daemon remembers** of a chat becomes part of its self, and goes where its self goes ([MIND](MIND.md)).

## 3. Offline, and turns owed

`state/chatTurns.ts`. A turn answered off the hub is **owed**: held in the app's documents (`chats/<daemon>.json`, two copies written in
turn) and sent to `/api/chat/keep`, oldest first, until the hub has it, by the way the ring allows then (2). It goes when the hub is reached, when the app opens or comes to
the front, and when CHAT is read. A daemon that is *gone*, or a turn refused, rests five minutes, then longer, up to an hour. At
most 200 are owed for one daemon.

If the hub's answer was only late, both have the turn: the id is the same, and **the hub's answer is the one shown**.

A message not answered yet, and the box's draft, are kept by `state/chatRoom.ts`. *Try again* sends the same words with the
same id.

**Leaving the companion** (*Pair again*, *Leave this companion*) gives what is owed four seconds to go home, then clears every conversation and its voices off the phone, sent or not; SETTINGS
says how many messages that would lose. The next household
never sees it.

## 4. Typed and spoken are one conversation

What is said to the carried daemon from a phone (hold to talk, TALK's wave, the lock screen) is a turn of its CHAT. `/api/ai/talk` takes
the phone's `turn`, and answers `keptFor`: whose conversation it was kept in, or null for none. Without it, the phone keeps the turn and
owes it. A board's talk, even through a phone, is not kept here; nor is a question to THE GUIDE or a book, or a word TALK acts on.

A spoken turn may be answered outside the house, as TALK always could; the lock screen's sends no ring, so the hub's own choice decides. **CHAT's turns are told only to a mind known to stay home**: this
phone, an endpoint at home, the Tiiny or the boards by a name that stays. Any other is sent only what was said aloud lately. So a talk
answered by a cloud does not recall what was typed.

## 5. Deleting

`POST /api/chat/forget` deletes the conversation's rows and clears the hub's short memory of talks, every device's, since a device may
have changed daemons. The voices the phone kept of its answers (`voiceFile.ts`, named `chat-<daemon>-`) go with it, and all of CHAT's
when it was deleted elsewhere or the companion is left. A talk's own recording (`talk:`) is not CHAT's, and stays. The phone deletes nothing until the hub has. What the daemon already remembers stays, and so does any copy
in a backup made before.

**The deletions count.** The hub counts every deletion ever made (setting `chat.forgot`), and gives it as `forgets` in `/api/mind`,
`/api/chat/forget` and the answer to a talk with a `turn`. A phone keeps the last it heard and sends it with each talk:

- a phone that hears a new number drops its spoken thread, CHAT's voices and every turn the hub already has, and reads again;
- a hub sent an old number ignores the history sent with it, which may be of the conversation deleted.

A turn being thought about at a delete is answered and not kept. Turns another phone still *owes* are kept when they arrive.

## 6. Colours

`app/tools/daemon-colours.py --write` takes the two colours that lead each sprite into `app/art/daemonColours.ts`.
`shared/ui/chatTheme.ts` makes the page, bubbles and words from them, light and dark: lightness moves, hue never does, and every word
reads at 4.5:1. After a sprite changes, run the tool again; `server/test/daemoncolours.test.ts` fails until it is.

**Size.** A message, the box and the meeting grow to twice their size with the phone's text size (`shared/ui/chatSize.ts`), where the
app's other words stop at 1.2. A message's words are `parts.tsx` `Words`, which leaves iOS the room to draw the last line.

## 7. The routes

All are a paired phone's or the site's; a board is refused.

| route | does |
|---|---|
| `GET /api/chats` | the list |
| `GET /api/chat` | a page of one |
| `POST /api/chat/say` | something said, answered and kept |
| `POST /api/chat/keep` | a turn answered elsewhere, kept |
| `POST /api/chat/forget` | a conversation deleted |

`/api/ai/talk`, `/api/ai/hear`, `/api/ai/speak`, `/api/sing/own` and `/api/mind` took new fields.

## 8. The files

| file | holds |
|---|---|
| `server/src/damagotchi/chat.ts` | the conversations: the list, a page, a turn thought and kept once, the deletions. MIND: handed its minds |
| `server/src/damagotchi/ownself.ts` | a daemon's own life over the household's day |
| `server/src/shared/texts.ts` | the table |
| `server/src/api.ts` | the routes; which minds (`chatMinds`); a spoken turn kept (`keepsTalk`) |
| `app/platform/chatClient.ts`, `chat.ts` | the rings, the owed turns, deleting, as plain code; and that given the app's connection and disk |
| `app/platform/mesh.ts`, `hearRing.ts` | a talk as a turn; which ear; the rings are `ring.ts` |
| `app/platform/chatSay.ts`, `chatVoice.ts` | Speak and Sing, one sound at a time (`app/sound/oneSound.ts`) |
| `app/sound/dictation.ts` | a dictation, from a tap to its words in the box |
| `app/platform/playerPicture.ts`, `copy.ts` | the player's picture, on that device only; Copy |
| `app/state/chatTurns.ts`, `chatRoom.ts`, `chatWords.ts`, `chatOpen.ts` | turns held; one conversation's state; its words; which is open |
| `app/damagotchi/chat/` | the screens. The app's shell draws the conversation over the companion's column, never the game's |

The tests are in `server/test/`: `chat`, `chatdraw`, `chathear`, `chatnet`, `chatroom`, `chattalk`, `chatturns`, `chatvoice`, `chatvoicefiles`, `daemoncolours`, `ownself`.
