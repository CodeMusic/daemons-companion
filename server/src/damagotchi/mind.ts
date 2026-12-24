// C-254 (the user, 2026-10-30: "a separate mind portal that lets you look around your daemon's mind ... this would allow
// us to load dreams from the game too"; decided 2026-10-31: "feelings shown (face, colour, the room's weather) with the
// words behind a tap; the portal opens on NOW"): what the portal shows, worked out from what the companion already
// knows -- the feelings and the event behind the strongest (feelings.ts), the dream the save carries (VAR_0x40D4, T-462),
// and the words a model is given (self.ts). This file runs on the phone too (C-111): no node:*.
// C-387: the daemon's own mind (MIND) -- not THE MIND (C-307), which is the machines it thinks on (app/platform/mesh.ts).
// Every word DRAFT.
import eventsJson from "../../data/events.json" with { type: "json" };
import { DREAM_TITLES, DREAM_VARS, toneOfBits, type Quality, type Tone } from "./dreams.js";
import { AT_EASE, AXES, degreeOf, MOOD_WORDS, moodsApart, moodSeen, RESTLESS_WORDS, type Axis as MoodAxis, type State } from "../psyche/mind/index.js";
import { blocks, LAYOUT, type Layout } from "../game/save/reader.js";
import { inCapitals, onHundred } from "./self.js";

// each feeling as the room shows it: its colour, and the weather it makes in the den when it is the strongest
// (CALM's far side is AFRAID, as self.ts says it)
export const FELT = {
  GLAD:     { colour: "#e8b84a", weather: "sun through the window" },
  MAD:      { colour: "#d0564b", weather: "thunder, far off" },
  SAD:      { colour: "#5d7fb8", weather: "rain on the glass" },
  CALM:     { colour: "#6fae9a", weather: "still air" },
  AFRAID:   { colour: "#8b70b3", weather: "fog at the door" },
  RESTLESS: { colour: "#e08a3c", weather: "wind in the eaves" },
  // T-831: ONE MIND's four new moods, DRAFT
  COMPANIONSHIP: { colour: "#d98bb0", weather: "a lamp left on" },
  BELONGING:     { colour: "#c49a6c", weather: "smoke from the chimney" },
  ENGAGEMENT:    { colour: "#4fa3c7", weather: "clear light at the desk" },
  EXCITEMENT:    { colour: "#f0d04a", weather: "bright gusts" },
} as const;
export type FeltName = keyof typeof FELT;
// T-831 (review): a mood at its low end makes its own weather, and the room goes muted -- never its high end's sun. DRAFT.
export const LOW_WEATHER: Partial<Record<MoodAxis, string>> = {
  glad: "a grey morning", companionship: "an empty chair", belonging: "a cold hearth",
  engagement: "dust in the light", excitement: "a windless afternoon", mad: "the air after thunder", sad: "a dry, pale sky",
};
export const LOW_COLOUR = "#8f8a86";
export const ORDINARY = "an ordinary sky";              // nothing felt strongly enough to change the weather

// what each kind of time together was, as the tap says it
const CAUSES: Record<string, string> = {
  feed: "it ate", water: "it drank", train: "you taught it", step: "a step of your goal, done together",
  walk: "the day's walk, reached", routine: "a routine on a board", met: "it met another daemon", sleep: "it was put to bed",
  "missed-meal": "a meal time passed with nothing to eat", woken: "it was woken while it slept",
  "alone-at-night": "it stayed up late, alone",
};

export type Felt = { name: FeltName; value: number; said: string; colour: string };
export type MindNow = { felt: Felt[]; weather: string; colour: string | null;
                        cause: { said: string; at: string; name: FeltName } | null };

// NOW (T-831: from ONE MIND's State): every mood, strongest first, each with its colour and the words every platform says
// it in ("very GLAD", "a little LONELY"), on 0..100 as a face reads it; a low end keeps its mood's name, at its low
// value, except afraid's, which is CALM. A mood too slight to be said is "not MAD", or at ease. RESTLESS once it is said.
// The room's weather from the strongest, once that one is said at all.
const nameOf = (a: MoodAxis, x: number): FeltName => (a === "afraid" && x < 0 ? "CALM" : (a.toUpperCase() as FeltName));
export function mindNow(s: State): MindNow {
  const apart = moodsApart(s);
  const slight = (a: MoodAxis) => (a === "mad" || a === "sad" || a === "afraid" ? `not ${MOOD_WORDS[a].high.word.toUpperCase()}` : AT_EASE);
  const felt: Felt[] = AXES.map((a) => {
    const x = moodSeen(s, a), name = nameOf(a, x), found = apart.find((m) => m.name === a);
    return { name, value: onHundred(x), said: found ? inCapitals(found) : slight(a), colour: FELT[name].colour };
  });
  const restless = degreeOf(s.restless);
  if (restless !== null) felt.push({ name: "RESTLESS", value: onHundred(s.restless), said: `${restless} ${RESTLESS_WORDS.word.toUpperCase()}`.trim(), colour: FELT.RESTLESS.colour });
  const low = new Set(AXES.filter((a) => a !== "afraid" && moodSeen(s, a) < 0).map((a) => a.toUpperCase()));
  felt.sort((a, b) => b.value - a.value);
  const top = felt[0], strong = apart.length > 0 || restless !== null, topLow = strong && low.has(top.name);
  const weather = !strong ? ORDINARY : topLow ? LOW_WEATHER[top.name.toLowerCase() as MoodAxis] ?? ORDINARY : FELT[top.name].weather;
  const c = s.strongest;
  return { felt, weather, colour: !strong ? null : topLow ? LOW_COLOUR : top.colour,
           cause: c ? { said: CAUSES[c.kind] ?? (c.why || c.kind), at: new Date(c.at).toISOString(), name: nameOf(c.axis, c.size) } : null };
}

// THE GAME'S DREAM: the dream the save carries (T-462): its picture's title, how it went, the night's hours, and how
// many nights since it was last carried home -- or null when the save holds none
export type GameDream = { title: string; quality: Quality; tucked: boolean; hours: number; nights: number; rested: number; tone: Tone };   // T-831: tone
const EV = eventsJson as unknown as { sb1_vars: number; vars_start: number };
export function gameDream(save: Uint8Array, l: Layout = LAYOUT): GameDream | null {
  const { sb1 } = blocks(save, l);
  const v = new DataView(sb1.buffer, sb1.byteOffset, sb1.byteLength);
  const at = (n: number) => EV.sb1_vars + 2 * (n - EV.vars_start);
  if (at(DREAM_VARS.day) + 2 > sb1.byteLength) return null;
  const read = (n: number) => v.getUint16(at(n), true);
  const dream = read(DREAM_VARS.dream), q = dream & 3;
  if (!q) return null;                                     // 0: no dream carried yet
  const image = dream >> 8, nights = read(DREAM_VARS.nights);
  return { title: DREAM_TITLES[image] ?? "A DREAM", quality: (["broken", "broken", "quiet", "vivid"] as const)[q],
           tucked: !!(dream & 4), tone: toneOfBits(dream), hours: read(DREAM_VARS.hours) / 10, nights: nights & 0xff, rested: nights >> 8 };
}
