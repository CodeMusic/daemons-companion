# THE MEALS: what you give, and what it costs

*DRAFT, 2026-11-29. The user described it that day. Built 2026-11-30 on the hub, the app and the site (C-635, C-636; the menus with
their emoji in `server/data/meals.json`, the rules in `server/src/damagotchi/meals.ts`); the sprites (C-620), the widget's MENU
key and the boards are still to come. Every word a person reads in it is a
draft, and every number below is a first guess to be tuned by play.*

## 1. One tap stays one tap

FEED and DRINK keep doing what they do now, on every device: one tap, the daemon is fed or has drunk, its jingle plays.
The meals are a second way in, never a step in the way.

| device | the plain care | the meals |
|---|---|---|
| the app, the Tab5, the handhelds | a tap | **press and hold** FEED or DRINK: the day's three choices and DESSERT |
| the widget | a tap | a small **MENU** key: the widget turns to the three choices and DESSERT, each **an emoji**; choosing one gives it and the widget turns back (an iOS widget takes taps only -- a hold opens iOS's own menu) |

## 2. Three by the hour, and dessert

The choices follow the companion's clock (the daemon's own day, as its sleep does):

| when | FEED offers | DRINK offers |
|---|---|---|
| 05:00 -- 10:59 | three breakfasts | three morning drinks |
| 11:00 -- 16:59 | three lunches | three daytime drinks |
| 17:00 -- 04:59 | three dinners | three evening drinks |
| any time | DESSERT, a fourth key | -- |

The three are picked each day from a larger menu (seeded by the day, so every device shows the same three). Every
food has its sprite drawn ahead of time and kept, as the daemons' are; the widget shows its emoji instead.

## 3. What a meal does: shown before you choose

Each choice shows, on its card, what it gives and what it costs -- the user, 2026-11-29: *shown up front*. Three
measures:

- **HEALTH** -- the body: what lasts.
- **ENERGY** -- what it can do now.
- **MANA** -- skill, ability, its own magic: what it is able to make of itself.

Some meals are simply good. Some are bargains with a price, as the game says elsewhere that nothing is as simple as it
seems: *magic always costs something*. A price is shown as plainly as the gift, with when it comes due.

| a meal (examples) | HEALTH | ENERGY | MANA | the price |
|---|---|---|---|---|
| grilled chicken, greens | ++ | + | ++ | none: a satisfying meal |
| porridge and fruit | + | + | + | none |
| a candy bar | -- | +++ now | -- | ENERGY falls by more than it gave, about an hour later |
| coffee | -- | ++ now | + | **borrowed from the future**: ENERGY -- in three hours (the crash is the repayment) |
| water | + | -- | + | none |

## 4. The idea under it

Coffee does not make energy; it moves it -- from the self of three hours from now to the self of now, and the crash is
that later self being paid back. That is the shape of a bargain the game keeps coming back to: what is borrowed is
owed. Fred Alan Wolf's *The Yoga of Time Travel* (2004) frames time as something the mind can move through rather than
only endure; here the player feels the plainest version of it, in a day's energy.

## 5. Decided, and still to decide

- HEALTH, ENERGY and MANA sit **beside** FED and WATERED (the user, 2026-11-29).

- The full menus: **nine foods each** (the user, 2026-11-29) -- seven menus, 63 foods, each with its emoji and sprite,
  kept in THE HOARD (the user's pick); and the numbers, tuned by play.
