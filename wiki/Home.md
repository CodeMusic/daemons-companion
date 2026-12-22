# 🦊 DAEMONS companion

*CRYSTAL CLEAR here. Your daemon does not have to stay in the game -- SEND it AWAY, and something out here can host it.
I keep my notes on how in these pages. Start with your phone; it is the easiest host there is.*

The companion lets you bring a daemon out of your game of [DAEMONS](https://github.com/CodeMusic/DAEMONS) and into
the real world: you SEND it from your party in the game, and a device **hosts** it -- your phone and its home-screen
widget first, and, if you like, a handheld board too. You give it a drink, feed it, teach it, put it to bed and talk
with it, and it helps you with one goal, one next step at a time; as you get things done, it thrives and takes what it
learned home to the game. Any device can host a daemon, and with more than one device each can host a different daemon
from your party. It also reads your save, so you as the game draws you, your NOTEBOOK and what you have been taught come
with you -- and its CASINO plays with your game's money.

**New to the game? [MICRO-START](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-microstart.pdf)** is five pages, and **[QUICK-START](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-quickstart.pdf)** the same in
25 pages of large type -- what DAEMONS is and how to play it, a step at a time. **The game itself has a manual**:
[the DAEMONS player's manual](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-manual.pdf), a PDF of 47
pages -- every way to play, getting started, the world, daemons, battles and the seventeen types, BENCHMARKS, MARKS and
ROOTS, the INDEX, the NOTEBOOK, CALLOW SCHOOL, the books, PLAY, the GAME CORNER and the CASINO, the companion, help and
a glossary. **This app has its own**:
[THE COMPANION](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-companion-manual.pdf), 85 pages -- every tab,
the nights and dreams, MEETINGS, the LIBRARY, THE MIND, the devices and every setting.

**Why the name? [THE OLD WORD](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-etymology.pdf)** (19 pages) tells how the Greek *daimon* branched, and why it is said *DAY-mons*.
**From CALLOW SCHOOL: [PRINCIPLES OF MIND](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-textbook.pdf)** (82 pages), its TEXTBOOK written out as a university textbook -- seven floors, Language to Error, each taught from the research.

## The happy path: a daemon on your phone

1. **Run the companion on your computer** and point it at a **copy** of your save --
   [Running the companion](Running-the-companion).
2. **SEND a daemon AWAY** in the game and close the game: the companion SYNCs it by itself (or press **SYNC**) --
   [Host on your phone](Host-on-your-phone#3-send-a-daemon-away-and-sync).
3. **Build the app onto your iPhone** with `./bindCompanion.sh phone` and **pair it** -- the site offers your computer
   by its own name -- [Host on your phone](Host-on-your-phone#4-build-the-app-onto-your-iphone).
4. **Add the DAEMONS widget** to your home screen and choose the daemon it hosts --
   [Host on your phone](Host-on-your-phone#6-add-the-widget).
5. **FEED, DRINK, LEARN** by day and **SLEEP** from dusk (**WAKE** while it sleeps), or **JOURNEY** to your goals,
   from the home screen, and reach it from anywhere if you want to -- [Away from home](Away-from-home).

The phone can also host on its own, with no computer: the save comes over from Delta through Files and goes back by the
share sheet (C-111). That is built and has run in the iOS Simulator; a whole round trip on a real phone has not yet
been seen, so the computer is the way to start ([Host on your phone](Host-on-your-phone#or-the-phone-on-its-own-c-111)).

## Or: the one app

**The game and the companion in one app**, called DAEMONS on the home screen (C-186, C-267): on an iPhone or an iPad,
bring your own FireRed or LeafGreen, and
the app makes DAEMONS from it on the device, plays it, and shares its one save with the companion. On an iPad on its
side, the game and the companion sit side by side. In a browser, the [DAEMONS
playground](https://github.com/CodeMusic/daemons-eudaimonia) does the same; the iPad app runs on an Apple Silicon Mac
too, and TestFlight hands one build to all three. In testing for now -- [The one app](The-one-app).

## Every page

| page | what it covers |
|---|---|
| [The one app](The-one-app) | the game, the companion and the books in one app: iPhone, iPad, the browser and the Mac; your own ROM patched on the device, one save and its mirror, HOW TO PLAY and WHAT'S NEW, the LIBRARY's bookcase, the iPad side by side, THE ROAD AHEAD |
| [Host on your phone](Host-on-your-phone) | the happy path, step by step: the save, SEND and SYNC, the iPhone app, pairing, the widget, its SITES and WIDGET SETTINGS, the lock screen -- and the phone on its own |
| [Running the companion](Running-the-companion) | `bindCompanion.sh`, the site and its six tabs, the server, its logs, keeping it running, Node 24 |
| [Your game on the companion](Your-game-on-the-companion) | TODAY's game, YOU (MARKS and ROOTS, the region maps, GROVES, GAME EVENTS, THE ROAD AHEAD), the LIBRARY's bookcase (the manuals, THE COMPANION, CALLOW SCHOOL, THE GUIDE, THE SUBTLE LAYER and its CARDS, the NOTEBOOK, the SONGBOOK, STREAM, READ ALOUD), the INDEX and NATIVE, SOUNDINGS, DREAMS, the CASINO's coins |
| [The CASINO](The-CASINO) | SLOTS on every board, the phone, the site and the Tab5: the reels, the coins, the day's odds and THE HOUSE, the dress and the holidays, the table and its cheers |
| [Nights and dreams](Nights-and-dreams) | the night begun and ended in the app, the widget or a watch, from dusk; the daemon's dream told twice and made whole, the journal and its lenses, the dream written into your save for the game, how the week shows on the daemon, WAKE ME |
| [The hub and its AI](The-hub-and-its-AI) | the CoreMP135 as the companion's server and THE EXCHANGE; the AX630 AI board that talks, tells dreams, hears meetings and voice notes and answers as THE GUIDE; who answers first; THE MIND, its rings, THE HUB'S ENDPOINTS, THE MIND AT WORK and the streamed voice |
| [THE HOARD](The-HOARD) | the household's own storage on its own machines: FILES, JOBS and CREATIONS in PLACES, who may read a file and for how long, a text read aloud, a picture made to speak or asked, MAGIC VIDEOS, offering a drive (EXTEND or REPLICA) from the hub or any computer, where a file comes from, THE ENGINE ROOM's HOARD, and what is coming |
| [Boards](Boards) | the optional handhelds: every supported board, its controls, its pages, the T-Watch S3's faces, the T-Glass, care, routines (GLOW, the CASINO, CHORUS, cards, tags taught a routine), sounds, battery, settings |
| [The T-Watch Ultra](The-T-Watch-Ultra) | the biggest watch: sleep, steps and walks, cards and TOUCH, FLARE as its TV remote, haptics, HOURS, BOOKS, THE INDEX and its SD card, meetings and voice notes, the mesh relay, its mouth, the instrument, and what is coming -- DAEMONS on the wrist |
| [The T-Glass](The-T-Glass) | the glasses: one screen before one eye -- HOME, a note a page at a time, the daemon, DARK; a care's moment, the morning's dream, pairing by a long hold, fitting the picture to the prism |
| [Flashing and linking](Flashing-and-linking) | `updateCompanion.sh`, `linkCompanion.sh` and `box3.sh`, checks down the cable, and what to do when a board looks dead |
| [Home Assistant and the BOX-3](Home-Assistant-and-the-BOX-3) | HOME in PLACES on the app, the site and the Tab5; the BOX-3 as the home's voice assistant with the daemon for a face; the daemon as Home Assistant's conversation agent |
| [Away from home](Away-from-home) | the relay through your own n8n, reading its executions, and keeping your computer reachable |
| [Feelings and expressions](Feelings-and-expressions) | how it feels and how it has been cared for, and how every host shows it -- from its own sprite, in its den |
| [Talk to your daemon](Talk-to-your-daemon) | hold to talk, TALK hands free and the words it acts on, read aloud, who answers (the Tiiny, the hub's endpoints, the boards, n8n), and what it takes on your own machines |
| [Chat with your daemons](Chat-with-your-daemons) | writing to every daemon you have brought out: the list, typing and dictating, hearing it, one that has gone home, the menu, away from the hub, deleting, what stays home |
| [Texting RoverByte](Texting-RoverByte) | RoverByte in iMessage: what to text it, who may and at what level, the Owner having someone texted, and the project's daemons by text |
| [Meeting others nearby](Meeting-others-nearby) | the Bluetooth beacon, a meeting by touch, broadcasts to every daemon, notifications, and LoRa's MESH on the boards that have it, with its relay |
| [Trading](Trading) | trading a daemon with another player through the hub's EXCHANGE: joining, TRADE IT and LEND IT, the swap at SYNC, loans, what keeps it fair |
| [Settings](Settings) | the save path and its backups, YOUR SAVES, `server/config.json`, every settings card, THE WEATHER, each device's own settings and its sound, DEVELOPER MODE and its </> tab |
| [Server API](Server-API) | every route the server answers |
| [Troubleshooting](Troubleshooting) | the widget stuck looking, presses kept, pairing by name, a board that looks dead, a device with no sound, a silent Fire, a bridge waiting for its board, a phone build that fails |

## Elsewhere in the repository

- [README](https://github.com/CodeMusic/daemons-companion/blob/main/README.md) -- the companion in a page.
- [MICRO-START](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-microstart.pdf) -- the game in five pages.
- [QUICK-START](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-quickstart.pdf) -- the game in 25 large-type pages, for a first time.
- [The DAEMONS player's manual](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-manual.pdf) -- the
  game, for the player who holds it.
- [THE COMPANION](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-companion-manual.pdf) -- this app, all of it,
  in 85 pages: your daemon AWAY, the days, the house's mind, the devices and every setting.
- [THE OLD WORD](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-etymology.pdf) -- where the word daemon came from, and why it is
  said DAY-mons.
- [PRINCIPLES OF MIND](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-textbook.pdf) -- CALLOW SCHOOL's TEXTBOOK as a university textbook, seven floors from Language to Error.
- [THE STREAM](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-stream.pdf) -- the lectures of the MARKS and the ROOTS, taught in full.
- [SUNG INTO BEING](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-sung-into-being.pdf) -- every daemon's song by its key: its words, its notes, and what it does.
- [docs/FIELD-GUIDE.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/FIELD-GUIDE.md) -- a walk
  through everything, with what you should see at each step.
- [docs/HARDWARE.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/HARDWARE.md) -- every board's pins
  and parts, with sources.
- [docs/DEVICES.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/DEVICES.md),
  [docs/REMOTE.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/REMOTE.md),
  [docs/LORA.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/LORA.md),
  [docs/BROADCAST.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/BROADCAST.md),
  [docs/TAB5.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/TAB5.md),
  [firmware/box3/README.md](https://github.com/CodeMusic/daemons-companion/blob/main/firmware/box3/README.md),
  [docs/ONEAPP.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/ONEAPP.md),
  [docs/HUB.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/HUB.md),
  [docs/CHAT.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/CHAT.md),
  [docs/TRADING.md](https://github.com/CodeMusic/daemons-companion/blob/main/docs/TRADING.md) -- the designs behind
  these pages.
- [TODO.md](https://github.com/CodeMusic/daemons-companion/blob/main/TODO.md) -- the work, decided and not done. The
  `C-` numbers on these pages are its tickets.

**Nothing of Nintendo's is in this repository.** The daemon art it shows is DAEMONS' own, and it reads and writes a
DAEMONS save without any of the game's code. Every in-game and on-screen word is still a draft.
