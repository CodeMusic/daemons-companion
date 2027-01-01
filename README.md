# 🦊 daemons-companion

**My name is CRYSTAL CLEAR. I study DAEMONS** -- and lately, where they go when they leave the game.

You have raised one. It has walked every route with you, learned its routines, slept in your party between towns. It
does not have to stay in the cartridge.

**SEND it AWAY from your party, and something out here can host it.** Your phone, most likely. A little board on your
desk, a watch on your wrist, a radio with a dial -- anything with a screen and a bit of patience. Out here it keeps the
life it had in there: it gets hungry, it gets tired, it learns. And when you **SYNC**, it goes home with everything that
happened while it was with you.

I will not tell you which device it should live in. I never assign a daemon. You will see which one it likes.

**New to the game? [MICRO-START](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-microstart.pdf)** is five pages, and **[QUICK-START](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-quickstart.pdf)** the same in
25 pages of large type -- what DAEMONS is and how to play it, a step at a time. **The game's whole manual is here**:
**[the DAEMONS player's manual](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-manual.pdf)**, a PDF of 47
pages -- every way to play, getting started, the world, daemons, battles and the seventeen types, BENCHMARKS, MARKS and
ROOTS, the INDEX, the NOTEBOOK, CALLOW SCHOOL, the books, PLAY, the GAME CORNER and the CASINO, this companion, help and
a glossary.

**Why the name? [THE OLD WORD](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-etymology.pdf)** (19 pages) tells how the Greek *daimon* branched, and why it is said *DAY-mons*.
**From CALLOW SCHOOL: [PRINCIPLES OF MIND](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-textbook.pdf)** (82 pages), its TEXTBOOK written out as a university textbook -- seven floors, Language to Error, each taught from the research.

## The happy path: your phone hosts it

Nothing to buy. The phone in your pocket is the first host, and the one I would start with.

1. **Play [DAEMONS](https://github.com/CodeMusic/DAEMONS)**, and in your party, **SEND** a daemon AWAY.
2. **Start the companion** on your computer and show it a **copy** of your save -- never the only one
   (`./bindCompanion.sh`, then SETTINGS on the site it opens).
3. **SYNC** -- or close the game, and the companion SYNCs it by itself. The daemon steps out of the game.
4. **Put the app on your iPhone** (`./bindCompanion.sh phone`) and **pair** it: the site's SETTINGS, PAIR A PHONE
   offers your computer by its own name (`http://<name>.local:4730`), so the pairing holds wherever the two of you
   share a Wi-Fi.
5. **Add the DAEMONS widget** to your home screen. It hosts a daemon of its own -- choose which under PLACES, YOUR
   DEVICES, This phone's widget -- and its **DRINK**, **FEED**, **LEARN** and, at bedtime, **SLEEP** work right there,
   without opening anything. *Drank. Eaten. Learned. Asleep.*

Every step, with what you should see: **[Host on your phone](https://github.com/CodeMusic/daemons-companion/wiki/Host-on-your-phone)**.

*One honest note from the lab: the phone can now host on its own, with no computer at all (SETTINGS, THIS PHONE HOSTS
ON ITS OWN) -- your save comes over from Delta through Files and goes back by the share sheet (C-111). I have run it
in the simulator; a whole round trip on a real phone, with a SEND, I have not yet seen. Until I have, the computer is
the way I would start.*

## Or: the game and the companion in one app

The app has grown into **one app for everything** -- the game, the companion, the LIBRARY and the NOTEBOOK (C-186):

- **On an iPhone or an iPad**, give it your own FireRed or LeafGreen once, from Files. It fetches our patch from the
  DAEMONS release, makes the game on the device and checks it by SHA-1, and plays it in a GAME tab. When a newer
  release is out, one tap remakes it and the game carries on from the same save.
- **One save.** The game's save *is* the companion's: showing the companion pauses the game, and **every save the game
  makes SYNCs by itself**, what SYNC writes going into the running game too, so play never stops for it (C-261). What
  a SYNC brings -- a daemon SENT, a trade, a gift -- shows as **RECEIVED**: your name, the daemon, who it is from. Paired with a companion at home, the device keeps the real save and the
  companion a mirror (C-188). The mirror never takes another game's place: the app offers to keep that game on the
  companion as a save of its own, and SETTINGS, **YOUR SAVES** chooses which one the companion reads (C-215).
- **The iPad on its side** is one screen: the game on the left, always playing, and the companion beside it -- with a
  NOTEBOOK page just filed, or the INDEX card of a daemon just met, opening next to the game (C-189).
- **In a browser**, the [DAEMONS playground](https://github.com/CodeMusic/daemons-eudaimonia) plays the game with this
  companion's site in a tab beside it.
- **On a Mac** (C-210): the iPad app runs on an Apple Silicon Mac. TestFlight hands one build to the iPhone, the iPad
  and the Mac; a Mac window of its own comes later.
- **On the home screen it is called DAEMONS**, with a new icon (C-267). **HOW TO PLAY** -- on GAME's title, in the
  companion's header and under the menu bar's Help -- opens MICRO-START, QUICK-START and the manual over the game
  (C-264).
- **A controller plays it** (C-263) -- the GameSir Pocket Taco, or any controller iOS knows -- with its buttons drawn
  under the game. A keyboard has A on X and B on Z, as mGBA has them. Leave the app and come back, and the game's
  buttons answer again (C-265).
- **SETTINGS, DEVELOPER MODE** shows the game's pace and LOGS of what the game and the app warned of, and **</>** tries
  the daemon's mood and care on sliders, in memory only (C-268, C-269;
  [Settings](https://github.com/CodeMusic/daemons-companion/wiki/Settings#developer-mode)).

It is in testing, through TestFlight: for our own testers now, and for testers outside once Apple's beta review has
passed the build uploaded for them. It is not on the App Store. **The app holds nothing of Nintendo's**: you bring your
own game, and the patch is applied on your device. It collects nothing for its developer either
([PRIVACY.md](PRIVACY.md)). **[The one app](https://github.com/CodeMusic/daemons-companion/wiki/The-one-app)**.

## Any device can host one

The phone is enough. The rest are **companions** -- extra hosts, for the people who like to hold things. **Most LilyGO
and M5Stack boards are supported**, and with more than one, each can host a different daemon from your party.

| | a daemon hosted here... |
|---|---|
| **your phone** -- the app and its home-screen widget | lives on your home screen, and comes along for everything else |
| **LilyGO T-Embed** (CC1101, plain, SI4732) | answers a dial that hums in the day's key; on the SI4732 it tunes the radio and **learns the stations** it hears; the CC1101 reads cards |
| **LilyGO T-Deck / T-Deck Plus** | can be typed to, and types back: a message sent over **LoRa** to every board a street away |
| **LilyGO T-Watch S3** | stands on its face -- DAEMON, CLOCK or VIRTUE, chosen from the phone -- with the season's sky behind it and the weather in front; is tended with a double tap, and keeps your steps |
| **LilyGO T-Watch Ultra** | **knows when you sleep, and dreams** -- and walks with you (steps, the distance, where it went), wakes you gently, reads you its books and the INDEX (kept on its card, so they open offline), takes meetings and voice notes, holds a card to its NFC, pairs your phone with a touch, and plays your game's HARP or FLUTE by touch ([The T-Watch Ultra](https://github.com/CodeMusic/daemons-companion/wiki/The-T-Watch-Ultra)) |
| **LilyGO T-Glass** | stands before one eye, on one screen chosen in the app's GLASSES -- the time and the next step, a note a page at a time, the daemon, or nothing at all -- with a care's moment laid over it ([The T-Glass](https://github.com/CodeMusic/daemons-companion/wiki/The-T-Glass)) |
| **LilyGO T-Display-S3 Pro**, **T-Display-S3 AMOLED** | spreads out across a wide screen |
| **LilyGO T5 E-Paper S3 Pro** | stays on the page: a 4.7" e-ink that holds the day with no power, and hears LoRa |
| **M5Stack** StickS3, CoreS3, M5GO, Fire, Dial | fits a pocket, a desk, a palm -- the Dial reads cards held to its face; the M5GO and Fire hear LoRa with a module |
| **M5StickC-Plus** with its Thermal HAT | **sees heat**: GLOW, a routine type of its own -- the warmest thing in the room, and when someone is there |
| **M5Stack Cardputer / Cardputer ADV** | a keyboard in a pocket; the ADV's cap speaks LoRa |
| **M5Stack Tab5** | runs **the control center**: every screen of the app, on a tablet of its own |
| **Espressif ESP32-S3-BOX-3** | is **your home's voice assistant**: Home Assistant's own, with the daemon for a face and, if you like, its words |

Two are still on my bench: the plain Cardputer and the T-Glass are built and waiting for their first run on the real
thing. The T-Watch and
the Cardputer ADV have had theirs and run, though not every key and tap of theirs has been tried by hand yet. Each
board's controls, pages, quirks and which ones run today:
**[Boards](https://github.com/CodeMusic/daemons-companion/wiki/Boards)**. Flashing one takes one command:
**[Flashing and linking](https://github.com/CodeMusic/daemons-companion/wiki/Flashing-and-linking)**.

## What a hosted daemon does

- **It keeps its day.** Given a drink, fed, taught, put to bed; a quiet line at a meal time, and one at bedtime. It
  never nags.
- **It feels -- and you can see it.** Glad after a meal, sleepy at night, its eyes closing when it sleeps, standing in a
  den that looks like its type. It shows how it has been looked after, too: a night not put to bed shadows its eyes,
  missed meals thin it and good meals with no teaching fill it out, and the app's daemon card keeps the bars (C-266).
  I drew none of that by hand: every host shades and shapes its own sprite, so it works for whichever daemon you bring
  out ([Feelings and expressions](https://github.com/CodeMusic/daemons-companion/wiki/Feelings-and-expressions)).
- **It helps with yours.** Tell it what you want to get done and it finds **one next step**. Each step you finish is a
  meal, and experience it takes home at the next SYNC.
- **It talks.** Hold to talk on the phone or a board, and it answers in its INDEX voice -- and every voice says
  DAEMONS as DAY-mons (C-270) ([Talk to your daemon](https://github.com/CodeMusic/daemons-companion/wiki/Talk-to-your-daemon)).
  Or write to it, in CHAT ([Chat with your daemons](https://github.com/CodeMusic/daemons-companion/wiki/Chat-with-your-daemons)).
- **It reads you its INDEX entry** aloud -- or anyone's.
- **It plays.** **THE CASINO** is on every board, the phone, the site and the Tab5: SLOTS, three reels of your daemon
  and others you have seen in your game, the season -- or the weather outside -- falling over them, and a holiday's
  dress when there is one. **The coins are your game's money** -- what is won or lost, the next SYNC writes into your
  save. The odds move with the day, between 90 and 100 back for every 100 bet -- a holiday, the real weather of a city
  you name, the hour, the season -- and THE HOUSE says why. Whoever else is at the reels sits at your table, and a big
  win is cheered ([The CASINO](https://github.com/CodeMusic/daemons-companion/wiki/The-CASINO)).
- **It notices others.** Pass someone hosting a daemon of their own, and your INDEX sees theirs. It can wave, bow or
  say a word to every daemon in reach -- over Bluetooth, your network or LoRa, and you see each one once. What another
  daemon says or does shows over whatever you have open, and a board asleep keeps it for when it wakes. A T-Watch
  Ultra held to another companion's reader is a meeting closer still (TOUCH, built, not yet tried by hand)
  ([Meeting others nearby](https://github.com/CodeMusic/daemons-companion/wiki/Meeting-others-nearby)).
- **It sounds like your game.** The phone, the site and the widget play every tune on your game's own instrument --
  the HARP for a CONTENT save, the FLUTE for CONTEXT (the Tab5's is built, not yet flashed) -- and the boards play the
  same notes on their own beeps. Each device's sound is its own to set, from off to loudest
  ([Settings](https://github.com/CodeMusic/daemons-companion/wiki/Settings#sound)).
- **It keeps a card.** On a board with a reader, hold a card to it and put your daemon on it, take the one it holds,
  or swap. A tag can be taught a routine, too: **TEACH A TAG**, then **TAP A TAG** runs it (built; the first real card
  and tag are still to come).
- **It can reach your home, if you let it.** HOME, in PLACES, brings Home Assistant to the app, the site and the Tab5
  (built; it has yet to meet a real Home Assistant), and the BOX-3 wears the daemon's face
  ([Home Assistant and the BOX-3](https://github.com/CodeMusic/daemons-companion/wiki/Home-Assistant-and-the-BOX-3)).
- **It takes notes.** On the T-Watch Ultra, RECORD A MEETING: the hub's AI writes it up -- a summary, take-aways and
  action items -- and your daemon day-dreams about it; MEETINGS in the app keeps each one by day. **VOICE NOTE** is a
  minute said to the watch: the hub hears it, and the app keeps its words under VOICE NOTES, to make a goal of if you
  like (built; neither has yet been tried on the wrist).
- **It sleeps, and dreams.** A watch keeps the night -- tucked in, or, on the T-Watch Ultra, just still -- and in the
  morning your daemon has had a dream: deep, quiet or restless, told in a line, read aloud if you like, and kept in a
  journal. At the next SYNC the last dream goes home with it, into your game. A good week shows on it, subtly: a glow, a
  star for each goal, a moon after a deep night ([Nights and dreams](https://github.com/CodeMusic/daemons-companion/wiki/Nights-and-dreams)).
- **It notices.** Once your game has given you THE SUBTLE LAYER, the daemon on a watch sometimes notices something
  first, and the companion keeps an honest count of what it noticed
  ([Your game on the companion](https://github.com/CodeMusic/daemons-companion/wiki/Your-game-on-the-companion)).
- **It follows you out.** Away from home your phone reaches it through a relay of your own
  ([Away from home](https://github.com/CodeMusic/daemons-companion/wiki/Away-from-home)). A watch out of reach of
  everything passes its walks and nights over LoRa to one of your boards that can reach home (built, not yet on the
  air).
- **It can change hands.** Offer a daemon that is AWAY to another player on your hub's **EXCHANGE** -- **TRADE IT**, or
  **LEND IT** and call it home later -- and each game takes what it received at its next SYNC, finished as a trade is
  finished in FireRed: entered in the INDEX, and evolved if a trade evolves it. Built, and run between two companions on
  test saves; the game's half is in DAEMONS v11.316.4. Homes can trade with friends' homes too, through **THE COMMONS**,
  a server the project runs, on the tailnet for now
  ([Trading](https://github.com/CodeMusic/daemons-companion/wiki/Trading)).

## THE HOARD: the household's own storage

A cloud of your own, kept on your own machines. The hub and any computer running
[DAEMONS Server](https://github.com/CodeMusic/daemons-server) offer a drive or a folder -- as an **EXTEND**, which adds
its room, or a **REPLICA**, which keeps a copy of everything -- and the app's AETHER holds what is in it: files put in
from a phone or a computer, into your own hoard or the household's, each of yours shared with **only you**, **the
household**, **friends** or **a link**, for always, a while, or until it is downloaded. A file comes from whichever machine would bring it soonest, and only its owner changes who
may read it. The house's own mind reads a text aloud, makes a picture speak, answers a file asked a question, and makes
**MAGIC VIDEOS** -- one at a time, kept as CREATIONS. Nothing leaves the house's machines
([THE HOARD](https://github.com/CodeMusic/daemons-companion/wiki/The-HOARD), [docs/HOARD.md](docs/HOARD.md)).

## Your game, in your pocket

The companion reads your save, so it can show you what you have done in there -- on the app, the site and the Tab5:

- **TODAY** -- where you last saved, your MARKS, your money and what the CASINO has waiting for the next SYNC, and
  what is new in the LIBRARY, each opening its place.
- **YOU** -- you as the game draws you, your rival, your money and your MARKS as badges, each opening its page;
  the ROOTS in their own colours; the two region maps filling in as you go; the GROVES you have found; GAME EVENTS,
  the story so far; and **TRADE** ([Trading](https://github.com/CodeMusic/daemons-companion/wiki/Trading)).
- **LIBRARY** -- **THE PLAYER'S MANUAL** first (DAEMONS' own PDF, every way to play and how it all works: fetched from
  DAEMONS as published, kept on the iPhone or iPad and read there, or in the page on the site; C-233), then **QUICK START**, the short way in, the other books DAEMONS prints -- **THE OLD WORD** among them, on why daemons are said *DAY-mons* -- CALLOW SCHOOL (your DIPLOMA, and the paper to sit again, marked here and never in your save), THE
  GUIDE and THE SUBTLE LAYER once you have found them in the game -- THE SUBTLE LAYER's **CARDS** drawn by touch, a
  prophecy under each (C-273) -- the **NOTEBOOK** to read, the **SONGBOOK** (the songs you have learned, on
  a staff in the game's own key colours, to hear again -- and, once the game has given it to you, your HARP or FLUTE
  to play, listening as the game listens) and **STREAM** (every lesson a MARK or a ROOT has opened). Some say the
  shelf has room for one more ([THE HERMETIC LAYER](https://github.com/CodeMusic/DAEMONS/wiki/The-Hermetic-Layer)).
- **The INDEX**, in DAEMON -- every entry, read aloud if you like, and where each daemon is NATIVE; in the app, the
  whole card, taking its colour as your save comes to understand that kind of daemon. On the T-Watch Ultra it is in
  BOOKS, every daemon you have met.
- **SOUNDINGS** and **DREAMS**, in DAEMON -- each daemon away, when it was last heard and how it was doing; and every
  night it dreamt. Both are written into your save at SYNC, for the game to read.
- **THE ROAD AHEAD**, in YOU -- the next step, the fights and the places open to you, and never anything past the
  next step.
- **READ ALOUD** on every chapter and NOTEBOOK page.

LIGHT, DARK or AUTO on every screen. It never shows what your save has not reached yet
([Your game on the companion](https://github.com/CodeMusic/daemons-companion/wiki/Your-game-on-the-companion)).

## Starting it

On a Mac with Node 24:

```sh
./bindCompanion.sh            # the companion, and the site that runs it, at http://localhost:8081
./bindCompanion.sh phone      # the app, built onto your iPhone
./bindCompanion.sh always     # keep the companion running, so your phone can always reach it
./updateCompanion.sh          # flash any boards you have plugged in
```

**Or on a hub that never sleeps** -- a small Linux board at home (an M5Stack CoreMP135 here) serving the companion
while the computer sleeps: `hub/` sets it up, `./syncCompanion.sh` keeps the save in step, and
[docs/HUB.md](docs/HUB.md) compares the two ways and has every step, the cut-over and the way back. The hub serves
the site too, pairs a phone from its own screen, and keeps THE EXCHANGE, where players trade
([Trading](https://github.com/CodeMusic/daemons-companion/wiki/Trading)). **On it, an AX630 Module LLM is the daemons'
AI in the house**: it hears (Whisper), thinks (qwen2.5-0.5B) and speaks (MeloTTS) for every board, tells your daemon's
dreams in its own words and answers as THE GUIDE. No device waits on it -- a talk is answered at once and fetched when
ready, a care needs no model, and when it is busy the talk goes to your n8n. The app chooses which answers first, with
a green or red dot for each ([The hub and its AI](https://github.com/CodeMusic/daemons-companion/wiki/The-hub-and-its-AI)).

**A second companion beside yours.** `COMPANION_CONFIG=/path/to/config.json` starts the server on another config file
-- its own port, database and save -- and the site takes `?server=http://host:port` to use it, for that visit only.
The [DAEMONS playground](https://github.com/CodeMusic/daemons-eudaimonia) runs one for each build of the game this way,
so the daemons its testers send never meet yours.

Every command and option: **[Running the companion](https://github.com/CodeMusic/daemons-companion/wiki/Running-the-companion)**.
When something does not answer: **[Troubleshooting](https://github.com/CodeMusic/daemons-companion/wiki/Troubleshooting)**.

## Read more

- **[The wiki](https://github.com/CodeMusic/daemons-companion/wiki)** -- how to do everything, page by page.
- [**docs/FIELD-GUIDE.md**](docs/FIELD-GUIDE.md) -- a walk through every feature, with what you should see.
- [**CONTEXT.md**](CONTEXT.md) -- what this project is and who it is for.
- [**docs/vision.md**](docs/vision.md) and [**docs/PLAN.md**](docs/PLAN.md) -- what it is for, and how each piece is built.
- [**docs/ONEAPP.md**](docs/ONEAPP.md) and [**docs/HUB.md**](docs/HUB.md) -- the one app, and the hub with its AI.
- [**docs/CHAT.md**](docs/CHAT.md) -- CHAT, writing to the daemons brought out of the game: where it is kept, which mind answers.
- [**docs/HOARD.md**](docs/HOARD.md) -- THE HOARD, the household's own storage: its machines, who may read a file, where one comes from.
- [**docs/TRADING.md**](docs/TRADING.md) -- trading between players: the exchange, loans, and what keeps it fair.
- [**docs/LINKS.md**](docs/LINKS.md) -- making friends and trading by a touch (NFC) and by LoRa: a design, not built.
- [**docs/DEVICES.md**](docs/DEVICES.md), [**docs/HARDWARE.md**](docs/HARDWARE.md), [**docs/REMOTE.md**](docs/REMOTE.md),
  [**docs/LORA.md**](docs/LORA.md), [**docs/BROADCAST.md**](docs/BROADCAST.md), [**docs/TAB5.md**](docs/TAB5.md),
  [**firmware/box3/README.md**](firmware/box3/README.md), [**docs/LLM630.md**](docs/LLM630.md) -- the hosts, their parts,
  the way home from anywhere, the mesh, a word to every daemon, the control center, the home's voice, the offline brain.
- [**docs/INHERITANCE.md**](docs/INHERITANCE.md) -- what RoverRadio and RoverCub already did; this is their successor.
- [**TODO.md**](TODO.md) -- the work, decided and not done.

## Back to where it came from

Every daemon out here was compiled in there. If you want to see where -- the towns, the routines, the very lines I say
when you first walk into my lab -- the game itself runs on **[CodeMusic/pokefirered-daemons](https://github.com/CodeMusic/pokefirered-daemons)**.
That is the engine, and the place to go when you want to change the world rather than just visit it. Its design, and
the patches that turn your own cartridge into DAEMONS, are kept in **[CodeMusic/DAEMONS](https://github.com/CodeMusic/DAEMONS)**.

I would go back now and then. A daemon likes to know the way home.

## The DAEMONS family

| | |
|---|---|
| [**CodeMusic/DAEMONS**](https://github.com/CodeMusic/DAEMONS) | **the game** -- its design bible, its tools, [its player's manual](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-manual.pdf), and patches for your own cartridge |
| [CodeMusic/pokefirered-daemons](https://github.com/CodeMusic/pokefirered-daemons) | the game's engine |
| [CodeMusic/gpt-play-pokemon-firered-daemons](https://github.com/CodeMusic/gpt-play-pokemon-firered-daemons) | the harness that lets a model play it |
| [CodeMusic/daemons-eudaimonia](https://github.com/CodeMusic/daemons-eudaimonia) | where EUDAIMONIA is to be built, PRAXIS and ARETE used together (docs/PROJECTS.md, section 10); today the DAEMONS playground, the game in a browser, for demos and beta tests, with a companion of its own beside it |
| [CodeMusic/daemons-praxis](https://github.com/CodeMusic/daemons-praxis) | PRAXIS's engine, under the companion's GOALS and, to come, EUDAIMONIA: one log of every change, merged across your phone and your hub, with ARETE as its points |
| **CodeMusic/daemons-companion** | this: where your daemon goes when it leaves the game |

**Nothing of Nintendo's is in here.** The daemon art it shows is DAEMONS' own -- every sprite in
`DAEMONS/gfx/daemons/` was drawn for the project -- and it reads and writes a DAEMONS save without any of the game's
code.
