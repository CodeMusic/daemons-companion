# The one app

**One app for everything: the game, the companion, the LIBRARY and the NOTEBOOK** (C-186, docs/ONEAPP.md). The
companion's app grew into it -- there is no second app. Play DAEMONS, SEND a daemon out of your party, care for it,
read what the game has given you, and bring it home again, all in one place. The whole app is told in its own book,
**[THE COMPANION](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-companion-manual.pdf)** (a PDF of 76
pages, C-321), which also stands on the LIBRARY's MANUALS shelf.

*In testing.* It is handed out through TestFlight (C-210): to our own testers now, and to testers outside once Apple's
beta review has passed the build uploaded for them. It is not on the App Store; whether and how it is published is
decided later. It collects nothing for its developer:
[PRIVACY.md](https://github.com/CodeMusic/daemons-companion/blob/main/PRIVACY.md).

**On the home screen it is called DAEMONS** (C-267), with a new icon. Its bundle id and slug stay as they were.

## Where it runs

| | the game | the companion, the LIBRARY, the NOTEBOOK |
|---|---|---|
| **iPhone** | GAME, a tab | every tab |
| **iPad** | upright, GAME is a tab; **on its side, the game on the left and the companion beside it** | every tab |
| **a browser** | the [DAEMONS playground](https://github.com/CodeMusic/daemons-eudaimonia): the game with the companion's site in a tab | the companion's site (`./bindCompanion.sh`, or served by [the hub](The-hub-and-its-AI)) -- everything but GAME |
| **a Mac** | **the iPad app** (C-210), from TestFlight: it runs on an Apple Silicon Mac; a native Mac window comes later | the same app's tabs; or the site |

**TestFlight** hands one build to the iPhone, the iPad and the Mac (C-210), so a Mac opens the app like any other. A
developer can still run it from Xcode, on My Mac (Designed for iPad).

## The game in the app (C-187)

**Nothing of Nintendo's is in the app.** You give it your own FireRed (for CONTENT) or LeafGreen (for CONTEXT), once,
from Files. The app knows it by its SHA-1, downloads our BPS patch from the DAEMONS release on GitHub, applies it on the
device and checks the result's SHA-1 too. Your original is kept untouched beside it.

It plays with the mGBA core in a web view (EmulatorJS, the same version the playground uses). In DEVELOPER MODE
(C-268), under the game: frames run and drawn, and whether the sound is running ([Settings](Settings#developer-mode)).

**The buttons are on the screen** wherever there is a touch screen -- the iPhone and, since C-235, the iPad too (iPadOS
calls itself a Mac, so the game's controls were hidden there). If the game's start stops short of showing them, they
are put back within a few seconds (C-263).

**A controller** -- the GameSir Pocket Taco that clips round the phone, or any game controller iOS knows -- is read by
the app itself and its buttons handed to the game (C-263; the web view's own controller support never heard it). Held,
the game moves to the top half and the controller is drawn under it, each button with what it is in the game: **A** and
**B** are A and B, **X** and **Y** and the **M** buttons (the shoulders) are **L** and **R**, the menu button START and
the options button SELECT. **CONTROLLER**, above the game beside ‹ TITLE, chooses that layout by hand; **ON-SCREEN
CONTROLS** goes back. The buttons stay at the top, where a controller over the phone's lower half leaves them in reach.
*Still to try with the Pocket Taco itself.*

**A keyboard** -- an iPad's or a Mac's -- has **A on X and B on Z**, as mGBA has them (EmulatorJS's own defaults are the
other way round). They are swapped once; a key you set by hand in EmulatorJS's controls is never undone.

**Back from elsewhere** (C-265). Leave the app -- for another Space on the Mac, the background or the lock screen --
and come back, and a game the app still wants running plays on, its buttons answering; a button held when the touch
was lost is let go. *Not yet seen on a device.*

**HOW TO PLAY** (C-264). On GAME's title, under PLAY, and on the card before a game is chosen: a purple frame with three
books, shortest first -- **MICRO-START** (five pages), **QUICK-START** and the **USER MANUAL** -- each opening in a reader
over the game panel, at whatever size the panel is (drag the divider and it follows), with **‹ MAIN MENU** back to the
title. While playing, the game holds still under it and **‹ BACK TO THE GAME** goes on where it was. It opens while
playing from **? HOW TO PLAY** in the companion's header (beside ⚙), which brings the game panel into view for it --
the button reads **✦ WHAT'S NEW** until this build's notes have been opened
([below](#how-to-play-and-whats-new)).
It is under **Help** on the menu bar too, the iPad's and the Mac's (**How to Play DAEMONS**), and from there it opens
before pairing as well, over the pairing screen. The books are DAEMONS' own PDFs, fetched as published and
kept on the device, as the LIBRARY keeps them; none of them is in this repository. On the site, the header's button opens
them over the page. Words DRAFT.

**Updates.** The list of releases is read live from GitHub. When a newer DAEMONS is out, a strip shows above the game.
One tap remakes the game from your original, and it starts again from the same save.

## One save (C-188)

The game's save **is** the companion's save. Showing the companion pauses the game. The rule SYNC has always had --
never write a save while the game runs -- becomes the app's rhythm.

**Every save SYNCs by itself** (C-261). The app reads the game's save memory each second and takes a save once it has
held still (never one half written). The moment one lands it is SYNCed: SEND a daemon, save, and it is with the
companion before you have closed the menu -- no SYNC to press. **Play never stops for it**: what SYNC wrote (a daemon
AWAY, a trade, the CASINO's coins) goes into the running game as well as the save -- the app takes the game as the
emulator holds it, finds each change by the save's own bytes, writes it in and puts the game back on the same frame.
Only when that cannot be done safely (the game changed those very bytes since its save) does the game start again
from the save (CONTINUE), as it used to, and a line under the game says why. Only the game the companion follows is
SYNCed this way; the first SYNC, which marries a save to the companion, is still the button.

**Paired with a companion** (a computer or [the hub](The-hub-and-its-AI)), the device's save is the real one. After
each game save the app sends it to the companion, which keeps it as a **mirror** (`mirror.sav` beside its database,
never the save path you set). Boards at home and the hub's AI then see the same daemons. A SYNC from the app pauses the
game, waits for the save to cross, and takes the mirror back before play goes on. Each side is known by SHA-1: when both
have moved, the device wins. Choosing a save path in SETTINGS ends the mirror. *Still to check on an iPad, paired.*
Paired, a save is SYNCed by itself only once the companion has taken it as the mirror -- never another game's.

- **A late save never undoes a SYNC.** The app sends the copy it last agreed with; a save arriving after the companion
  has moved on (a SYNC wrote it while the game's save was still on its way) is refused, and the device takes the
  companion's copy at its next look.
- **It never goes backwards without asking.** If one save has less play than the other, GAME shows both and you
  choose which to go on from. The other stays in the companion's history.
- **Each game has its own save.** GAME, **GAMES** lists CONTENT and CONTEXT, and their testing builds when you have them.
  Add both your ROMs and choose which to play; each save follows you to your other devices. The first time, the app
  asks which game your save is from.
  Your companion follows one of them, CONTENT or CONTEXT: change it in SETTINGS, **YOUR GAMES**, once every daemon is
  home.
- **Another game never takes the mirror's place** -- a new game begun in the app, say. The app offers to keep that
  game on the companion as a save of its own instead, and SETTINGS, **YOUR SAVES** chooses which save the companion
  reads ([Settings](Settings#your-saves), C-215).

## RECEIVED

When a SYNC brings something -- a daemon you SENT, one that came by a trade or a gift, an item into your PC -- a framed
popup says so over whatever is on screen, the game too: **"{your name} Received"**, the daemon (or the item and how
many), and **"From {who sent it}"** -- you, for a daemon you SENT; the other player, for a trade or a gift. One at a
time; a tap puts it away. The site shows the same, for its own SYNC and for any it did not ask for (a save watched on
the computer, the playground's game, a paired phone). Words DRAFT.

## HOW TO PLAY and WHAT'S NEW

The header's **? HOW TO PLAY** (C-264, above) reads **✦ WHAT'S NEW** (**✦ NEW** where the header is narrow) until this
build's notes have been opened, or until a span told by the house's mind lands unread (C-318). It opens a dialog with
the build you are running and its notes, as headed sections. Tap the build's number for the **TIMELINE**: every
TestFlight build a bead on one line, any span already told shown as a tag over the beads it covers. Choose an older
build and **✦ TELL ME** asks the house's mind (the Tiiny first, then the hub's endpoints, then its boards) to tell
everything that changed from then to now; **⟷ ANY SPAN** picks both ends. While it thinks, the daemons dance and the
house mutters; you may close the dialog, and the tag lands anyway, as a page of its own. HOW TO PLAY is still a tap
away, in the dialog. Every word DRAFT.

## The iPad on its side (C-189)

Turn the iPad on its side (both sides 700 points or more) and the game stays on the left, always playing, with the
companion -- header, tabs and page -- in a column on the right. The game is mounted once, so turning the iPad never loses
play.

**What the game just gave you** opens beside it. Each time the game saves, the save is read again. A NOTEBOOK page just
filed (**JUST FILED**, open to read) or the INDEX card of a daemon just met or bound (**JUST MET**, **JUST BOUND**) shows
above the companion's page until you put it away. What the save already held when the app opened is never "new". It is
known at the game's next save, not before: live memory is not read.

## The LIBRARY while you play

Everything in [Your game on the companion](Your-game-on-the-companion) is here, read from the same save: the
NOTEBOOK, THE GUIDE, THE SUBTLE LAYER, the full INDEX cards in their colours. Each opens when the game gives it, never
before. **READ ALOUD** reads any chapter of THE SUBTLE LAYER or THE GUIDE, or any NOTEBOOK page, a paragraph at a time
(C-208).

**The LIBRARY is a bookcase** (C-320): a walnut case with a brass plate on each shelf, every book standing face out by
its own cover -- **FOUND IN THE GAME** (the books your save has found), **MANUALS** (QUICK START, THE PLAYER'S MANUAL,
**THE COMPANION**, THE WATCH, THE GLASSES, THE CARDPUTERS, THE KODE DOT, PLAYING TOGETHER, A BIGGER MIND), **HISTORY AND STUDY** (THE OLD WORD, CALLOW SCHOOL, THE STREAM, SUNG INTO BEING), **DESIGNS** (EMBODIED, a design for review, C-549) and **YOUR OWN
PAGES** (NOTEBOOK, SONGBOOK, THE BOOK OF QUOTATIONS, STREAM). The manuals are DAEMONS' own PDFs, fetched as published and kept on the device.
**THE COMPANION** ([PDF, 85 pages](https://github.com/CodeMusic/DAEMONS/blob/main/docs/DAEMONS-companion-manual.pdf),
C-321) is this app's own manual, reprinted as the app changes. **The reader keeps its place** (C-309): a sync, a redraw
or the app opened again comes back to the same book, page and line. While a book reads aloud, it lends the reader its
own look -- its colours, a ribbon of its chapters with the one heard lit, and NOW READING.

**THE ROAD AHEAD** (YOU, C-191): where your save is and the next step, the fights and trainers still ahead, the places
open to you and their wild daemons. Nothing past the next step is shown, and no hidden book or secret is ever in it.
Its words are DRAFT.

## Devices from the app (C-190)

**THE HUB** card, at the top of DEVICES in PLACES, says what the companion you are paired with adds beyond a phone
alone: the save it mirrors, its AI boards answering, its LoRa boards and when each was last heard. A phone alone says
plainly that everything works there but the AI. Under it, **WHO ANSWERS FIRST WHEN YOU TALK** (C-211): the Tiiny
(once its address is given), the hub's AI board or n8n, each with a green or red dot. SETTINGS' **THE MIND** and **THE
MIND AT WORK** show every mind the app can reach and everything they are doing
([The hub and its AI](The-hub-and-its-AI#the-mind-c-307)).

The boards are reached over Bluetooth as the phone already carries them ([Boards](Boards)).

## Building it

`./bindCompanion.sh phone` builds the app onto a plugged-in iPhone. `COMPANION_DEVICE=<name or UDID>` chooses which
device, an iPad as well as an iPhone ([Running the companion](Running-the-companion)). A device needs Developer Mode on.
