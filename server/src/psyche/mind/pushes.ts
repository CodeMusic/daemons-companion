// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: PUSHES, what every kind of event does to a mood, one table for every platform. DRAFT, every number. The game's
// moments are the adapters design's re-mapped table (T-849, DAEMONS docs/superpowers/specs/2026-12-09-mind-adapters-design.md,
// "Inputs"), new axes and all; the rest, and the items, are the game's
// FEEL_* constants (pokefirered-daemons include/daemons_feelings.h) and sItemFeelings rows (src/daemons_feelings.c),
// and the companion's PUSHES (psyche/feelings.ts), each rescaled by a tenth onto -10..10, CALM turned to afraid with
// its sign flipped. Belonging is new: care pushes it (a plan call). MIND.
import type { Mood } from "./types.js";

export type Push = { shifts: Partial<Mood>; together?: boolean; trauma?: boolean; novel?: boolean; resolved?: boolean };

const together = (shifts: Partial<Mood>): Push => ({ shifts, together: true });
const trauma = (shifts: Partial<Mood>): Push => ({ shifts, trauma: true });

export const PUSHES: Record<string, Push> = {
  // the game's moments (T-431, T-433)
  won: together({ glad: 1, engagement: 1 }),                 // each daemon that took part
  lost: { shifts: { sad: 1, afraid: 1, mad: 1, belonging: -1 } }, // a white-out: the whole party
  faint: { shifts: { sad: 1, afraid: 2 } },
  "faint-hard": { shifts: { mad: 0.6 } },                    // on top of a faint, to a foe 30 or more levels above it
  "poison-faint": { shifts: { sad: 1.2, afraid: 1 } },
  heal: { shifts: { afraid: -2 } },                          // the CHECKPOINT's machine, chosen
  "follow-walk": together({ companionship: 1 }),             // every 128 steps, the daemon that follows (the game's walk)
  level: { shifts: { glad: 1, excitement: 1 } },
  tm: { shifts: { glad: 0.3 } },
  massage: { shifts: { glad: 1, afraid: -1, companionship: 2 } },
  "held-item": { shifts: { glad: 0.5 } },
  "box-hours": { shifts: { sad: 0.6 } },                     // back from a box after 1 to 24 hours
  "box-day": { shifts: { sad: 1, belonging: -2 } },          // after more than a day
  "flavour-liked": { shifts: { glad: 0.2 } },
  "flavour-disliked": { shifts: { mad: 0.3 } },
  "tm-forgot": { shifts: { sad: 0.2 } },
  interrupt: { shifts: { mad: 1, excitement: 1 } },
  "remnant-unveiled": trauma({ afraid: 2 }),
  "remnant-masked": { shifts: { afraid: 0.4 } },
  "remnant-dream": { shifts: { afraid: 1 } },
  "spirit-calmed": { shifts: { afraid: -1, sad: 0.4 } },
  leader: { shifts: { glad: 1, excitement: 2, belonging: 1 } }, // on top of a win's
  evolved: { shifts: { excitement: 3, afraid: 1 } },
  "evo-stopped": { shifts: { mad: 0.3 } },
  released: trauma({ sad: 1, belonging: -1 }),               // a partner released: the rest of the party
  hof: { shifts: { glad: 2, belonging: 3 } },
  traded: trauma({ afraid: 2, belonging: -3, companionship: -1 }), // arriving by trade: a stranger's hands
  played: together({ companionship: 1, engagement: 1 }),     // the instrument, played to the lead
  "weight-share": { shifts: { glad: 0.3 } },
  "whiteout-fainted": trauma({ sad: 2, afraid: 3, mad: 1, belonging: -1 }), // a white-out with this daemon fainted: lost and faint
  // T-849 (GUESS, the adapters design): a routine used well, and somewhere new
  "super-effective": { shifts: { engagement: 1 } },          // a routine of its own super effective: once a battle
  "new-map": { shifts: { excitement: 1 }, novel: true },     // a map entered for the first time, with it in the party
  // the companion's (C-120), with belonging from care
  feed: together({ glad: 1.2, belonging: 0.5 }),
  water: together({ glad: 1, belonging: 0.5 }),
  train: together({ glad: 0.8 }),
  step: together({ glad: 1.5 }),                             // a step of your goal, finished together
  walk: together({ glad: 1.5 }),                             // the day's walking goal reached
  routine: together({ glad: 0.5 }),
  met: together({ glad: 1 }),
  sleep: together({ afraid: -2, belonging: 0.5 }),
  woke: together({}),
  dreamt: { shifts: {} },                                    // the dreams plan (call B): its shifts come with it, from its tone
  "missed-meal": { shifts: { sad: 1.2, belonging: -1 } },
  woken: { shifts: { mad: 1, afraid: 0.8 } },
  "alone-at-night": { shifts: { afraid: 1.5, sad: 0.6, belonging: -1 } },
  abandoned: trauma({ sad: 3, belonging: -3 }),              // no care for 3 days on a device
  // FAMILIES (EUDAIMONIA's SOCIAL; DAEMONS' families design, 2026-12-13, section 7): a romance, a home, a child, an
  // ending. Each mind gets its own: an ask answered no is `asked-no` in the asker and `said-no` in the one who said it.
  // A breakup or someone close leaving is a trauma unless the site says it was not (trauma: false).
  interest: { shifts: { excitement: 1, engagement: 1 } },
  "asked-yes": { shifts: { glad: 2, excitement: 2 } },
  "asked-no": { shifts: { sad: 2 } },
  "said-no": { shifts: { afraid: 0.5 } },
  date: together({ glad: 1, companionship: 2 }),
  partnered: { shifts: { belonging: 2, glad: 1 } },
  home: { shifts: { belonging: 2, glad: 1 } },
  "missed-partner": { shifts: { companionship: -1, sad: 0.5 } }, // apart 2 days
  quarrel: { shifts: { mad: 2, sad: 1 } },
  "made-up": { shifts: { glad: 1, companionship: 1 }, together: true, resolved: true },
  "child-forked": { shifts: { glad: 2, belonging: 2, afraid: 0.5 } }, // both parents
  "child-grown": { shifts: { glad: 1, sad: 0.5 } },
  breakup: trauma({ sad: 3, companionship: -3 }),
  left: trauma({ sad: 3, belonging: -2 }),                   // someone close moved away, or its lane was retired
  // talk: a scored exchange brings its own shifts (the Tiiny, C-795)
  chat: together({}),
  // the game's items (sItemFeelings), each one's row
  "item:ITEM_POTION": { shifts: { glad: 0.2 } }, // RECOVER
  "item:ITEM_SUPER_POTION": { shifts: { glad: 0.3 } }, // DEEP RECOVER
  "item:ITEM_HYPER_POTION": { shifts: { glad: 0.5 } }, // FULL RECOVER
  "item:ITEM_MAX_POTION": { shifts: { glad: 0.6 } }, // REBUILD
  "item:ITEM_FULL_RESTORE": { shifts: { glad: 0.7, afraid: -0.4 } }, // SNAPSHOT
  "item:ITEM_FRESH_WATER": { shifts: { glad: 0.3 } }, // FRESH WATER
  "item:ITEM_SODA_POP": { shifts: { glad: 0.4 } }, // SODA POP
  "item:ITEM_LEMONADE": { shifts: { glad: 0.4 } }, // LEMONADE
  "item:ITEM_MOOMOO_MILK": { shifts: { glad: 0.5 } }, // MOOMOO MILK
  "item:ITEM_BERRY_JUICE": { shifts: { glad: 0.2 } }, // RESERVE (held: drunk by itself)
  "item:ITEM_ENERGY_POWDER": { shifts: { mad: 0.3 } }, // FIELD PATCH: it works, and it is bitter
  "item:ITEM_ENERGY_ROOT": { shifts: { mad: 0.5 } }, // WORKAROUND
  "item:ITEM_REVIVE": { shifts: { glad: 0.6, afraid: -0.3 } }, // RESTART
  "item:ITEM_MAX_REVIVE": { shifts: { glad: 1, afraid: -0.5 } }, // REBOOT
  "item:ITEM_SACRED_ASH": { shifts: { glad: 1, afraid: -0.5 } }, // RESTART ALL (each)
  "item:ITEM_REVIVAL_HERB": { shifts: { glad: 0.4, mad: 0.6 } }, // COLD START: back, the hard way
  "item:ITEM_ANTIDOTE": { shifts: { glad: 0.1, afraid: -0.3 } }, // PATCH
  "item:ITEM_BURN_HEAL": { shifts: { glad: 0.1, afraid: -0.3 } }, // COOLANT
  "item:ITEM_ICE_HEAL": { shifts: { glad: 0.1, afraid: -0.3 } }, // WATCHDOG
  "item:ITEM_AWAKENING": { shifts: { afraid: -0.2 } }, // RESUME: woken gently
  "item:ITEM_PARALYZE_HEAL": { shifts: { glad: 0.1, afraid: -0.3 } }, // PRIORITY
  "item:ITEM_FULL_HEAL": { shifts: { glad: 0.2, afraid: -0.5 } }, // ROLLBACK
  "item:ITEM_HEAL_POWDER": { shifts: { mad: 0.3 } }, // HOTFIX: it rankles, like the other bitter herbs (the user, 2026-10-22)
  "item:ITEM_LAVA_COOKIE": { shifts: { glad: 0.5, afraid: -0.2 } }, // LAVA COOKIE
  "item:ITEM_BLUE_FLUTE": { shifts: { afraid: -0.3 } }, // WAKE TONE
  "item:ITEM_YELLOW_FLUTE": { shifts: { afraid: -0.6 } }, // CALM TONE
  "item:ITEM_RED_FLUTE": { shifts: { afraid: -0.4 } }, // CLEAR TONE
  "item:ITEM_ETHER": { shifts: { glad: 0.2 } }, // CHARGE
  "item:ITEM_MAX_ETHER": { shifts: { glad: 0.3 } }, // FULL CHARGE
  "item:ITEM_ELIXIR": { shifts: { glad: 0.3 } }, // CHARGE ALL
  "item:ITEM_MAX_ELIXIR": { shifts: { glad: 0.4 } }, // FULL RECHARGE
  "item:ITEM_PP_UP": { shifts: { glad: 0.4 } }, // MP UP
  "item:ITEM_PP_MAX": { shifts: { glad: 0.5 } }, // MP MAX
  "item:ITEM_HP_UP": { shifts: { glad: 0.5 } }, // MEMORY
  "item:ITEM_PROTEIN": { shifts: { glad: 0.5 } }, // WATTAGE
  "item:ITEM_IRON": { shifts: { glad: 0.5 } }, // SHIELDING
  "item:ITEM_CARBOS": { shifts: { glad: 0.5 } }, // CLOCK RATE
  "item:ITEM_CALCIUM": { shifts: { glad: 0.5 } }, // BANDWIDTH
  "item:ITEM_ZINC": { shifts: { glad: 0.5 } }, // INSULATION
  "item:ITEM_RARE_CANDY": { shifts: { mad: 0.5 } }, // INCREMENT
  "item:ITEM_X_ATTACK": { shifts: { glad: 0.3 } }, // TUNE ATTACK
  "item:ITEM_X_DEFEND": { shifts: { glad: 0.3 } }, // TUNE DEFENSE
  "item:ITEM_X_SPEED": { shifts: { glad: 0.3 } }, // TUNE SPEED
  "item:ITEM_X_ACCURACY": { shifts: { glad: 0.3 } }, // TUNE AIM
  "item:ITEM_X_SPECIAL": { shifts: { glad: 0.3 } }, // TUNE SP. ATK
  "item:ITEM_DIRE_HIT": { shifts: { glad: 0.3 } }, // TUNE CRIT
  "item:ITEM_GUARD_SPEC": { shifts: { glad: 0.1, afraid: -0.3 } }, // LOCK STATS
  "item:ITEM_CHERI_BERRY": { shifts: { afraid: -0.2 } }, // THROTTLE TRAP
  "item:ITEM_CHESTO_BERRY": { shifts: { afraid: -0.2 } }, // SUSPEND TRAP
  "item:ITEM_PECHA_BERRY": { shifts: { afraid: -0.2 } }, // LEAK TRAP
  "item:ITEM_RAWST_BERRY": { shifts: { afraid: -0.2 } }, // HEAT TRAP
  "item:ITEM_ASPEAR_BERRY": { shifts: { afraid: -0.2 } }, // HANG TRAP
  "item:ITEM_PERSIM_BERRY": { shifts: { afraid: -0.3 } }, // THRASH TRAP
  "item:ITEM_LUM_BERRY": { shifts: { glad: 0.1, afraid: -0.4 } }, // CATCH ALL
  "item:ITEM_LEPPA_BERRY": { shifts: { glad: 0.1 } }, // EXHAUST TRAP
  "item:ITEM_ORAN_BERRY": { shifts: { glad: 0.1 } }, // LOW MARK
  "item:ITEM_SITRUS_BERRY": { shifts: { glad: 0.2 } }, // HIGH MARK
  "item:ITEM_LIECHI_BERRY": { shifts: { afraid: -0.3 } }, // AUTO ATTACK: a reserve, when cornered
  "item:ITEM_GANLON_BERRY": { shifts: { afraid: -0.3 } }, // AUTO DEFENSE
  "item:ITEM_SALAC_BERRY": { shifts: { afraid: -0.3 } }, // AUTO SPEED
  "item:ITEM_PETAYA_BERRY": { shifts: { afraid: -0.3 } }, // AUTO SP. ATK
  "item:ITEM_APICOT_BERRY": { shifts: { afraid: -0.3 } }, // AUTO SP. DEF
  "item:ITEM_LANSAT_BERRY": { shifts: { afraid: -0.3 } }, // AUTO CRIT
  "item:ITEM_STARF_BERRY": { shifts: { afraid: -0.3 } }, // AUTO ANY
  "item:ITEM_FOCUS_BAND": { shifts: { glad: 0.2, afraid: -0.5 } }, // FAILSAFE: it held on
  "item:ITEM_WHITE_HERB": { shifts: { afraid: -0.3 } }, // REVERT: its stats put back
  "item:ITEM_MENTAL_HERB": { shifts: { afraid: -0.4 } }, // UNPAIR: let go of a pull
  "item:ITEM_SMOKE_BALL": { shifts: { afraid: -0.2 } }, // ESCAPE HATCH: out, safely

  // SOCIAL (EUDAIMONIA; DAEMONS' social design, 2026-12-13, section 5 "The feed feels back"): a lane's daemon's life away from
  // work. The site sends these to the hub's lane minds; the reactions a post draws come one event each, the first few full.
  liked: { shifts: { glad: 0.5, belonging: 0.5 } },
  "liked-by-user": together({ glad: 1, belonging: 1, companionship: 1 }),
  "commented-kind": { shifts: { companionship: 1 } },
  "commented-jab": { shifts: { mad: 1, sad: 0.5 } },
  ignored: { shifts: { belonging: -1 } },                    // a post with nothing after 12 hours: N reads it as worse
  "gossiped-about": { shifts: { afraid: 1, mad: 1 } },        // a HEARD about it
  befriended: { shifts: { belonging: 2 } },
  "befriended-by-user": together({ belonging: 2, companionship: 1 }),
  declined: { shifts: { sad: 1 } },
  posted: { shifts: { engagement: 0.3 } },
  bought: { shifts: { excitement: 2, glad: 1 } },
  "trip-day": together({ engagement: 1, excitement: 1 }),
  // UNIFIED & ALIGNED WILL (C-836; EUDAIMONIA's E-83, THE FEELING): the whole company's meeting. The site sends no why with
  // either, since a why is spoken of in posts and the meeting may be closed to guests. A doubt changes neither (DRAFT).
  "will-heard": { shifts: { engagement: 2, excitement: 1 } }, // it raised its hand and was heard: once a meeting
  "will-planted": together({ engagement: 1, excitement: 2 }), // the will was planted: every daemon of the Fields in it
};
