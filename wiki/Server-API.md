# Server API

The companion's server answers on <http://127.0.0.1:4730>: JSON in, JSON out. The code is
[`server/src/api.ts`](https://github.com/CodeMusic/daemons-companion/blob/main/server/src/api.ts), and
[`server/src/routes.ts`](https://github.com/CodeMusic/daemons-companion/blob/main/server/src/routes.ts) for the
requests a phone hosting on its own answers the same way (C-111) -- marked *alone too* below.

## Who may ask

- **This machine** may ask anything.
- **Another machine on your network** (with `host` at `0.0.0.0`, see [Settings](Settings)) reaches only the device
  routes (the board's side of the Devices table below), the two voice routes (`/api/ai/talk`, `/api/ai/speak`) and the
  art -- unless it is a **paired phone**, whose key (`Authorization: Bearer <key>`) opens everything but what is this
  machine's own.
- **Through the relay** ([Away from home](Away-from-home)), a paired phone reaches everything but what is this
  machine's own, and a board reaches only the device routes, with the key it was given down its cable. Pairing is
  refused.
- **This machine's own**, never through the relay: `/api/pair/code`, `/api/pair/phones`, `/api/pair/forget`,
  `/api/settings/network`, `/api/settings/pick`, `/api/settings/reveal`, `/api/settings/relay`, `/api/settings/home`,
  and THE BACKUP's `/api/settings/backup...` (below).
- **Home Assistant's door**, `/ollama/<key>/...`, answers only the key in its address, and never through the relay
  ([below](#home-assistants-conversation-agent)).
- **A meeting or a voice note** (`/api/device/meeting/...`, `/api/device/voicenote`) is taken only from a board with
  its own key (handed to it down its cable), a paired phone, or this machine -- never on an `x-device` anyone on the
  network could claim.
- **YOUR SAVES, the mirror and the testing builds** (`/api/saves...`, `/api/save/mirror`, `/api/game/debug...`) answer
  this machine or a paired phone, never a board; the testing builds never through the relay either.
- **THE EXCHANGE**, `/api/exchange/...`, answers the home network and the tailnet, never the relay
  ([below](#trading)).

A device names itself with an `x-device` header, or `?device=` through the relay.

**From a browser**, a request must come from a page of the companion's own (its `Origin`) and name an address of the
companion's (its `Host`); anything else is refused with 403, so no other web page can drive it. A request body is JSON
of at most 4 MB: a bigger one is refused with 413, and one that is not JSON with 400.

## The day, goals and the walk

| route | what it does |
|---|---|
| `GET /api/today` | the day (colour, note, virtue over its shadow), the season of the daemon's edition, and the one next step (*alone too*) |
| `GET /api/goals` | every goal, its sub-items and steps (*alone too*) |
| `POST /api/goals` | `{title, breakdown?: true}` -- a goal, broken down when asked |
| `GET`/`POST /api/goal` | the one goal (`{title, replace?}`), its milestones and steps (*alone too*) |
| `POST /api/goal/step` | `{text, milestone?}` -- a step, in a milestone if one is named (*alone too*) |
| `POST /api/goal/milestone` | `{title}` -- a milestone (*alone too*) |
| `POST /api/goal/remove` | `{step}` or `{milestone}` (*alone too*) |
| `POST /api/steps/:id/done` (`/undo`) | tick a step off, or undo it (*alone too*) |
| `GET`/`POST /api/walk` | the walking goal and today's steps (*alone too*) |
| `GET /api/where` | C-174: a watch's fixes, the newest first (`?device=`), and the distance walked since `?since=` (*alone too*) |
| `POST /api/where/find` | `{id, stop?}` -- FIND IT: that watch asked to say HERE and sound until it has a fix; `stop: true` takes the ask back (*alone too*) |

## The game

| route | what it does |
|---|---|
| `GET /api/party` | the party of the configured save copy (*alone too*) |
| `GET /api/profile` | the save's trainer, the player's choice and rival, play time, money, shoes, INDEX counts, MARKS and their wisdom, ROOTS, the DIPLOMA, OPUS, the places visited, the groves found, where it was saved, whether it is the companion's game -- and `casino`: what the CASINO has won or lost since the last SYNC (`pending`, `spins`, `balance`) and who is at the reels now (`table`) (*alone too*) |
| `GET /api/accents` | C-349: the game's colours the save has unlocked -- `here`, the place it was saved in (or none), and `unlocked`, each place saved in or reached with its `deep`, `main`, `light` and `spark` (and `breathe` for a place that breathes); places saved in are remembered by the hub (*alone too*) |
| `GET /api/index` | the save's INDEX: seen and bound, each entry, OPUS's margins, and each entry's NATIVE lines (*alone too*) |
| `GET /api/species/:id` | one daemon's name, types, category and its edition's INDEX entry (*alone too*) |
| `GET /api/notebook` | the NOTEBOOK pages the save holds, by section: each page's words, its kind (a song is `song`, with its key, notes and frames), whether it is still unread in the game, where it was found, and its link where the game draws a QR code; and the twelve key colours and the outline the SONGBOOK's staff is drawn in (*alone too*) |
| `GET /api/quotations` | THE BOOK OF QUOTATIONS, as far as summoning and the daemons held have filled it: a section a type with its key and style, and each line of daemons with how much of each verse has been heard or is known (with no save, those summoned only) |
| `GET /api/progress` | GAME EVENTS -- every row held, not yet (and then unnamed) or unknown -- and CALLOW SCHOOL: the floors stood on, the TEXTBOOK, the DIPLOMA, the best and last mark, the sittings and the grade (*alone too*) |
| `GET /api/play` | the instrument the save's edition plays (the HARP for CONTENT, the FLUTE for CONTEXT), whether the save holds it yet, and each song learned or only heard; `?preview=1`, for a check, as if held with every song learned (*alone too*) C-419 (3): `summonable`, the daemons the INDEX has seen, whose OPENINGS (songs.json's `summons`) PLAY FREELY listens for, and `summoned`, those that have come C-485: `knows`, how much of its own verse each daemon the player holds knows (0..1; one not held sings its own verse as not yet learned), and `shiny`, those whose song a shiny sings |
| `POST /api/play/summoned` | `{species}` -- a daemon came to its song in PLAY FREELY (C-419 (3), DAEMONS T-598): kept once, only one the INDEX has seen, with the most of its own verse it has known as it came (C-485); `{species, name, share, quotation, summoned}` -- `share` the hub's count (0 for one the player does not hold), `quotation` its verse's words whole once `share` is 1, else null (*alone too*) |
| `GET /api/daemicom` | DAEMONS T-622: the DAEMICOM's four books, whole, with or without a save: `{books: [{id, title, lines, draft, cover, sections}]}`, `id` one of `lore`, `daemicom`, `familiars`, `talismans` (*alone too*) |
| `GET /api/guide` | whether the save has found THE GUIDE, and once it has, the book by part and chapter, with its title and author for a screen to set over the cover (*alone too*) |
| `GET /api/books`, `GET /api/book?book=&n=` | C-208: the books the save holds, as a watch's BOOKS reads them -- the shelf and its chapters, then one chapter; never `?preview` (*alone too*) |
| `GET /api/book/recording?book=&title=` | C-331: a book's own recording of one chapter, as raw 16 kHz 16-bit mono samples, cut once from its published reading -- THE GUIDE and THE SUBTLE LAYER only; 404 when the chapter has none, and the watch reads it in the INDEX voice instead |
| `GET /api/index/list`, `GET /api/index/entry?species=` | C-199: THE INDEX as a watch reads it -- every daemon met, a line each, with the counts seen and bound; then one entry, its kind, types, words and OPUS's margin (*alone too*) |
| `GET /api/dreams` | C-200: the dream journal, the newest first (*alone too*) |
| `GET /api/journals`, `GET`/`POST /api/journal` | C-298: the JOURNALs; POST `{title, kind}` starts one, `kind` `standard` or `dream` (C-356) (*alone too*) |
| `POST /api/journal/entry`, `/entry/remove`, `/rename`, `/remove` | an entry written or removed, a journal renamed or removed (*alone too*) |
| `GET`/`POST /api/notes` | C-631: your own NOTES and lists, apart from the game's NOTEBOOK; POST `{id?, title?, body, sort: note\|list, tongue: words\|emoji, pinned?, inHoard?}` keeps one, only the fields sent changing (*alone too*) |
| `POST /api/notes/tick`, `/remove`, `/import` | a list's line ticked (`{id, line}`), a note let go, or notes brought in from the phone (`{notes: [{name, text, tongue?}], inHoard?}`); on the hub a note marked `inHoard` is kept in THE HOARD as a file of its own (*alone too*) |
| `GET /api/progression` | C-622: JOURNEY PROGRESSION -- the level and rank from ARETE, the streak, the main quests (the goals, each milestone a chapter), the side quests and the latest awards (*alone too*) |
| `POST /api/journal/summarize`, `/again`, `/plain` | a chapter written by the house's mind (a dream journal's told as dreams, with `signing` for its signs, C-356), tried again, or laid out as written |
| `POST /api/journal/signs` | C-356: READ THE SIGNS -- `{journal, entry}` or `{journal, chapter}`; the four books' lexicon read by the quick thinker, or alone the lexicon's own readings |
| `GET /api/soundings` | C-195: each daemon away, when it was last heard and how it was doing (*alone too*) |
| `GET /api/planner`, `GET /api/planner/wild?place=` | C-191: THE ROAD AHEAD, up to the next step and nothing past it; then one open place's wild daemons (*alone too*) |
| `GET /api/reads` | C-203: the companion's own log of THE SUBTLE LAYER's reads and leans -- `held` (the save has found the book; nothing else matters before), how many reads were given and landed, leans told and landed, and the last ten reads, each with its line, when it landed, or `open` while it still can (*alone too*) |
| `POST /api/subtle/ask` | C-229: `{text, mode: ask|voices, turn}` (or `audioBase64`) -- THE SUBTLE LAYER answers: `line` (its nearest page's own sentence, or the hub's module saying it), `back` (a question back), or `asking` (TWO VOICES); `answer` the whole, read aloud where the voice is (*a phone alone: the book's own line*) |
| `GET /api/subtle/today`, `POST /api/subtle/today` | C-230: the book's question of the day (`question`, `centre`, `note`, `word`, today's `answer`); POST `{text}` keeps the answer in the journal, one a day (*alone too*) |
| `GET /api/subtle/journal` | C-230: what was answered, newest first, with the day and the centre (*alone too*) |
| `GET /api/arcana/today`, `GET /api/arcana/draw?count=1\|3&pick=&spread=` | C-232: THE SUBTLE LAYER's cards, once the book is held -- the day's card (the same all day for the save's trainer), or a fresh draw: one, or three with no card twice. C-273: `pick` is `reason`, `instinct` or `both` (the default), and `spread=mbs` places the three MIND BODY SPIRIT rather than PAST PRESENT FUTURE. Each `{n, roman, side: reason\|instinct, keyword, phrase, prophecy, name, species, shiny, art, face, at?}` -- `phrase` the short words on the face, `prophecy` the app's words under it (C-272), `face` `/art/arcana/<side>[_shiny].png`, `at` its place in a spread; every card's back is `/art/arcana/back.png`. Open to the boards (*alone too*) |
| `GET /api/subtle` | whether the save has found THE SUBTLE LAYER, and once it has, the book by section and page, each page's paragraphs in their voice (`telling` or `asking`) and its picture's frames; `?preview=1`, for a check, as if found (*alone too*) |
| `GET /api/marks` | each MARK's and understanding's words, colours and towns -- no save needed (*alone too*) |
| `GET /api/regions` | the two region maps' cells -- no save needed (*alone too*) |
| `GET /api/groves` | the groves' universes, signs and who lives in each -- no save needed (*alone too*) |
| `GET /api/school` | CALLOW SCHOOL's floors, syllabi, boards and the paper -- no save needed (*alone too*) |
| `POST /api/sync` | **SYNC**: read the save, bring a daemon across or home, link the save the first time, and write in the meetings, the experience earned and what the boards' CASINO won or lost (the money kept between 0 and 999999); and the trades -- what the exchange sent fetched first, each written into the slot its own left, TRADING set on every daemon in a trade, the exchange told after ([Trading](#trading)) -- and `arrivals`, what it brought for RECEIVED (each with its kind, its name, its species and who it is from), and `heard`, the count below (*alone too*) |
| `GET /api/sync/heard` | C-261: the count of SYNCs that brought something, the last one's `arrivals` and `player`, and `saved`, when the save last changed -- so the site shows RECEIVED for a SYNC it did not ask for |
| `GET /art/<name>_front.png` | a daemon's art, from DAEMONS' own `gfx/daemons/` |
| `GET /art/party/<slot>.png` | a party daemon as the game draws it, its streaks painted for its routines; `?expression=` shades it |
| `GET /art/species/<id>.png` | a species as the INDEX draws it |
| `GET /api/art` | the same pictures as JSON, so they cross the relay: `?party=<slot>` (and `&expression=`), `?species=<id>`, `?all=species`, `?player=reason` or `instinct` (and `&walk=1`), `?mark=1` to `8`, `?guide=cover`, `?book=<book>` |
| `GET /art/books/<book>.png` | C-320: a book's cover, as it stands on the LIBRARY's bookcase |

## THE CASINO

[The CASINO](The-CASINO) has how it plays. Its rules are
[`server/src/game/slots.ts`](https://github.com/CodeMusic/daemons-companion/blob/main/server/src/game/slots.ts); its coins, seats
and admin page [`server/src/game/casino.ts`](https://github.com/CodeMusic/daemons-companion/blob/main/server/src/game/casino.ts);
the day's luck and dress
[`server/src/psyche/context.ts`](https://github.com/CodeMusic/daemons-companion/blob/main/server/src/psyche/context.ts).

| route | what it does |
|---|---|
| `GET /api/casino` | THE HOUSE: the day's luck and return with every reason (`context`), the hour and the weather (`world`), the holiday, and everyone at the reels in the last two minutes -- each by its device and the daemon it hosts, with the odds it last said and its reasons, the string's among them (`players`) |
| `GET`/`POST /api/weather` | the city whose real weather the devices follow (`{city}`; `""` forgets it), and the weather there now -- from Open-Meteo, asked every fifteen minutes while a city is set |
| `GET /art/subtle/<picture>_<frame>.png` | one of THE SUBTLE LAYER's pictures (and `/art/subtle/cover.png`, its cover, without lettering); `GET /api/art?subtle=<picture>_<frame>` the same as base64, for the phone away |
| `GET /art/<id>/<picture>_<frame>.png` | one of the DAEMICOM's books' pictures, `<id>` as in `/api/daemicom` (and `/art/<id>/cover.png`, without lettering) |
| `GET /art/head` | where a daemon's head is in its picture, for a holiday hat: `?slot=` (a party daemon) or `?species=` |
| `GET /art/casino/<piece>.png` | one of the CASINO's drawn pieces or hats, as the boards draw them; `?a=` and `?b=` the holiday's or the season's two colours, `?day=` the day's (each `RRGGBB`) |

A device's results reach the server as `POST /api/device/interact` with `kind: casino` (what a run of pulls came to,
counted once, never more than its pulls could come to) and its seat as `kind: table` (`here` or `gone`, and the odds it
plays at). A big win is a broadcast act, `JACKPOT` or `BIGWIN`.

## The daemon's life

| route | what it does |
|---|---|
| `GET /api/daemon/life` | the hosted daemon's life: mood, fed, watered, trained, drowsy or asleep, a cue at a meal time or bedtime, its expression, and `care` (C-266: rest, hunger, thirst, weight and companionship over two weeks, and whether its eyes are shadowed or bloodshot) (*alone too*) |
| `GET /api/daemon/bubble` | C-803, THE DAEMON SPEAKS: `{now, next}` -- the bubble showing now (one to three symbols, a MIDI note each, what they mean, `from` and `until`) and those in the next hours; an announcement's or a speech's `text`, and `voice: true` once the hub has made it in the daemon's voice (a speech key is offered only then; *alone too*, without voices) |
| `GET /api/daemon/bubble/voice?id=` | C-803: a bubble's words in the daemon's own voice, made ahead: `{audioBase64}` (MP3) |
| `POST /api/daemon/bubble/close`, `POST /api/daemon/bubble/played` | C-803: `{id}` -- closed with its ✕, or its words heard (*alone too*) |
| `POST /api/daemon/bubble/news` | C-803: `{text}` -- news for the daemon to announce with a 📣 in its own voice, in the first slot that leaves the hub ten minutes to voice it (*alone too*, unvoiced) |
| `GET /api/daemon/bubbles` | C-803: everything it has said in its bubbles, newest first (*alone too*) |
| `POST /api/daemon/feed` (`water`, `train`, `sleep`, `wake`) | tend it -- `water` is DRINK on the screens; `sleep` puts it to bed, `wake` only wakes it (*alone too*) |

**SLEEP SOUNDS** (C-334, DRAFT), made for the carried daemon ([Nights and dreams](Nights-and-dreams#sleep-sounds-c-334)):

| route | what it does |
|---|---|
| `GET /api/sleep` | tonight's recipe for the carried daemon (its key, pace and what it is made of, as said), its piece if made, and the pieces kept for it; `maker` says whether the house can make one |
| `POST /api/sleep/make` | `{again?}` -- tonight's piece: the kept one, or asked for now (202; about three minutes, on the house's music model) |
| `GET /api/sleep/tracks` | every piece kept, for every daemon (the watch's list) |
| `GET /api/sleep/track/<id>/<file>` | one piece's file -- `phone.m4a`, `watch.wav` (16 kHz mono) or `watch-adpcm.wav`; asked in ranges, as a player resuming does |

**THE EASEL** (C-338, DRAFT):

| route | what it does |
|---|---|
| `POST /api/paint` | `{prompt, personality?}` -- the carried daemon (or the one named) paints it, from its persona of the day: the row at once, the picture when it is made |
| `GET /api/paintings`, `GET /api/paintings/<id>` | every painting, newest first; one painting and its state |
| `POST /api/paintings/forget` | `{id}` -- take it down |
| `GET /api/persona` | `?personality=` -- the persona of the day, as talk, voices and paintings read it |

## The T-Glass (C-262)

| route | what it does |
|---|---|
| `GET /api/glass` | what the glasses show -- `show` (`home`, `note`, `daemon` or `dark`), the `note` shown, a care's `moment` while it lasts -- the notes with their titles, and `momentMs`, how long a moment lasts (*alone too*) |
| `POST /api/glass/note` | `{id?, text}` -- a note written (no `id`) or rewritten; its title is its first line, and empty text is refused (*alone too*) |
| `POST /api/glass/note/remove` | `{id}` -- a note removed; glasses showing it go HOME (*alone too*) |
| `POST /api/glass/show` | `{show, note?}` -- what the glasses show (*alone too*) |
| `POST /api/glass/care` | `{kind}` -- `feed`, `water` or `train`: the care itself, as `/api/daemon/<kind>`, with its reaction laid over what the glasses show (*alone too*) |

A T-Glass reads its screen from its state (`glass`), and its own button reaches the server as `POST
/api/device/interact` with `kind: glass` (`home`, `dark` or `daemon`).

## Broadcasts

[docs/BROADCAST.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/BROADCAST.md) has the design.

| route | what it does |
|---|---|
| `GET /api/broadcasts?since=` | the broadcasts kept (the last sixty), each once, with the ways it came (*alone too*) |
| `GET /api/broadcast/acts` | the acts a daemon can do, from `server/data/acts.json`, and the CASINO's two (`casino`: JACKPOT and BIGWIN, never offered to choose) (*alone too*) |
| `POST /api/broadcast` | `{kind: say, act or reply, text or act, replyTo?, as?}` -- from the app, the site or the Tab5, as one of the daemons away (*alone too*) |
| `POST /api/device/broadcast` | a board's broadcast, sent (`dir: out`) or heard by LoRa or Bluetooth (`via`), kept once (*alone too*) |

Every device's state carries the last ten minutes' broadcasts as `casts`.

## Devices

| route | what it does |
|---|---|
| `GET /api/device/state` | what a device shows -- **for the device asking**: the day (its theme, virtue over its shadow, chakra, note, and its menu and light colours), the season, the one next step, its daemon (what it holds, its INDEX entry, its life, its `expression` and `den`, OPUS's margin), the party and their routines, the clock, its settings (its own over every device's), `holiday` (today's, and how to dress for it), `world` (the hour by the game's watches, and the weather), `casino` (`{money, pending, balance, seen, friends, table, reel, context, dress}`: the save's money, what waits for SYNC, what it plays with, which of its reports are counted, the party's other slots, who else is at the reels, the reels' daemons, the day's luck and return with its reasons, and how the CASINO is dressed), `play` (the instrument, whether it is held, the songs learned and heard), `casts`, and a note waiting for a card. `?expression=` draws it in another expression, for a check |
| `GET /api/device/art` | the hosted daemon's front sprite, as sixteen RGB565 colours and 4-bit pixels; `?slot=0` to `5`, a party daemon's, or `?species=`, a reel's daemon by its species |
| `POST /api/device/hello` | `{firmware}` -- a device's build (the Tab5) |
| `POST /api/device/battery` | `{percent, mv, charging, full, usb}` -- a board's charge, when it changes |
| `POST /api/device/ticks` | `{steps: [ids]}` -- the steps a device ticked off; answers with the new state and what to celebrate |
| `POST /api/device/untick` | `{step}` -- a step ticked by accident, undone |
| `POST /api/device/interact` | `{kind, detail}` -- a device was used (a routine run, a care): tending the daemon. `kind: casino` is a CASINO result, kept until SYNC writes it into the save; `kind: table` a seat at the reels; `kind: setting` (`sound on` or `off`) a board's SOUND page, kept as its own setting. C-203: `kind: read` (`<near|rain|night|walk> <0|1> [way]`) a read a watch gave, judged by what happens after; `kind: lean` (`<pays|not> <0|1>`) a lean told at the reels, and whether it landed -- neither is tending. Over the network a board logs only its routines, its cares, the CASINO, its seat and its sound |
| `GET /api/device/link` | (this machine) the board: linked or not and how, its routines, their results, and every device with its daemon |
| `GET /api/devices` | every device heard -- when, how, its firmware and battery, and which daemon it hosts -- and every daemon away |
| `POST /api/devices/carry` | `{id, personality}` -- put a daemon that is away in that device (`null`: none); it leaves the device that had it |
| `POST /api/devices/forget` | `{id}` -- forget a device; its key stops working |
| `POST /api/device/run` | `{routine}` -- run one of the board's routines |
| `GET /api/device/commands` | (the board) what the site sent it; `POST /api/device/results` and `/api/device/routines` answer |
| `GET`/`POST /api/device/settings` | every device's settings: home, sleep, sound, volume, ring, colours, meeting, LoRa band |
| `GET`/`POST /api/devices/<id>/settings` | one device's own settings over every device's: `shared`, `own`, what results (`settings`) and the keys it may keep (`keys`: home, sleep, sound, volume, ring, `wakeSound`, `face`, `faceSky`). A key sent as `null` goes back to every device's. This machine's, or a paired phone's -- never a board's own door |
| `POST /api/device/wifi` | `{ssid, password}` -- the board's Wi-Fi, sent down its cable only |
| `POST /api/device/networks` | the networks a board knows; a device that has proved itself is handed the whole shared list back |
| `POST /api/device/network` | `{op: forget, ssid}` -- a network forgotten everywhere |
| `GET`/`POST /api/networks` | the one list of networks every device shares (names only here), and adding to it |
| `POST /api/device/remotes` | the board's remotes, as it reports them |
| `POST /api/device/remote` | `{op, ...}` -- `activate`, `remove` or `rename` one of its remotes, or `add` a brand's whole remote |
| `POST /api/device/ir` | `{protocol, code, bits, keep?}` -- one IR code, tried (and kept) |
| `GET /api/ir/brands` | TV power codes by brand, for FLARE's search |
| `POST /api/device/beacon` | `{peer}` -- one of our own beacon tags, so it is never counted as a meeting |
| `GET /api/beacons` | what the phone needs for its beacon, our own tags, and the last listen |
| `POST /api/device/listen` | a board's last Bluetooth listen, for the check |
| `POST /api/device/met` | `{species, peer, how?, hops?}` -- a meeting nearby, by Bluetooth, LoRa, a card, or a T-Watch Ultra's TOUCH (`how: nfc`: the bond grows a little) |
| `POST /api/device/message` | a wave or a word over LoRa, heard or sent (eighty letters at most) |
| `GET /api/meetings` | C-60: who the daemon met nearby and whether a SYNC has written each in, and the latest waves and words. A meeting recorded on a watch is [below](#meetings-and-voice-notes-c-212-c-199-c-316) |
| `GET /api/device/greet` | the hosted daemon's hello, from its written lines (C-196) |
| `GET /api/remotes` | the names of the remotes every board shares |
| `POST /api/device/card` | `{uid, op}` -- a card held to a board: `read` what each holds, `put` the board's daemon on it, `take` the card's, or `swap` |
| `POST /api/device/note` | `{text}` -- a note for a card, typed on the T-Deck, kept until a reader writes it |
| `POST /api/device/note/written` | a reader has written the note onto a card |
| `GET /api/device/face` | (the BOX-3) its face's revision, the daemon's name and its den |
| `GET /art/face/<phase>-<frame>.png` | (the BOX-3) the daemon's face in a voice phase -- `idle`, `listening`, `thinking`, `replying`, `error`, `muted`, `timer` -- two frames each (0, 1) |

## Voice

| route | what it does |
|---|---|
| `POST /api/device/talk` | a board's recording (a WAV, raw): the daemon's answer, and a link to its voice. With `?async=1` (and on `/api/ai/talk`), answered at once with an `id` |
| `GET /api/device/talk/<id>` | that answer (or a CHAT's, below), when it is ready: `waiting`, then the words and the voice. Fetched once; the phone never keeps it |
| `POST /api/device/speak` | the hosted daemon's INDEX entry -- or `{species}`, any entry -- aloud: a link to its voice. `{text, as: "daemon"}` (C-331): those words in the carried daemon's own voice, for a dream heard again on the watch |
| `GET /api/device/voice/:id` | that voice, as 16 kHz 16-bit mono samples, for a board to stream (kept ten minutes) |
| `POST /api/ai/talk` | `{text}` or `{audioBase64, audioMime}` -- the phone's push to talk: the answer, what was heard, and the voice as mp3. `{ring: "home"}` keeps it to minds at home. C-795: a paired phone's `{turn, forgets}` -- the turn's UUID, and the count of deletions it last heard -- keeps it in the carried daemon's [CHAT](#chat-c-795), once. The answer then has `forgets`, and `keptFor`: the daemon it was kept for, null for none, absent when the phone should send it to `/api/chat/keep`. A `history` sent with an out-of-date `forgets` is ignored |
| `POST /api/ai/hear` | `{audioBase64, audioMime, ring?}` -- only what was heard, `{heard}` (C-739): TALK reads it for a trigger word before anything is said to the daemon. C-795: CHAT's dictation too; with `ring: "home"`, heard only at home (its `chat: true` is for the phone, which then sends it by the relay only under ANYWHERE) |
| `POST /api/sing/words` | `{about, lines}` -- new words for the daemon's own song, one line a phrase, each line's length its phrase's notes (C-739: "sing your song about ...") |
| `POST /api/sing/own` | `{about, personality?, ring?}` -- the same, sung: the carried daemon's own part, its new words, and their voice on the part's own notes (C-740); `GET /api/sung/<id>` says when the voice is ready. C-801: `GET /api/sung/<id>/voice` is that voice as `{audioBase64, audioMime}`, which the relay can carry, and `GET /api/sung?personality=N` lists the named daemon's own verses. C-491: `GET /api/sung?species=N&line=1` is a line singing together: each verse in its own form's voice, the chorus in its last form's. C-795: `personality` is another daemon out of the game, sung by name (400 for no number, 409 `home` for one not out); with it, or `ring: "home"`, the words and the singing are made at home only |
| `POST /api/ai/speak` | `{species}` or `{text}` -- an INDEX entry or a line in the INDEX voice, as mp3; with `{stream: true}` (C-317), a `{stream}` link as soon as the first part is made. C-795: `{text, personality}` -- in the voice of that daemon, out of the game (`{own: true, personality}`: what it says of itself; 400 and 409 as above). `{ring: "home"}`: only the house's voices, for a daemon's or the reader's words |
| `GET /api/ai/voice/<id>` | C-317: that streamed voice, as mp3, played as it arrives (an id nobody can guess, kept ten minutes) |
| `POST /api/ai/say` | E-29: `{species, nickname?, how, about?, ask?, tokens?}` -- any daemon's words in its own persona (its species' telling and record, `personaOf`), told how to answer and what it knows; thought by the house's own thinkers only (the Tiiny, then the hub's board), never n8n, never kept in a talk. EUDAIMONIA's dashboard asks it, then voices the words with `/api/ai/speak` `{voice: "daemon:<species>"}` |
| `GET`/`POST /api/talk/settings` | who answers: the provider (`tiiny`, `module`, `auto`, `local` or `openrouter`), who answers first, THE TIINY, the AI boards' addresses, THE HUB'S ENDPOINTS (C-280; a key is never sent back) and DREAMS' ring (C-307) |
| `GET /api/mind` | C-307: THE MIND's RECENT THOUGHTS -- where each talk was heard, thought and said, and how long each took -- and each mind's recent speed. C-795: `forgets`, how many CHAT conversations were ever deleted |
| `POST /api/mind/trace` | a phone's talk, reported to RECENT THOUGHTS and THE MIND AT WORK |
| `GET /api/mind/tasks` | C-319: THE MIND AT WORK -- every task (`?user=`, `?since=`), the users and minds in it, and the talk queue's load |
| `POST /api/mind/tasks` | `{id, act: "stop" \| "retry" \| "forget"}`, or `{act: "clear", user?}` for the finished ones |
| `GET /api/mind/portal` | C-254: a look around the daemon's mind -- its self, and REMEMBERED: yesterday with its day, the month and the moments kept (C-253) |
| `POST /api/mind/forget` | C-253: `{kept}` lets one kept moment go, or `{what: "yesterday" \| "month"}` |
| `GET /api/whatsnew/digests` | C-318: WHAT'S NEW's spans told so far, and the latest build |
| `POST /api/whatsnew/digest` | `{from, to, user, device}` -- a span of builds told by the house's mind, in the background (202); `{forget: id}` |
| `GET /api/brain/connectome` | C-533: every machine's minds, and what each can do -- names only, never an address or a key. For a paired phone or this machine |
| `POST /api/brain/signal` | C-533: a device asks the house's brain with a signal ([docs/BRAIN.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/BRAIN.md), section 3). For a paired phone, a linked board at home, or this machine (not through a proxy). It serves `cortex.language` `speak` (`{said, system?, most?}`) and `cortex.auditory` `hear` (`{wav}`, base64); any other region is 501. The hub uses only its home minds. At most two at once for each key and six for all devices (429), two minutes each (504), and 3 MB a request (413). No device sends one yet |
| `POST /api/ai/modules` | the AI boards to ask, set by hand (AN AI BOARD ON YOUR NETWORK) or from the hub's own search ([The hub and its AI](The-hub-and-its-AI)) |

## CHAT (C-795)

A written conversation with each daemon out of the game ([Chat with your daemons](Chat-with-your-daemons);
[docs/CHAT.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/CHAT.md)). For a paired phone or the site; a board is refused (403).
A `daemon` is its personality, a whole number; a `turn` is a UUID the app makes, so one sent twice is kept once. A NO may carry a `code`:
`home` (409, it is in the game), `gone` (404, it is not in the save) or `quiet` (503, no mind answered, or the save could not be read).

| route | what it does |
|---|---|
| `GET /api/chats` | `{chats: [{daemon, nickname, species, level, out, last}]}` -- every daemon out, and any other with something said, the newest first. `last` is `{said, answer, at}` or null |
| `GET /api/chat?daemon=` | a page of one, oldest first: `{daemon, nickname, species, out, turns: [{id, turn, said, answer, at}], more}`, forty turns. `&before=<id>` is the page above that row |
| `POST /api/chat/say` | `{daemon, text, turn}` -- something said, thought about at home and kept: `{answer, at, by}`. At most 2,000 characters. With `?async=1`, `{id, status: "waiting"}` (202), fetched from `/api/device/talk/<id>`; home, gone and a turn already kept are answered at once |
| `POST /api/chat/keep` | `{daemon, turn, said, answer, at}` -- a turn answered elsewhere, kept with its own date if that is within thirty days: `{kept}`, false when it was here already |
| `POST /api/chat/forget` | `{daemon}` -- the conversation deleted: `{forgot, forgets}`, how many turns went and how many conversations were ever deleted |

## Meetings and voice notes (C-212, C-199, C-316)

A watch records a meeting in parts; the companion hears each part as it arrives, writes the meeting up and has the
daemon day-dream about it. A meeting recorded on the phone, or a voice memo, is sent whole, made 16 kHz and cut into
the watch's half-minute parts, then heard and written up the same way. A voice note is one recording of up to a minute, heard the same way
([The T-Watch Ultra](The-T-Watch-Ultra)). The device routes are on the device's own door, and take a recording only
from a board with its own key, a paired phone or this machine ([above](#who-may-ask)). A board's LAST MEETING is
only its own.

| route | what it does |
|---|---|
| `POST /api/device/meeting/start`, `/part`, `/end` | a watch's recording: begun, a half-minute part (raw audio), finished -- with how many parts there were and which were lost on the way, heard as nothing. 480 parts (four hours) and 500 MB a meeting at most |
| `GET /api/device/meeting` | the latest write-up, for the watch's LAST MEETING |
| `POST /api/meeting/import?from=phone\|memo\|omi` | C-316: a whole recording from the app's RECORD A MEETING or FROM A VOICE MEMO (`?at=` or a memo's `?ended=`, `?name=`), up to 300 MB. C-697: `from=omi` takes what an Omi pendant heard, as the app keeps it (its codec and each packet), made audio here; a meeting two devices heard is one, the other folded under it |
| `GET /api/meeting/list` | every meeting recorded, for the app's MEETINGS. (`GET /api/meetings` is C-60's: who was met nearby) |
| `GET /api/meeting/audio` | one part's recording, while it is kept (1.5 GB at most, the oldest cleared first) |
| `POST /api/meeting/retry` | hear again what was not heard, then write it up |
| `POST /api/meeting/forget` | the meeting and its recording, gone |
| `POST /api/device/voicenote?at=` | a watch's voice note, a WAV of up to 2 MB; `at` is when it was said, for a note kept on the card and sent later |
| `GET /api/voicenotes` | the voice notes and their words, for the app's VOICE NOTES |
| `POST /api/voicenote/retry`, `/api/voicenote/forget` | `{id}` -- hear it again, or forget it and its recording |

## The HERMES book (C-744, C-745)

Who may text the Hermes agent, and at what level ([HERMES](https://github.com/CodeMusic/daemons-hermes/blob/main/docs/HERMES.md)).
The agent's plugin and THE ENGINE ROOM read and write it. **At home and on the tailnet only**, never through the relay.
A handle arrives raw and is kept only as a hash; none is ever sent back.

| route | what it does |
|---|---|
| `GET /api/hermes/who?handle=&chat=&members=` | who a sender is, their type and what it may use in that chat, with the handle's hash |
| `GET /api/hermes/state` | the types, the people (without handles) and the requests held |
| `POST /api/hermes/request` | `{handle, text}` -- a stranger's first message, held for the owner |
| `POST /api/hermes/people`, `/people/<id>`, `DELETE /people/<id>` | add a person by hash with a type, change the type, remove them |
| `POST /api/hermes/decline` | `{hash}` -- a request declined, never held again |
| `POST /api/hermes/types`, `DELETE /types/<id>` | save a type (never Owner), or delete one |
| `POST /api/hermes/form` | `{chat, species}` -- the daemon that answers in a chat (one sent to the companion), or `null` |

## HOME: Home Assistant

| route | what it does |
|---|---|
| `GET /api/home` | the home's rooms and what HOME can show in each: lights, switches, fans, covers, scenes, scripts, media players, heating; locks shown, never opened |
| `POST /api/home/act` | `{id, action}` -- only an action that kind allows; answered at once, never kept for later |
| `POST /api/home/ask` | `{text, conversationId?}` -- Home Assistant's conversation agent, in words |
| `GET`/`POST /api/settings/home` | (this machine) Home Assistant's address and a long-lived token -- the token is never returned -- and the daemon-as-assistant address; `{renewAgentKey: true}` makes a new one |

## Home Assistant's conversation agent

`/ollama/<key>/` speaks enough of Ollama's API for Home Assistant's own Ollama integration to take a daemon as its
model (C-142): `/`, `GET /api/version`, `GET /api/tags` (`daemon` -- the one the BOX-3 hosts -- then each daemon away
by its name), `POST /api/show`, `GET /api/ps`, `POST /api/pull` and `POST /api/chat`, streamed as Ollama streams. The
answers come from the companion's own talk ([Talk to your daemon](Talk-to-your-daemon)). The key is on the site's
SETTINGS, Home Assistant card; see [Home Assistant and the BOX-3](Home-Assistant-and-the-BOX-3).

## Settings and pairing

| route | what it does |
|---|---|
| `GET /api/settings` | the save path, where it came from, and whether it is a save |
| `POST /api/settings` | `{savePath}` -- set it (kept by the server; overrides `config.json`) |
| `POST /api/settings/pick` | a native file picker, on a Mac |
| `POST /api/settings/reveal` | open the save's folder in Finder |
| `GET`/`POST /api/settings/network` | whether the server is open to your network (takes effect at the next start), and the computer's address, its own name (`<name>.local`) and the port |
| `GET`/`POST /api/settings/relay` | the relay's address and secret |
| `GET /api/settings/away` | the relay's address, for a paired phone to keep |
| `GET /api/settings/backup` | C-434: THE BACKUP to THE VAULT -- on or off, its vault, since when, how many spaces, the last exchange; `proved`, the last proof (C-662); `fresh` while off, when nothing of the household's is here yet (C-672) -- this machine only |
| `POST /api/settings/backup/vault` | `{url, token}` -- the vault's address and the household's token there, before the backup is on -- this machine only |
| `POST /api/settings/backup/on` | turn it on: answers once with the recovery code, kept nowhere -- this machine only |
| `POST /api/settings/backup/now`, `POST /api/settings/backup/prove` | an exchange with the vault now; PROVE NOW, everything taken back into memory and opened (C-662) -- this machine only |
| `POST /api/settings/backup/restore` | `{code}` -- C-672: on a `fresh` hub, everything back from the vault beside its database; the server starts again to take it -- this machine only |
| `GET /api/backup/notice` | C-693: TODAY's notice while the backup is on -- `{notice: null}`, or `{kind: "proof", at, wrong}` when the last proof did not open everything, or `{kind: "quiet", since, error}` after a day without reaching the vault |
| `POST /api/pair/code` | a six-digit pairing code, good once for ten minutes. Up to eight can be open at once, so two devices can pair together; five wrong tries from one address pause that address only (C-560) |
| `POST /api/pair` | `{code, name}` -- pair a phone: answers with its key and the relay's address |
| `GET /api/pair/phones`, `POST /api/pair/forget` | the paired phones, and forgetting one |
| `GET /api/version` | the server's commit, and whether the app has changed since a build |

## YOUR SAVES, the mirror and the hub

| route | what it does |
|---|---|
| `GET /api/saves` | C-215: every save the companion knows -- the one given, the mirror, those kept by name -- who each is (trainer, play time, MARKS, seen, where it was saved) and which it reads now; never a path |
| `POST /api/saves/choose` | `{id}` -- the save the companion reads, syncs and mirrors from now on; nothing is written |
| `POST /api/saves/keep` | `{b64, label?}` -- a whole save kept on the companion as one of its own, filed by its game, so the same game kept again replaces its copy |
| `GET`/`POST /api/save/mirror` | C-188: the one app's save -- the companion's mirror, and the device's sent to it (`{b64, base}`, `base` the copy the device last agreed with). 409 when it is another game's, or when the mirror has moved on since `base` |
| `GET /api/hub` | C-190: what this companion adds beyond a phone alone -- the save it mirrors, its AI boards and whether each answers, its LoRa boards and when one was last heard |
| `GET /api/game/debug`, `/api/game/debug/file?file=` | C-216: the testing builds' patches this companion keeps, if any, for this machine or a paired phone at home |

## THE HOARD (C-596)

The household's own storage. The hub's only, never on a phone alone; a paired key, and the hub's rules decide who may read
or change each file. [THE HOARD](The-HOARD) says what each does for a person.

| route | what it does |
|---|---|
| `GET /api/hoard` | its room (capacity, used, free), how many files this person may read, WHEN IT IS FULL, who is asking, and each machine and whether it is here |
| `GET /api/hoard/files` | the files this person may read; `?scope=mine` or `shared` for MINE or SHARED WITH ME |
| `POST /api/hoard/upload` | a file put in, its bytes as the body; `name`, `mime`, `sha`, `how` (COPY or MOVE), `share`, `friend`, `minutes`, `once=1` and `protected=1` in the query; home network or tailnet only, never through the relay |
| `GET`/`POST /api/hoard/files/:id` | one file; POST changes its share or PROTECTED (its owner only), and answers a friend's new link |
| `POST /api/hoard/files/:id/remove` | removed from every machine that holds it (its owner only) |
| `GET /api/hoard/files/:id/sources` | every machine that holds it and can be reached from the asker, soonest first, each an address with a signed ticket |
| `POST /api/hoard/files/:id/fetched` | how a download went, so the machine's speed and reliability are measured |
| `GET /api/hoard/files/:id/text` | a text file's words, for READ IT ALOUD |
| `POST /api/hoard/files/:id/ask` | ASK A FILE: a question typed, or a recording as the body |
| `POST /api/hoard/make` | a making asked for: SPOKEN, MAGIC, VIDEO or ANSWER |
| `GET /api/hoard/jobs`, `POST /api/hoard/jobs/:id/stop`, `/again` | JOBS: what is being made and waits, stopped or asked again |
| `GET /api/hoard/people`, `POST /api/hoard/people/read`, `/name` | THE PEOPLE in the pictures this person may read: who was found, whether a face reader is here (`able`) and how far a reading is; read the faces (503 when no reader is on); and a name for one person, `id` and `label`, the namer's own |
| `POST /api/hoard/beat`, `GET`/`POST /api/hoard/blob/:sha` | a machine's beat (what it offers and holds, answered with what to fetch, drop or hand back), and a file fetched from or handed back to the hub |
| `/hoard/ping`, `/hoard/d/...`, `/hoard/s/...` | THE DOOR: a file for a signed ticket, a ping, a friend's link -- no paired key; never through the relay |
| `/api/engine/hoard` and `/offer`, `/policy`, `/protect`, `/delete`, `/cleanup`, `/node`, `/person`, `/keepers` | THE ENGINE ROOM's: the hub's own offer, WHEN IT IS FULL, PROTECT and delete, the machines, whose devices are one person's, and the keepers |

## Trading

[Trading](Trading) has how it works, and
[docs/TRADING.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/TRADING.md) the design. The app and
the site ask their own companion (`/api/trade...`); it asks THE EXCHANGE -- its own, on the hub, or the hub's over the
network -- as the player it joined as. A phone hosting alone answers the same, through the hub named in THE HUB.

| route | what it does |
|---|---|
| `GET /api/trade` | this companion's player, its game and edition, its AWAY daemons and which are free to offer, the offers and its trades, and how many deliveries wait for the next SYNC (*alone too*) |
| `POST /api/trade/hub` | `{url}` -- THE HUB: the hub's address, `http://<hub>:4730`; `""` makes this companion the hub. A new hub forgets the old player (*alone too*) |
| `POST /api/trade/join` | `{name, code?, password?}` -- join as a player, with an invite code unless this is the hub (*alone too*) |
| `POST /api/trade/offer` | `{personality, kind, to?}` -- offer an AWAY daemon, `full` (TRADE IT) or `loan` (LEND IT), to anyone or to one player (*alone too*) |
| `POST /api/trade/accept` | `{offer, personality}` -- take an offer, giving one of yours (*alone too*) |
| `POST /api/trade/withdraw`, `/recall`, `/password` | `{id}` -- take back an offer; `{id}` -- CALL MINE HOME on a loan; `{password}` -- set one (*alone too*) |
| `POST /api/exchange/invite` | on the hub, from this machine or a paired phone: an invite code, eight letters, once, for fifteen minutes |
| `POST /api/exchange/join` | `{name, code}` or `{name, password}`: a player's token. Eight wrong tries from one address in ten minutes, then 429 |
| `GET /api/exchange/players` | the players, for this machine or a paired phone |
| `/api/exchange/me`, `board`, `offer`, `accept`, `withdraw`, `recall`, `inbox`, `handback`, `written`, `password` | as a player (`x-daemons-player`): the exchange's own side -- who you are, the offers and trades, and at SYNC what arrives, a loan handed back, and what was written |
| `/api/trade/out`, `back`, `meet`; `/api/exchange/out`, `back`, `meet` | OUT TOGETHER (C-220): a daemon that is AWAY sent out and called back, and the meeting of two that are out -- four turns said by the hub's AI board, the goodbye always written. Home only, for now |
| `POST /api/trade/converse`, `talks`, `talk`, `integrate` | IN DIALOGUE (C-329): `{with, mode: "standard" \| "twovoices", turns: 1-11, prompt, swap?}` begins a talk between your daemon out and another; `talks` lists them, `talk` `{id}` is one, `integrate` `{id}` has it put together and titled. The opening and every line are checked as OUT TOGETHER's are |
| `GET /api/battle` | BATTLE (C-328): who is online to battle, this device's daemon, its requests and its battles (`?device=`); `known`, who can be left a CHALLENGE though not online (C-421); `expADay` and each daemon's `today`, its battles for EXP today (C-420) |
| `POST /api/battle/pick`, `request`, `answer`, `choose`, `leave` | `{personality}` -- the daemon this seat fights with; `{to}` -- ask a seat that is online (a minute, then it lapses); `{id, accept}`; `{id, slot}` -- this turn's routine (30 s, then one is chosen); `{id}` -- leave, a forfeit |
| `POST /api/battle/challenge`, `seen` | C-421: `{to}` -- leave a CHALLENGE for one seat, online or not (a device or app of this home, or `player:<id>`), or `{where: "home" \| "exchange" \| "friends"}` -- open to anyone there (friends: friends' homes on THE COMMONS, C-422); it waits a day, and the daemon that left it fights by itself once taken (`answer` takes it); `{id}` -- this side has watched the battle, so its replay is not shown again |
| `/api/exchange/battle...` | the same between players, as the exchange's own side (`x-daemons-player`), reached as trades are |

**YOUR HOUSEHOLD** (C-327, C-329): this home's own devices, never the exchange.

| route | what it does |
|---|---|
| `GET /api/household` | who carries whom, and the spaces two devices share (*alone too*) |
| `POST /api/household/swap`, `together`, `apart` | `{a?, b}` -- swap what two devices carry (nothing written to the game), or put both daemons in one den; `{device?}` -- apart again (*alone too*) |
| `POST /api/household/converse`, `talks`, `talk`, `integrate` | IN DIALOGUE within the home, as `/api/trade/converse`, kept as the home's and not filtered; also on the device's door, for the watch (*alone too*) |
