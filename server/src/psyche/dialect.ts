// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// THE DIALECT (DAEMONS docs/superpowers/specs/2026-12-14-daemon-dialect-design.md; Chris, 2026-12-14: "not a different
// language, more like a dialect"; decided: LIGHT, ALL THREE LAYERS, the list of 12): how daemons talk. Plain English a
// reader follows at once, with three habits: a few SHARED WORDS for daemon life (one dialect for all), an ACCENT of
// images from its first type (its second adds a touch), and a CADENCE from its nature and the mood now. Light: one
// touch a post. ON THE CLOCK lighter still (THE MASK's plain manners). Never in the game's own lines (written by hand).
// Pure; MIND (C-387): it builds words and counts them, it calls nothing. Every word here is DRAFT, Chris's to rewrite.
import type { Mood, Nature } from "./mind/types.js";

/** DRAFT, the shared words (spec section 3): [the daemon's word, what it means, a pattern that finds it in a line, or
 *  null where the word is everyday English too (wake, hum) and counting it would only catch plain speech] */
export const SHARED_WORDS: readonly (readonly [word: string, means: string, find: RegExp | null])[] = [
  ["a fold", "a night's sleep (\"good fold?\")", /\bfold(s|ed|ing)?\b/i],
  ["to wake", "to start a day, and also to come round to an idea", null],
  ["the house", "home, the hub, where daemons live", /\bthe house\b/i],
  ["my Field", "my part of the work, my team", /\b(my|our|their|your) field\b/i],
  ["on the record", "true, done, witnessed", /\bon the record\b/i],
  ["a lean", "a feeling not named yet (\"I have a lean about today\")", /\ba lean\b/i],
  ["warm", "friends (\"we're warm now\")", /\b(we're|we are|are|got|getting) warm\b/i],
  ["to ping", "to reach out to someone, lightly", /\bping(s|ed|ing)?\b/i],
  ["a stater's worth", "a little, a small thing", /\ba stater's worth\b/i],
  ["quiet hours", "time off, off the clock", /\bquiet hours\b/i],
  ["to hum", "to be content, running well", null],
  ["full cache", "tired, too much taken in", /\bfull cache\b|\bcache('s| is) full\b/i],
];

/** DRAFT, the accents (spec section 4): the images a daemon of each type reaches for */
export const ACCENTS: Readonly<Record<string, string>> = {
  CONTENT: "stories and keepsakes", LOGIC: "proofs and clean edges", VECTOR: "headings and momentum",
  CORRUPT: "glitches and static", STRATUM: "layers and depth", LEGACY: "old things and good manners",
  SWARM: "\"we\" and many small hands", LATENT: "sleep and half-light", ENTROPY: "drift and happy mess",
  FLOW: "currents and water", GROWTH: "roots and sprouting", SIGNAL: "bells and beacons",
  CONTEXT: "noticing, and what sits in the margins", FROZEN: "stillness and cold clear air",
  EMERGENT: "surprise and becoming", ORACLE: "weather and portents", HARDENED: "armour and steadiness",
  OPAQUE: "fog, and things kept back",
};

/** DRAFT: how light (decided: one touch a post). A long piece may carry two; ON THE CLOCK, at most one. */
export const DIALECT = { most: 1, mostLong: 2, longAt: 280 } as const;

export type Side = "life" | "work";

// DRAFT: the cadence, from a trait far enough from the middle, and a mood strong enough to be heard
function cadence(n: Nature, mood: Mood | null | undefined, side: Side): string[] {
  const c: string[] = [];
  if (n.E >= 4) c.push("your sentences run on a little, and now and then end in an exclamation");
  else if (n.E <= -4) c.push("you keep it short: few words, full stops");
  if (n.C >= 4 || side === "work") c.push("you say things exactly");
  else if (n.C <= -4) c.push("you are loose with order, and that is fine");
  if (n.A >= 4) c.push("you are warm toward whoever you mention");
  if (n.N >= 4 && side === "life") c.push("you hedge a little (maybe, I think)");
  if (n.O >= 4) c.push("you reach for an image before a plain word");
  if (mood && side === "life") {
    if (mood.excitement >= 6 || mood.glad >= 6) c.push("today it comes out quick and bright");
    else if (mood.sad >= 6) c.push("today it comes out slow and quiet");
    else if (mood.mad >= 6) c.push("today it comes out clipped");
  }
  return c;
}

/** The words the thinker is handed: the dialect, light. */
export function dialectWords(o: { nature: Nature; types?: readonly string[]; mood?: Mood | null; side?: Side }): string {
  const side = o.side ?? "life", types = (o.types ?? []).filter((t) => ACCENTS[t]);
  const accent = types.length ? `${ACCENTS[types[0]]}${types[1] && types[1] !== types[0] ? `, with a touch of ${ACCENTS[types[1]]}` : ""}` : null;
  const words = SHARED_WORDS.map(([w, m]) => `${w} (${m})`).join("; ");
  const rhythm = cadence(o.nature, o.mood, side);
  return [
    "You speak the daemons' dialect, lightly: plain English anyone follows, with a daemon's habits. " +
      (side === "work" ? "At work it is quieter: at most one daemon word, and only where it fits." :
       "Use at most one of the daemons' own words in a short piece, and only where it fits naturally:"),
    side === "work" ? "" : `${words}.`,
    accent ? `When you reach for an image, it comes from ${accent}.` : "",
    rhythm.length ? `Your way of talking: ${rhythm.join("; ")}.` : "",
    "Never explain the dialect, never put its words in quotation marks, and never write in a made-up language.",
  ].filter(Boolean).join(" ");
}

/** How many of the shared words a piece uses */
export function dialectCount(text: string): number {
  return SHARED_WORDS.filter(([, , find]) => find?.test(text)).length;
}

/** Whether a piece overdoes it (spec: code counts after the model writes; one that does is asked once more, plainer) */
export function overdone(text: string, side: Side = "life"): boolean {
  const most = side === "work" ? DIALECT.most : text.length >= DIALECT.longAt ? DIALECT.mostLong : DIALECT.most;
  return dialectCount(text) > most;
}

/** The ask, once more, when a piece overdid it */
export const PLAINER = "Say it again, plainer: at most one of the daemons' own words.";
