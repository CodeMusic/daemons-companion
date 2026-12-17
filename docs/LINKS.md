# Links by touch and by LoRa (C-222)

***DESIGN, 2026-12-17, DRAFT. Nothing here is built.*** *The user, 2026-10-28: "via device proximity (so WAN, Bluetooth,
LoRa, NFC)"; and 2026-12-16, by multiple choice: "Keep it open and design NFC and LoRa links here".* The other ways in have
their own tickets: the internet C-278, accounts C-226, the lobby C-227, Bluetooth C-246.

## The rule both follow

**The link introduces; the exchange does the trade.** A tap or a frame carries a short number or an id, and nothing else.
The hub (or THE COMMONS, between homes) looks it up, checks who may, and answers with what is really there.

Why no daemon is ever sent over the link itself, though its 80-byte record would now fit in one LoRa frame:

- **A swap has to be agreed in one write** (docs/TRADING.md, Fairness). Two boards alone cannot do that: if the last message
  is lost, one side has traded and the other has not, and the daemon is in two games or in none.
- **The ledger** that refuses a restored save lives on the exchange.
- **The save is written at SYNC**, so a trade agreed in a field would still wait for home.

It also makes a forged frame harmless: the most it can do is point at an offer its reader was already allowed to see.

## What exists today

| | built | missing |
|---|---|---|
| **NFC** | TOUCHSTONE's HOLD A CARD (C-124), where a stranger's card is a meeting and nothing changes hands; TOUCH on the T-Watch Ultra (C-176), which is a tag for a moment and a reader the next | a tap that makes friends or opens a trade |
| **LoRa** | presence, waves, words, acts, the two-hop mesh (docs/LORA.md) | knowing that a daemon nearby is a **friend's**; pointing at an offer |
| **Friends** | at home by asking and accepting (`exchange.ts`); between homes by a home's code (`commons.ts`); for a profile by its own code, its guardian approving (`profiletrade.ts`) | a way to ask without typing a code |

## 1. A touch that asks to be friends (NFC)

Both players open TOUCHSTONE, TOUCH, and hold their boards together. Each is asked on its own screen; a yes sends the ask.

```
 board A (shows)            A's hub / THE COMMONS            board B (reads)
 TOUCH opened  ----------->  a TOUCH NUMBER for A
 'D''M' number species 02                                    reads the 10-byte identifier
                             whose number is it?  <--------- the number
                             A's player, as B may see it --> "KIT - KIT HOUSE. Ask to be friends?"
 "B asks. Yes?" <----------  B's ask                <------- yes
 yes ---------------------->  accepted, if A may accept it
```

- **The touch number** is four random bytes made by the server, good for **one use and sixty seconds**. It replaces the
  hourly tag in the identifier the Ultra shows, and the ninth byte says which it is (`01` a meeting, as now; `02` a touch
  number). The hourly tag itself cannot be used: it is sent openly over Bluetooth and LoRa, so anyone who had heard it
  could claim a touch that never happened.
- **The identifier is enough.** Any reader gets it while selecting the tag, so the simple readers need no new protocol.
- **Wrong numbers are counted**, as wrong codes already are: a pause after eight from one address in ten minutes.
- **A touch is also a meeting**, as now. With no hub in reach it is only that, and the screen says so.

**A touch never skips a yes that is already required:**

| between | what a touch does |
|---|---|
| two players of one home | friends, once both have said yes |
| a profile whose guardian approves friends | the friend waits for the guardian, as with a code |
| players of two homes | the **homes** ask. Friendship on THE COMMONS opens one home's players and offers to the other's, so a board may ask but only the hub's TRADE page or a paired phone may accept |

### Which boards can touch

One side has to be able to **show** itself as a tag.

| board | reads | shows |
|---|---|---|
| T-Watch Ultra (ST25R3916) | yes | **yes**, built (C-176), not yet tried by hand |
| Kode Dot (ST25R3916B), Cardputers with the CC1101 + NFC cap | to come (C-427, C-445, C-448) | the chip can; not built |
| T-Embed CC1101 (PN532), M5 Dial (WS1850S) | yes | no |
| iPhone | in the app, once it has the NFC capability | no |

Two Dials therefore cannot touch. They use a card:

### The invitation card

An NTAG card written by any reader board: C-124's format with a new kind, `3`, and an eight-letter code in place of the
note. Hand it over; a reader board or the code typed into the app asks to be friends. The code is good for **seven days
and one use** (as THE AETHER's invite is), because a card can be copied or lost. A card holding a daemon is never written over.

### The phone, and a fault in what C-176 built

The Ultra's tag holds `daemons://link?device=...`. **An iPhone does not open a custom scheme from a tag held to it**: Apple's
background reading takes `https` universal links (and its own schemes) only, on an iPhone XS or later
([Apple](https://developer.apple.com/documentation/corenfc/adding-support-for-background-tag-reading.md)). So tap to pair
needs either a universal link, which waits for a public https address with Apple's association file on it (C-278), or a
TAP THE WATCH button that reads the tag inside the app. The button needs no domain, so it comes first.

## 2. A touch that opens a trade (NFC)

The same touch between two players who are **already in reach of each other** (one home, or friends). In place of the ask,
B's board lists what A has on offer to B, and "nothing on offer" if there is none. Choosing one is the exchange's own
`accept`: the same lock, the same single write, the same SYNC. A trade needs a daemon in return, so B picks an AWAY one.
Nothing new is stored, and a touch grants no reach that a player did not have.

## 3. A friend nearby, and an offer pointed at (LoRa)

LoRa reaches much further than a room, and anyone on the band can hear it or send a false frame. So **LoRa never starts a
friendship**. It serves players who are friends already.

- **A FRIEND IS NEAR.** Boards know their own home's tags today (`ours`) and no one else's. Each hub would give THE COMMONS
  its boards' current hourly tags, and take its friends' back. NEARBY then marks a friend's daemon with its player's
  name. The tags change every hour, so a friend learns only that you are near now, and a board away from its hub for more
  than an hour stops recognising them. A profile whose meetings are off is never included, nor is a board with meeting off.
- **SHOW AN OFFER.** In NEARBY, on a friend: a new frame kind, `9 POINT`, sent to their tag with no hops, its text
  `O <offer id>`. Their board asks its own hub for that offer and shows what the **exchange** says it is, or nothing.
  Out of reach of the hub, it keeps the last eight for a day and shows them when it is home.
- **On the air**: an offer id makes a frame of about 40 bytes, 0.3 s at SF9 and 125 kHz; a beacon is 0.22 s and the longest
  message 0.6 s (computed, not measured). It is sent only when a player presses, so the air stays as quiet as it is.
- **Old firmware** shows nothing for a kind it does not know, and may pass it on if it has hops, which is why it has none.

## What is sent, and what is not

On the air or on a tag: a number or an id, a species, the daemon's name as the game has it. Never a player's name, a home's
name, a token, a friend code that lasts, or a daemon's record. Names appear only on the screen of someone the exchange has
already allowed to see them.

## Building it

| piece | where | lane |
|---|---|---|
| **1** The touch number and the invitation code: make, look up, use once, run out; the yes rules above; tests over HTTP with two homes, as `commons.test.ts` has | `server/src/commons/` | hub |
| **2** TOUCH's number and its two questions on the Ultra; reading it on the CC1101 and the Dial; the invitation card | `firmware/esp32/src/radios.cpp` | esp32 |
| **3** TAP THE WATCH in the app, and the invitation's code in TRADE | `app/` | app |
| **4** A touch that opens a trade | server, then boards | hub, esp32 |
| **5** Friends' tags through THE COMMONS, then SHOW AN OFFER | server, then `lora.cpp` | hub, esp32 |

Piece 1 can be built and tested with no hardware. Pieces 2 and 5 each need two boards in hand.

**To mend in piece 2 whatever is decided**: READ MY TAG on the T-Embed CC1101 does not know a companion's touch
(`runReadMyTag`'s PN532 path never calls `companionTouch`, though the other readers' path does), and it gives a 7-byte
buffer to a read that may return the Ultra's 10-byte identifier.

## For the user to decide

1. **May LoRa ask a stranger to be friends?** Recommended: no, as above. A touch means the two people are standing
   together; a radio heard from a street away does not, and children play.
2. **Who accepts between homes?** Recommended: only the hub's page or a paired phone, as above.
3. **The words** TOUCH, SHOW AN OFFER, A FRIEND IS NEAR, TAP THE WATCH: all DRAFT.
