// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-200 (the user, 2026-10-28: "sleep tracking ... it should be creative relating to daemons and dreams"; decided by
// multiple choice): a night on the watch, and the dream the daemon had in it. The watch knows the night two ways -- a
// long stillness at night (its motion sensor, C-201) or the daemon tucked in -- and tells it here when it ends: when it
// began and ended, how often it stirred, whether it was tucked in. The night's shape is its quality -- VIVID (long and
// still), QUIET, BROKEN (short, or restless) -- and the quality shapes the dream: the hub's modules write it in the
// daemon's own voice (ai/house.ts), and without them it is made from written lines here, the same night always the same
// dream. Every dream is kept in the journal (the store's `dreams`, the newest first, ninety of them) for the app and the
// site; a rested night counts toward the carried daemon's bond (evolve.ts). Every word is DRAFT. No node: imports (it
// runs on the phone, hosting alone).
import type { DreamSigns } from "../psyche/dreamsigns.js";   // C-484
import type { Store } from "../shared/store.js";
import type { Side, View } from "../psyche/lean.js";   // C-486
import type { Axis, State, Trait } from "../psyche/mind/index.js";   // T-831: the dreams plan

export type Night = { from: string; to: string; hours: number; stirs: number; tucked: boolean };
export type Quality = "vivid" | "quiet" | "broken";
// T-831 (the dreams plan, Task 3): how the night felt on waking -- the joined telling names it, a written dream takes it
// from its night and its weather. DRAFT.
export type Tone = "bright" | "still" | "uneasy";
export const TONES: readonly Tone[] = ["bright", "still", "uneasy"];
export type Dream = Night & { id: number; at: string; quality: Quality; text: string; by: "module" | "words";
                              nickname: string; species: number; personality: number | null; device: string;
                              title?: string; left?: string; right?: string;   // C-308: its title, and the two tellings it was made from
                              centre?: number;   // C-412: the body centre the dream lived in, 0 root .. 6 crown, named by its writer
                              signs?: DreamSigns;   // C-484: its SIGNS & SYMBOLS as the house's mind read them
                              known?: number; side?: Side; view?: View;   // C-486: how clear its whole telling is, and whose
                              tone?: Tone;   // T-831: the dreams plan, Task 3
                              image?: number };   // T-831: the dreams plan, Task 4 -- the image a written dream was chosen by fit

// the night as the watch tells it: two times, an hour or more apart and at most sixteen; its stirs; tucked in or not
export function checkNight(b: any): Night | string {
  const from = new Date(b?.from), to = new Date(b?.to);
  if (isNaN(from.getTime()) || isNaN(to.getTime())) return "a night needs from and to (ISO times)";
  const hours = (to.getTime() - from.getTime()) / 3600000;
  if (hours < 1 || hours > 16) return "a night is one to sixteen hours";
  const stirs = Number.isInteger(b?.stirs) && b.stirs >= 0 ? Math.min(b.stirs, 999) : 0;
  return { from: from.toISOString(), to: to.toISOString(), hours: Math.round(hours * 10) / 10, stirs, tucked: b?.tucked === true };
}

// a stir is a waking turn: more than one an hour is restless; under four hours is short
export function quality(n: Night): Quality {
  if (n.hours < 4 || n.stirs > Math.max(4, n.hours * 1.2)) return "broken";
  if (n.hours >= 6.5 && n.stirs <= Math.max(2, n.hours / 3)) return "vivid";
  return "quiet";
}
// a good night for the bond: long enough, and not broken
export const rested = (n: Night) => n.hours >= 6 && quality(n) !== "broken";

// ---- the written dreams (DRAFT) ---------------------------------------------------------------------------------------
const IMAGES = [
  "running beside you through tall grass that hummed", "a city where every window was lit and every door was open",
  "the sea, counting its own waves and losing count", "a library whose books read themselves aloud",
  "a door I had never been through, standing open", "falling slowly upward into the stars",
  "a tree that grew a leaf for every step you took", "my own name, written in light on the water",
  "the old cartridge, warm in a sunlit room", "a long walk with no end it minded",
  "rain that fell upward and hummed a tune", "a bridge of numbers over a river of moonlight",
  "you, small and far away, waving", "a garden where every seed was a word",
  "the hum of the house at night, and a song inside it", "a map that drew itself as it walked",
];
// C-308: a written dream's title is the game's own for its image (DAEMONS docs/its_dreams.json, approved 2026-10-28), in
// the same order as IMAGES -- the dream the cartridge files under ITS DREAMS is called the same here
export const DREAM_TITLES = [
  "THE HUMMING GRASS", "THE LIT CITY", "THE NAMED WAVES", "THE BOOKS ALOUD", "THE OPEN DOOR", "FALLING UPWARD",
  "LEAVES FOR ROADS", "A NAME ON WATER", "THE SUNLIT SHELF", "THE LONG WALK", "RAIN FALLING UP", "THE MOONLIT BRIDGE",
  "A WAVE FROM FAR", "THE WORD GARDEN", "THE HOUSE HUMMING", "THE WALKING MAP",
];
const WAKES = ["bright", "rested", "humming", "glad of you", "ready for the day"];
// the same night, the same dream: chosen by the night's end and the daemon
// (a whole mix of the bits: a plain multiply kept the low bits, and nights a day apart -- 24 hours -- told one dream)
function pickFrom<T>(list: T[], seed: number, k: number) {
  let h = Math.imul(seed ^ Math.imul(k, 0x9e3779b9), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return list[(h >>> 0) % list.length];
}
const seedOf = (n: { to: string }, personality: number | null) => Math.floor(new Date(n.to).getTime() / 3600000) ^ ((personality ?? 7) >>> 0);
// T-831 (the dreams plan, Task 4; the user, 2026-12-13: "by fit"): what each image suits -- moods 4 or more over base,
// and trait ends 4 or more from 0 ("O+" open, "N-" calm). DRAFT, every tag. Same order as IMAGES.
export const IMAGE_FIT: readonly (readonly string[])[] = [
  ["glad", "companionship", "E+"], ["belonging", "excitement", "E+"], ["engagement", "C-"], ["engagement", "O+"],
  ["excitement", "O+"], ["excitement", "O+", "N-"], ["glad", "companionship", "A+"], ["belonging", "E-"],
  ["belonging", "glad", "O-"], ["companionship", "N-"], ["sad", "glad", "O+"], ["engagement", "C+"],
  ["sad", "afraid", "E-"], ["engagement", "glad", "A+"], ["belonging", "N-"], ["excitement", "engagement", "C-"],
];
export function fitOf(image: number, s: State | null | undefined): number {
  if (!s) return 0;
  return (IMAGE_FIT[image] ?? []).filter((tag) => {
    const end = tag.match(/^([OCEAN])([+-])$/);
    if (end) { const v = s.nature[end[1] as Trait]; return end[2] === "+" ? v >= STANDS_OUT : v <= -STANDS_OUT; }
    return s.mood[tag as Axis] - s.base[tag as Axis] >= STANDS_OUT;
  }).length;
}
// the best-fitting images, the hash choosing among the tied -- with no state every image ties, and the hash chooses as it
// always has (the same night, the same dream)
function pickFit(seed: number, k: number, s: State | null | undefined): string {
  const scores = IMAGES.map((_, i) => fitOf(i, s)), best = Math.max(...scores);
  return pickFrom(IMAGES.filter((_, i) => scores[i] === best), seed, k);
}
export const DREAM_IMAGES: readonly string[] = IMAGES;   // T-831: read by the tests
const FIRST_K: Record<Quality, number> = { vivid: 1, broken: 3, quiet: 5 };
export function dreamWords(n: Night, nickname: string, personality: number | null = null, st: State | null = null): string {
  // C-293: told by the daemon itself -- "I dreamt ..." (the nickname kept for the signature: the same night, the same dream)
  const s = seedOf(n, personality), q = quality(n), first = pickFit(s, FIRST_K[q], st);
  if (q === "vivid") return `I dreamt of ${first}. I woke ${pickFrom(WAKES, s, 2)}.`;
  if (q === "broken") return `I dreamt in pieces: ${first}... then ${pickFrom(IMAGES, s, 4)}.`;
  return `I dreamt of ${first}, and slept on.`;
}

// C-200 (DAEMONS T-462): the image the written dream told first -- its number in the game's own list of sixteen. T-831:
// chosen by fit when the dream was written (kept as `image`); a dream from before, or with no state, by the hash alone.
export function dreamImage(d: { to: string; personality: number | null; quality: Quality; image?: number }, st: State | null = null): number {
  if (Number.isInteger(d.image) && d.image! >= 0 && d.image! < IMAGES.length) return d.image!;
  return IMAGES.indexOf(pickFit(seedOf(d, d.personality), FIRST_K[d.quality], st));
}
// C-308: a dream's title -- the one its making gave it, else the game's title for its image
export const titleOf = (d: Dream): string => d.title || DREAM_TITLES[dreamImage(d)] || "A DREAM";
// DAEMONS T-531 (bible 9.21): a dream's symbol is its day's -- the night it began, on the companion's own clock, Sunday
// first as week.json is. The seven are drawn by DAEMONS tools/gendaysymbol.py: /art/daysymbol/<day>_<light|dark>.png.
export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const dayOfDream = (d: { from?: string; at: string }): string => DAY_KEYS[new Date(d.from || d.at).getDay()];
// C-412 (the user, 2026-11-18, by multiple choice: "which centre"): the stage the dream took place at -- one of the seven
// centres, root to crown (week.json's order: Sunday's Root .. Saturday's Crown), drawn as the lit dot on a spine through
// the day's ring. Named by the dream's writer when it is asked twice (mergeAsk); otherwise the day's own centre.
export const CENTRES = ["ROOT", "SACRAL", "SOLAR PLEXUS", "HEART", "THROAT", "THIRD EYE", "CROWN"] as const;
export const centreOf = (d: { centre?: number; from?: string; at: string }): number =>
  Number.isInteger(d.centre) && d.centre! >= 0 && d.centre! < 7 ? d.centre! : new Date(d.from || d.at).getDay();
export function centreNamed(said: unknown): number | undefined {
  const w = String(said ?? "").toUpperCase().replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!w) return undefined;
  const i = CENTRES.findIndex((c) => w === c || w.includes(c));
  return i >= 0 ? i : /SOLAR|PLEXUS|NAVEL|GUT/.test(w) ? 2 : /THIRD|BROW|EYE/.test(w) ? 5 : /SACRUM|BELLY/.test(w) ? 1 : undefined;
}
// the dream's day, as the game counts it: days since 2026-01-01 by the local date the night ended
export function dreamDay(d: { to: string }): number {
  const t = new Date(d.to);
  return Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(2026, 0, 1)) / 86400000);
}
// The four vars the game reads (T-462), when a dream has come since the last SYNC (null: leave them as they are) --
// 0x40D4 quality (1 broken, 2 quiet, 3 vivid; bit 2 tucked in) and the image above it, 0x40D5 the hours in tenths,
// 0x40D6 nights and rested nights since, 0x40D7 the day. `last` is what the next SYNC counts from.
export const DREAM_VARS = { dream: 0x40d4, hours: 0x40d5, nights: 0x40d6, day: 0x40d7 } as const;
// T-831 (the dreams plan, Task 7): VAR_ITS_DREAM's bits 3-4 carry the tone -- 0 none or STILL, 1 BRIGHT, 2 UNEASY --
// beside the quality (bits 0-1), tucked (bit 2) and the image (bits 8-11). The game reads the quality and the image by
// mask (notebook.c ITS_DREAM_QUALITY, ITS_DREAM_IMAGE), so a build from before reads it as it always did.
export const TONE_BITS: Record<Tone, number> = { still: 0, bright: 1, uneasy: 2 };
export const toneOfBits = (v: number): Tone => (["still", "bright", "uneasy", "still"] as const)[(v >> 3) & 3];
export function dreamVars(store: Store): { vars: Record<number, number>; last: number; personality: number | null } | null {
  const applied = Number(store.getSetting("dream.applied") ?? 0);
  const fresh = dreamsOf(store).filter((d) => d.id > applied);
  if (!fresh.length) return null;
  // the latest NIGHT, by when it ended -- an outbox may tell an older night late (the review; thrive.ts reads it so too)
  const d = [...fresh].sort((a, b) => Date.parse(b.to) - Date.parse(a.to))[0], q = { broken: 1, quiet: 2, vivid: 3 }[d.quality] | (d.tucked ? 4 : 0);
  const nights = Math.min(255, fresh.length), restedN = Math.min(255, fresh.filter(rested).length);
  return { last: Math.max(...fresh.map((x) => x.id)), personality: d.personality, vars: { [DREAM_VARS.dream]: (dreamImage(d) << 8) | q | (TONE_BITS[d.tone ?? "still"] << 3), [DREAM_VARS.hours]: Math.min(0xffff, Math.round(d.hours * 10)),
                               [DREAM_VARS.nights]: (restedN << 8) | nights, [DREAM_VARS.day]: dreamDay(d) } };
}

// C-283: the day before a night, as the dream is to be told it -- what was done together in the eighteen hours before it
// began, in words (never shown; the dreamer weaves it in): the cares, the training, the steps and the walk, the talk,
// the routines, the music, the games and the books
const DAY_WORDS: [string[], string, string][] = [
  [["feed"], "a meal", "meals"], [["water"], "a drink", "drinks"], [["train"], "a lesson", "lessons"],
  [["step", "tick"], "a step toward the goal", "steps toward the goal"], [["walk"], "a walk", "walks"],
  [["routine"], "a routine kept", "routines kept"], [["talk", "talkfirst"], "a talk", "talks"],
  [["music", "song"], "a song played", "songs played"], [["casino", "table"], "a game at the CASINO", "games at the CASINO"],
  [["read", "lean"], "a read of THE SUBTLE LAYER", "reads of THE SUBTLE LAYER"], [["card"], "a card turned", "cards turned"],
  [["met"], "another daemon met", "other daemons met"], [["gift"], "a gift", "gifts"],
];
export function dayOf(store: Store, from: string): string {
  const end = new Date(from).getTime(), seen = store.interactionsSince(new Date(end - 18 * 3600000)).filter((e) => Date.parse(e.at) <= end);
  const said = DAY_WORDS.map(([kinds, one, many]) => { const k = seen.filter((e) => kinds.includes(e.kind)).length;
    return k === 0 ? "" : k === 1 ? one : `${k} ${many}`; }).filter(Boolean);
  return said.length ? said.join(", ") : "a quiet day, little done together";
}
// C-293 (the user, 2026-11-04: "the dream should be more metaphorical and incorporate all it's context (and it's
// identity from the index -- along with mood/care/companionship)... it should be as if it is telling about the dream it
// had: 'I dreamt....'"): who is dreaming -- its INDEX self, how it feels, how it has been cared for, the bond -- told to
// every talker, not only the Tiiny. The numbers become words by bands, as self.ts's do. Never shown: DRAFT.
export type Dreamer = {
  nickname: string; name?: string; types?: string; category?: string; entry?: string; trainer?: string;
  said?: string;                                               // C-303: what it says of itself (species.json `said`)
  feelings?: string | null;                                 // self.ts feelingsSaid: "very GLAD, a little SAD, ..."
  care?: { rest: number; hunger: number; thirst: number; companionship: number; weight: number } | null;   // care.ts
  bond?: number | null; bondTrend?: string | null;             // the friendship, 0..100, and its week
  goal?: string | null; yesterday?: string | null; season?: string | null;
  state?: State | null;                                       // T-831 (the dreams plan, Task 2): ONE MIND's State
};
// T-831 (the dreams plan, Task 2; the design approved by the user 2026-12-13): what stands out is named, and nothing else.
// A trait 4 or more from 0 says how it dreams; a mood 4 or more from its base says the night's weather. DRAFT, every word.
export const STANDS_OUT = 4;
const TRAIT_DREAM: Record<Trait, [string, string]> = {   // [low, high]
  O: ["yesterday comes back almost as it was, told in order", "things become other things, all at once"],
  C: ["scenes drift and break off, with no ending", "a path through it, a task done, an ending reached"],
  E: ["empty places, you alone or watching", "crowds, voices, others with you"],
  A: ["strangers, contests, a door held shut", "helpers, a shared meal, someone waiting for you"],
  N: ["safe ground; even a fall is a float", "things that chase, slip, get lost or arrive late"],
};
const WEATHER: Partial<Record<Axis, string>> = {   // companionship is already the care line's "how near"
  glad: "warm light, open doors, things found", sad: "rain, something lost and looked for, a place emptier than it was",
  mad: "heat, a way blocked, something that will not work", afraid: "the dark, falling, being followed",
  belonging: "a group you are part of, a home that knows you", engagement: "a puzzle, a craft, a thing being made",
  excitement: "speed, flying, something about to begin",
};
export const RESTLESS_DREAM = 6;
// the lines a dreamer is handed from its State: how it dreams, its weather, and what comes back disguised
export function standsOut(s: State | null | undefined): string[] {
  if (!s) return [];
  const lines: string[] = [];
  const how = (["O", "C", "E", "A", "N"] as Trait[]).filter((t) => Math.abs(s.nature[t]) >= STANDS_OUT)
    .map((t) => TRAIT_DREAM[t][s.nature[t] > 0 ? 1 : 0]);
  if (how.length) lines.push(`How you dream: ${how.join("; ")}.`);
  const weather = (Object.keys(WEATHER) as Axis[]).filter((a) => s.mood[a] - s.base[a] >= STANDS_OUT).map((a) => WEATHER[a]!);
  if (s.restless >= RESTLESS_DREAM) weather.push("scenes that change before they finish");
  if (weather.length) lines.push(`Tonight's weather: ${weather.join("; ")}.`);
  const back = [s.strongest?.why, s.thought?.why].map((w) => (w || "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const uniq = [...new Set(back)];
  if (uniq.length) lines.push(`What comes back, never plainly: ${uniq.join("; ")}.`);
  return lines;
}
// uneasy dreams are allowed, and always end safe (the user, 2026-12-13): afraid 4 or more over base, or N 4 or more
export const uneasy = (s: State | null | undefined): boolean =>
  !!s && (s.mood.afraid - s.base.afraid >= STANDS_OUT || s.nature.N >= STANDS_OUT);
const band = (v: number, words: [string, string, string, string]) => words[v < 30 ? 0 : v < 55 ? 1 : v < 80 ? 2 : 3];
export function dreamerSaid(w: Dreamer, trainer = w.trainer || "your trainer"): string {
  const who = [w.name && w.name !== w.nickname ? `a ${w.name}` : "", w.types ? `a ${w.types} daemon` : ""].filter(Boolean).join(", ");
  const lines = [`You are ${w.nickname || "a daemon"}${who ? `, ${who}` : ""}.`];
  if (w.entry) lines.push(`Your INDEX entry${w.category ? ` (the ${w.category} DAEMON)` : ""}: ${w.entry.replace(/\s+/g, " ").slice(0, 300)}`);
  // C-303: the dream is told in the voice it speaks of itself in
  if (w.said) lines.push(`You say of yourself, in your own words: "${w.said.replace(/\s+/g, " ").slice(0, 200)}" Tell the dream in that voice.`);
  if (w.feelings) lines.push(`You feel ${w.feelings}.`);
  lines.push(...standsOut(w.state));
  if (w.care) {
    const c = w.care;
    lines.push(`You are ${band(c.rest, ["worn out", "tired", "fairly rested", "well rested"])}, ` +
               `${band(100 - c.hunger, ["very hungry", "hungry", "nearly fed", "well fed"])}, ` +
               `${band(100 - c.thirst, ["very thirsty", "thirsty", "nearly watered", "well watered"])}` +
               `${c.weight > 25 ? ", heavier than you should be" : c.weight < -25 ? ", thinner than you should be" : ""}, and you feel ` +
               `${band(c.companionship, ["far from", "a little apart from", "near to", "close to"])} ${trainer}.`);
  }
  if (w.bond != null) lines.push(`Your bond with ${trainer} is ${Math.round(w.bond)}%${w.bondTrend ? `, ${w.bondTrend === "the SAME" ? "unchanged" : `grown ${w.bondTrend}`} this week` : ""}.`);
  if (w.goal) lines.push(`${trainer[0].toUpperCase()}${trainer.slice(1)} is working toward: ${w.goal}.`);
  if (w.yesterday) lines.push(`Yesterday: ${w.yesterday.replace(/\s+/g, " ").slice(0, 400)}`);
  if (w.season) lines.push(`It is ${w.season}.`);
  return lines.join("\n");
}
// what the daemon is asked, as the user would hear it: the night, the day before it (C-283), and how to tell it (C-293).
// `short` for the house's small module, which keeps the words of a "never" (house.ts): its asks are all positive.
export function dreamAsk(n: Night, day: string | null = null, w: Dreamer | null = null, length: "short" | "day" = "day", lens?: Lens): string {
  const how = { vivid: "a long, deep sleep", quiet: "a quiet night", broken: "a short, restless night" }[quality(n)];
  const trainer = w?.trainer || "your trainer";
  const night = `You have just woken after ${n.hours} hours of sleep${n.tucked ? `, tucked in by ${trainer}` : ""}: ${how}.`;
  if (length === "short")
    return `${night} ${day ? `Yesterday: ${day}. ` : ""}Tell ${trainer} your dream, starting with "I dreamt". ` +
           (uneasy(w?.state) ? "Two or three sentences, in the past tense, in strange images, uneasy if they must be, ending somewhere safe."
                             : "Two or three sentences, in the past tense, in strange and gentle images.");
  return `${night}\n` + (day ? `Yesterday, with ${trainer}: ${day}.\n` : "") +
    `Tell ${trainer} the dream you had last night. Begin with the words "I dreamt", in the first person and the past tense, ` +
    (lens ? "four or five sentences, under 420 characters. " : "three or four sentences, under 320 characters. ") + "It is a dream, not a report: everything real comes back changed into " +
    "an image. The dream happens inside what your INDEX entry says you are -- its world is your nature, made a place. " +
    "Your feelings are its light and weather; how fed, watered and rested you are is what you carry; how close you feel " +
    "is how near your trainer is in it. Yesterday, and what your trainer is working toward, come back disguised, as " +
    "images only you would find for them. Say none of them plainly -- no goals, steps, meals, apps or devices by name -- " +
    "and no advice, no lists. " + (uneasy(w?.state) ? "Strange, and uneasy if it must be, but it ends somewhere safe, and your own." : "Strange, gentle, and your own.") + (lens ? `\n${LENS[lens]}` : "");
}

// ---- C-308: a dream told twice and made whole ------------------------------------------------------------------------
// The user, 2026-11-08: the same night, from the same dreamer and the same day, told by two perspectives at once -- "a
// logical time-focused bottom up" one and "a creative free-associative top-down intuitive" one -- and then a third that
// joins them makes the dream kept, and its title. The background thinker writes all three (the Tiiny thinking, then the
// boards: minutes, overnight, nobody waiting). The app shows each telling through its own lens: red the in-order one,
// blue the all-at-once one, purple the two made whole. Every word asked and every word kept is DRAFT; never "left" or
// "right brain" to the daemon -- it is only asked how to tell it.
export type Lens = "left" | "right";
const LENS: Record<Lens, string> = {
  left: "Tell it in order, as it went: from the start of the night to waking, one thing at a time -- first, then, after that, " +
        "until. Build it up from small, exact details, each leading to the next: what caused what, how long it took, what " +
        "you counted on the way.",
  right: "Tell it as it arrived: all at once, the whole of it before any part. No clock and no order -- one image becoming " +
         "another, things that rhyme with each other, the feeling first and then what it was like.",
};
export type Lenses = { title: string; left: string; right: string; text: string; centre?: number; tone?: Tone } & Partial<Clarity>;
// C-486 (the user, 2026-11-23; T-609): a dream is as clear as its daemon's song is known. Its two tellings are always
// whole; the telling made of them is whole only as far as the song is known (half the song: the first half), and past
// that it skews toward the daemon's own side -- its first type's, REASON the in-order telling, INSTINCT the all-at-once.
// The made-whole telling is named by the player's view: HARMONIA in balance, else TECHNE or SOPHROSYNE by the title's
// choice. Never a number to the daemon or on a screen. Every word DRAFT.
export type Clarity = { known: number; side: Side | null; view: View };
const PART = (k: number) => k >= 0.875 ? "nearly all of it" : k >= 0.625 ? "the first three quarters of it" : k >= 0.375 ? "the first half of it"
                          : k >= 0.125 ? "the first quarter of it" : "";
/** C-486: a made-whole telling split where its clear part ends -- at the sentence nearest how much of the song is known
 *  (all of it clear when the song is whole or not known, none when it is barely known). */
export function clearPart(text: string, known: number | undefined): [string, string] {
  if (known === undefined || !(known < 0.875)) return [text, ""];
  if (known < 0.125) return ["", text];
  const ends = [...text.matchAll(/[.!?…]["'”)]*\s+/g)].map((m) => (m.index ?? 0) + m[0].length);
  if (!ends.length) return [text, ""];
  const want = known * text.length, at = ends.reduce((b, e) => (Math.abs(e - want) < Math.abs(b - want) ? e : b), ends[0]);
  return [text.slice(0, at).trimEnd(), text.slice(at).trimStart()];
}
/** C-486 (the user, 2026-11-23: "for the parts it does not know, the signs and symbols that appear are cryptic too"): a
 *  sign read from the unclear part of a dream -- its quoted words found only past where the clear part ends. */
export function signUnclear(text: string, known: number | undefined, seen: string): boolean {
  const [clear, skew] = clearPart(text, known);
  if (!skew) return false;
  const at = seen ? text.toLowerCase().indexOf(seen.toLowerCase()) : -1;
  return at >= clear.length;
}
/** A cryptic sign's name: its letters in a fixed scramble, the same each time it is shown. */
export function crypticName(name: string): string {
  const letters = [...name];
  let h = 2166136261;
  for (const c of name) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  for (let i = letters.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0; const j = h % (i + 1); [letters[i], letters[j]] = [letters[j], letters[i]]; }
  return letters.join("");
}
/** What the merge is told of how far the dream is clear; "" when the song is whole (or not known). */
export function clarityAsk(c: Clarity | null | undefined): string {
  if (!c || !(c.known < 1)) return "";
  const lead = c.side === "REASON" ? "the in-order telling" : c.side === "INSTINCT" ? "the all-at-once telling" : null;
  const rest = lead ? `let ${lead} lead and the other fall away, as a half-remembered dream does`
                    : "let it blur, as a half-remembered dream does";
  const part = PART(c.known);
  return part ? `\nYou remember only part of it clearly: keep ${part} whole, both tellings joined; from there on, ${rest}.`
              : `\nYou remember little of it clearly: from the start, ${rest}.`;
}
export type Write = (system: string, user: string, most: number) => Promise<string | null>;
// T-831 (the dreams plan, Task 6): openness tilts the joined telling toward one of the two in its clear part -- the
// unclear part keeps C-486's rule (its type's side). DRAFT.
export function tiltAsk(s: State | null | undefined): string {
  const o = s?.nature.O ?? 0;
  if (o >= STANDS_OUT) return " Keep more of the all-at-once telling than the other: let one thing become another.";
  if (o <= -STANDS_OUT) return " Keep more of the in-order telling than the other: let it go as it went.";
  return "";
}
export function mergeAsk(left: string, right: string, w: Dreamer | null = null, clarity?: Clarity | null): string {
  const trainer = w?.trainer || "your trainer";
  return `You told last night's dream two ways.\nIN ORDER: ${left}\nALL AT ONCE: ${right}\n` +
    "Now tell it once, whole: keep what the in-order telling knows of what came after what, and what the all-at-once " +
    "telling knows of images and feeling, and let each correct the other." + tiltAsk(w?.state) + clarityAsk(clarity) + " Begin with the words \"I dreamt\", first person, " +
    `past tense, four or five sentences, under 420 characters, told to ${trainer} in your own voice. Then give it a title: ` +
    "two to five words that are the dream itself -- an image from it, not a summary and not a moral. " +
    "And name the one body centre the dream lived in, the one it was most about: ROOT (safety, ground, home), SACRAL " +
    "(feeling, pleasure, making), SOLAR PLEXUS (will, nerve, doing), HEART (love, grief, the people), THROAT (saying, " +
    "being heard), THIRD EYE (seeing, knowing, the strange) or CROWN (the whole, the vast, what is beyond). " +
    "And name how it left you: BRIGHT, STILL or UNEASY. " +   // T-831: the dreams plan, Task 3 (DRAFT)
    'Answer with JSON only: {"title": "...", "centre": "...", "tone": "...", "dream": "I dreamt ..."}';
}
// the joined telling and its title, from JSON or, failing that, a "TITLE:" line; null with no dream in it
export function readMerged(raw: string | null | undefined): { title: string; dream: string; centre?: number; tone?: Tone } | null {
  const t = String(raw ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!t) return null;
  let title = "", dream = "", centre: number | undefined, tone: Tone | undefined;
  for (const m of t.match(/\{[\s\S]*?\}/g) ?? []) {
    try { const j = JSON.parse(m); if (typeof j?.dream === "string") { dream = j.dream; title = String(j.title ?? ""); centre = centreNamed(j.centre); tone = toneNamed(j.tone); break; } } catch { /* the next */ }
  }
  if (!dream) {
    const tl = t.match(/^\s*\**TITLE\**\s*:\s*(.+)$/im), cl = t.match(/^\s*\**CENTRE\**\s*:\s*(.+)$/im);
    title = tl ? tl[1] : ""; centre = centreNamed(cl?.[1]);
    dream = t.replace(/^\s*\**TITLE\**\s*:.*$/im, "").replace(/^\s*\**CENTRE\**\s*:.*$/im, "").replace(/^\s*\**DREAM\**\s*:\s*/im, "").trim();
    if (/^\s*[{\[]/.test(dream)) return null;
  }
  dream = asDreamt(dream, 480);
  title = title.replace(/["'“”*.]+/g, " ").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 40).trim();
  return dream ? { title, dream, ...(centre !== undefined ? { centre } : {}), ...(tone ? { tone } : {}) } : null;
}
// The two tellings at once, then the one made of them -- null when any of the three does not come (the written dream
// stays, and the night may be told the old way). Never throws.
export async function dreamTwice(n: Night, day: string | null, w: Dreamer, write: Write, clarity?: Clarity | null): Promise<Lenses | null> {
  const self = dreamerSaid(w);
  const tell = (lens: Lens) => write(self, dreamAsk(n, day, w, "day", lens), 400).then((x) => (x ? asDreamt(x, 480) : "")).catch(() => "");
  // one after the other: the Tiiny answers one at a time, and two at once, thinking on, put one past its five minutes
  // (2026-11-12: the left telling aborted at 300 s while the right took six and a half minutes)
  const left = await tell("left"), right = left ? await tell("right") : "";
  if (!left || !right) return null;
  const made = readMerged(await write(self, mergeAsk(left, right, w, clarity), 500).catch(() => null));
  if (!made) return null;
  return { left, right, text: made.dream, title: made.title, ...(made.centre !== undefined ? { centre: made.centre } : {}), ...(made.tone ? { tone: made.tone } : {}),
           ...(clarity ? { known: Math.max(0, Math.min(1, clarity.known)), side: clarity.side ?? undefined, view: clarity.view } : {}) };   // C-486   // no title: titleOf gives the game's for its image
}
// C-293: a telling kept as the daemon telling it -- "I dreamt ..." -- whatever the talker began with, cut at a sentence
export function asDreamt(text: string, most = 360): string {
  let t = text.replace(/\s+/g, " ").replace(/^["'“”\s]+|["'“”\s]+$/g, "").trim();
  if (!t) return "";
  if (!/^I (dreamt|dreamed|had a dream|was dreaming)\b/i.test(t)) t = `I dreamt this: ${t}`;
  if (t.length > most) { const cut = t.slice(0, most), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    t = end > most / 2 ? cut.slice(0, end + 1) : cut.trimEnd() + "…"; }
  return t;
}

// ---- the journal -----------------------------------------------------------------------------------------------------
const KEEP = 90;
export function dreamsOf(store: Store): Dream[] {
  try { const l = JSON.parse(store.getSetting("dreams") ?? "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}
// C-456 (the user, 2026-11-21, by multiple choice: "keep every dream for good"): a dream past the journal's ninety is
// not dropped but bound -- kept in `dreams.bound`, the oldest first, without its two tellings -- so its DREAM-BOOK keeps it
const BOUND = "dreams.bound";
export function boundOf(store: Store): Dream[] {
  try { const l = JSON.parse(store.getSetting(BOUND) ?? "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}
function keep(store: Store, list: Dream[]) {
  const over = list.slice(KEEP);
  if (over.length) {
    const bound = boundOf(store), have = new Set(bound.map((d) => d.id));
    const add = over.filter((d) => !have.has(d.id)).map(({ left: _l, right: _r, ...d }) => d).reverse();
    store.setSetting(BOUND, JSON.stringify([...bound, ...add]));
  }
  store.setSetting("dreams", JSON.stringify(list.slice(0, KEEP)));
}

// C-484: a dream's signs kept on it, in the journal or bound; false if no such dream
export function keepDreamSigns(store: Store, id: number, signs: DreamSigns): boolean {
  const list = dreamsOf(store), d = list.find((x) => x.id === id);
  if (d) { d.signs = signs; store.setSetting("dreams", JSON.stringify(list)); return true; }
  const bound = boundOf(store), b = bound.find((x) => x.id === id);
  if (b) { b.signs = signs; store.setSetting(BOUND, JSON.stringify(bound)); return true; }
  return false;
}
export const dreamById = (store: Store, id: number): Dream | undefined =>
  dreamsOf(store).find((x) => x.id === id) ?? boundOf(store).find((x) => x.id === id);

// ---- C-456: DREAM-BOOKS -- every dream a daemon dreamt, a volume a month (the user's pick), the daemon its author ----
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
export type DreamVolume = { id: string; who: string; nickname: string; species: number; personality: number | null;
                            month: string; title: string; dreams: Dream[] };    // its dreams in the order they were dreamt
/** Every dream kept, journal and bound, as volumes: one a month for each daemon, the newest volume first. */
export function dreamBooks(store: Store): DreamVolume[] {
  const seen = new Set<number>(), all: Dream[] = [];
  for (const d of [...boundOf(store), ...dreamsOf(store)]) if (!seen.has(d.id)) { seen.add(d.id); all.push(d); }
  all.sort((a, b) => Date.parse(a.from || a.at) - Date.parse(b.from || b.at));
  const vols = new Map<string, DreamVolume>();
  for (const d of all) {
    const when = new Date(d.from || d.at), ym = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, "0")}`;
    const who = d.personality !== null && d.personality !== undefined ? String(d.personality >>> 0) : `n-${d.nickname}`;
    const id = `dreams-${who}-${ym}`;
    let v = vols.get(id);
    if (!v) vols.set(id, (v = { id, who, nickname: d.nickname, species: d.species, personality: d.personality ?? null,
                                month: `${MONTHS[when.getMonth()]} ${when.getFullYear()}`, title: "", dreams: [] }));
    v.dreams.push(d);
    v.nickname = d.nickname; v.species = d.species;            // the author as it last dreamt this month
  }
  return [...vols.values()].map((v) => ({ ...v, title: `${v.nickname}'S DREAMS` }))     // DRAFT
    .sort((a, b) => Date.parse(b.dreams[0].from || b.dreams[0].at) - Date.parse(a.dreams[0].from || a.dreams[0].at));
}
// C-483 (the user, 2026-11-23: "why not a book for Daemon Dreams, with its own book cover, and when u click it u see ...
// all the daemons with dreams, with the specific daemon book cover ... beside each ... how many dreams are recorded"):
// one book a daemon, every dream it dreamt in it, in the order dreamt. The shelf inside DAEMON DREAMS sorts and groups them.
export type DreamAuthor = { id: string; who: string; nickname: string; species: number; personality: number | null;
                            title: string; count: number; last: string; dreams: Dream[] };
export function dreamAuthors(store: Store): DreamAuthor[] {
  const by = new Map<string, DreamAuthor>();
  for (const v of [...dreamBooks(store)].reverse()) {            // the oldest volume first, so its dreams stay in order
    let a = by.get(v.who);
    if (!a) by.set(v.who, (a = { id: `dreams-${v.who}`, who: v.who, nickname: v.nickname, species: v.species, personality: v.personality,
                                 title: "", count: 0, last: "", dreams: [] }));
    a.dreams.push(...v.dreams);
    a.nickname = v.nickname; a.species = v.species;               // the author as it last dreamt
  }
  return [...by.values()].map((a) => {
    const end = a.dreams[a.dreams.length - 1];
    return { ...a, title: `${a.nickname}'S DREAMS`, count: a.dreams.length, last: end ? end.from || end.at : "" };   // DRAFT
  }).sort((x, y) => y.count - x.count || Date.parse(y.last) - Date.parse(x.last));
}
// a night kept with its written dream (the module's, if it comes, replaces it: rewriteDream). The same night told twice
// (the watch told it again, its answer lost) is the dream already kept.
export function keepNight(store: Store, n: Night, who: { nickname: string; species: number; personality: number | null; device: string }, st: State | null = null): Dream {
  const list = dreamsOf(store);
  const same = list.find((d) => d.to === n.to && d.device === who.device);
  if (same) return same;
  // C-293: the night taken at its waking (routes.ts appNight, from the SLEEP) and a watch's telling of it after -- one night, the watch's
  // count of it kept (its stirs, its end), its telling kept if one has come
  const twin = list.find((d) => d.tucked && n.tucked && Math.abs(Date.parse(d.from) - Date.parse(n.from)) < 15 * 60000);
  if (twin) {
    Object.assign(twin, { ...n, quality: quality(n), device: who.device }, twin.by === "words" ? { text: dreamWords(n, who.nickname, who.personality, st), image: dreamImage({ ...n, personality: who.personality, quality: quality(n) }, st) } : {});
    keep(store, list);
    return twin;
  }
  const d: Dream = { ...n, ...who, id: (list[0]?.id ?? 0) + 1, at: new Date().toISOString(), quality: quality(n),
                     text: dreamWords(n, who.nickname, who.personality, st), by: "words",
                     image: dreamImage({ ...n, personality: who.personality, quality: quality(n) }, st) };   // T-831: by fit
  keep(store, [d, ...list]);
  return d;
}
// C-308: a night made whole -- its two tellings, the one kept, and its title
export function keepLenses(store: Store, id: number, l: Lenses): Dream | null {
  const list = dreamsOf(store), d = list.find((x) => x.id === id);
  if (!d || !l.text) return null;
  Object.assign(d, { text: l.text, left: l.left, right: l.right, by: "module" }, l.title ? { title: l.title } : {},
                l.centre !== undefined ? { centre: l.centre } : {},   // C-412
                l.tone ? { tone: l.tone } : {},   // T-831: the dreams plan, Task 3
                l.known !== undefined ? { known: l.known } : {}, l.side ? { side: l.side } : {}, l.view ? { view: l.view } : {});   // C-486
  keep(store, list);
  return d;
}
export function rewriteDream(store: Store, id: number, text: string): Dream | null {
  const t = asDreamt(text);
  if (!t) return null;
  const list = dreamsOf(store), d = list.find((x) => x.id === id);
  if (!d) return null;
  d.text = t; d.by = "module";
  keep(store, list);
  return d;
}
// the newest dream, for a device's state while it is fresh (eighteen hours): the watch shows the module's telling once
// -- or, given a daemon's personality, that daemon's own newest (C-795)
export function freshDream(store: Store, now = new Date(), of: number | null = null) {
  const list = dreamsOf(store), d = of === null ? list[0] : list.find((x) => x.personality != null && x.personality >>> 0 === of >>> 0);
  return d && now.getTime() - new Date(d.at).getTime() < 18 * 3600000 ? { id: d.id, text: d.text, by: d.by, quality: d.quality } : null;
}

// ---- T-831: the dreams plan, Task 3 -- what a daemon wakes from moves it a little -----------------------------------
// The design's table (approved by the user, 2026-12-13: up to 2 points, gone along ONE MIND's 4-hour line). DRAFT.
export function toneNamed(said: unknown): Tone | undefined {
  const t = String(said ?? "").trim().toLowerCase();
  return (TONES as readonly string[]).includes(t) ? (t as Tone) : undefined;
}
const WAKE: Record<Tone, Record<Quality, Partial<Record<Axis, number>>>> = {
  bright: { vivid: { glad: 2 }, quiet: { glad: 1 }, broken: { glad: 1 } },
  still: { vivid: {}, quiet: {}, broken: {} },
  uneasy: { vivid: { afraid: 1 }, quiet: { afraid: 1 }, broken: { afraid: 2 } },
};
export function dreamtShifts(q: Quality, tone: Tone, near: boolean): Partial<Record<Axis, number>> {
  return { ...WAKE[tone][q], ...(near ? { companionship: 1 } : {}) };
}
// a written dream's tone: from its night and the weather it was dreamt in
export function writtenTone(q: Quality, s: State | null | undefined): Tone {
  const over = (a: Axis) => (s ? s.mood[a] - s.base[a] : 0);
  if (q === "broken" && (over("afraid") >= STANDS_OUT || over("sad") >= STANDS_OUT)) return "uneasy";
  if (q === "vivid" && over("glad") >= STANDS_OUT) return "bright";
  return "still";
}
// the row the log keeps when a daemon wakes from a dream: its kind is `dreamt`, its detail the night's quality and tone,
// whether its trainer was near (companionship 4 or more over base), and the dream's id -- a dream told after it was
// written is logged again, and the mind reads the last row for each id (mindfeed.ts)
export type Dreamt = { id: number; quality: Quality; tone: Tone; near: boolean };
export function dreamtRow(d: Dream, s: State | null | undefined): Dreamt {
  const near = !!s && s.mood.companionship - s.base.companionship >= STANDS_OUT;
  return { id: d.id, quality: d.quality, tone: d.tone ?? writtenTone(d.quality, s), near };
}
export function readDreamt(detail: string | null | undefined): Dreamt | null {
  try {
    const j = JSON.parse(detail ?? "");
    const q = j?.quality, tone = toneNamed(j?.tone);
    if (!Number.isInteger(j?.id) || !["vivid", "quiet", "broken"].includes(q) || !tone) return null;
    return { id: j.id, quality: q, tone, near: j.near === true };
  } catch { return null; }
}
export function logDreamt(store: Store, d: Dream, s: State | null | undefined): Dreamt {
  const row = dreamtRow(d, s);
  store.logInteraction("dreamt", JSON.stringify(row), new Date(d.to), d.personality);
  return row;
}
