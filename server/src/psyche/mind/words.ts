// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: a daemon's nature and its moods in words, the same ones on every platform (DAEMONS docs/superpowers/specs/
// 2026-12-22-shared-nature-words-design.md and 2026-12-24-shared-mood-words-design.md). The words are
// data/nature_words.json's and data/mood_words.json's, which the site reads too; no other file keeps a table of its own.
// Pure. MIND.
import moodsJson from "../../../data/mood_words.json" with { type: "json" };
import wordsJson from "../../../data/nature_words.json" with { type: "json" };
import { AXES, TRAITS, type Axis, type Blend, type Nature, type State, type Trait } from "./types.js";

/** One end of a trait: `word` for a person to read, `phrase` for a model to be handed. */
export type NatureEnd = { word: string; phrase: string };
export const NATURE_WORDS: Readonly<Record<Trait, { high: NatureEnd; low: NatureEnd }>> = wordsJson.traits;
/** A trait is said from `from` either way, and is "very" from `very`. */
export const NATURE_SAID = { from: wordsJson.from, very: wordsJson.very } as const;

export type NatureSaid = NatureEnd & { trait: Trait; value: number; very: boolean };

/** The traits that stand out, in the order of TRAITS. A value is compared as it is, never rounded first; junk says nothing. */
export function natureSaid(n: Partial<Nature> | null | undefined): NatureSaid[] {
  return TRAITS.flatMap((trait) => {
    const v = n?.[trait];
    if (typeof v !== "number" || Number.isNaN(v) || Math.abs(v) < NATURE_SAID.from) return [];
    return [{ trait, value: v, very: Math.abs(v) >= NATURE_SAID.very, ...NATURE_WORDS[trait][v > 0 ? "high" : "low"] }];
  });
}

/** One end of a mood: `word` for a person to read, `phrase` for a model, `utmost` for the far end of a slider. */
export type MoodEnd = { word: string; phrase: string; utmost?: string; neverLittle?: boolean };
export const MOOD_WORDS: Readonly<Record<Axis, { high: MoodEnd; low: MoodEnd }>> = moodsJson.moods;
export const RESTLESS_WORDS: Readonly<MoodEnd> = moodsJson.restless;
/** What is said when no mood stands out. */
export const AT_EASE = moodsJson.atEase;
/** A mood is said from `from` either way: "a little" until `plain`, and "very" from `very`. */
export const MOOD_SAID = { from: moodsJson.from, plain: moodsJson.plain, very: moodsJson.very } as const;
const BLENDS = moodsJson.blends as unknown as Record<Blend, [Axis, Axis]>;

export type Degree = "a little" | "" | "very";
/** `value` is the reading it was said from, -10..10; `axes` the moods it speaks for: one, a blend's two, or none for RESTLESS. */
export type MoodSaid = { name: Axis | Blend | "restless"; axes: Axis[]; value: number; degree: Degree; word: string; phrase: string };

/** A mood as a reader sees it (the user, 2026-12-12): half as it is, half its distance from the daemon's rest. */
export const moodSeen = (s: Pick<State, "mood" | "base">, a: Axis): number => s.mood[a] - s.base[a] / 2;

/** How strongly a reading is said, compared as it is; null under `from`, and for junk. */
export function degreeOf(value: number, end?: Pick<MoodEnd, "neverLittle">): Degree | null {
  const v = Math.abs(value);
  if (!(v >= MOOD_SAID.from)) return null;
  return v >= MOOD_SAID.very ? "very" : v >= MOOD_SAID.plain || end?.neverLittle ? "" : "a little";
}
const byStrength = (a: MoodSaid, b: MoodSaid) => Math.abs(b.value) - Math.abs(a.value);

/** Each mood that stands out, on its own, the strongest first. */
export function moodsApart(s: Pick<State, "mood" | "base">): MoodSaid[] {
  return AXES.flatMap((axis): MoodSaid[] => {
    const value = moodSeen(s, axis), end = MOOD_WORDS[axis][value > 0 ? "high" : "low"], degree = degreeOf(value, end);
    return degree === null ? [] : [{ name: axis, axes: [axis], value, degree, word: end.word, phrase: end.phrase }];
  }).sort(byStrength);
}

/**
 * How it feels, the strongest first: each mood that stands out and RESTLESS among them, with a blend in place of the two
 * moods it is made of. A blend is found by distance from rest (read.ts), so it is as strong as the nearer of its two.
 * Empty: AT_EASE.
 */
export function moodSaid(s: Pick<State, "mood" | "base" | "restless" | "blend">): MoodSaid[] {
  const out = moodsApart(s);
  const restless = degreeOf(s.restless);
  if (restless !== null) out.push({ name: "restless", axes: [], value: s.restless, degree: restless, word: RESTLESS_WORDS.word, phrase: RESTLESS_WORDS.phrase });
  out.sort(byStrength);
  if (!s.blend) return out;
  const axes = [...BLENDS[s.blend]];
  const value = Math.min(...axes.map((a) => Math.abs(s.mood[a] - s.base[a])));
  const blend: MoodSaid = { name: s.blend, axes, value, degree: degreeOf(value) ?? "a little", word: s.blend, phrase: s.blend };
  return [...out.filter((x) => !x.axes.some((a) => axes.includes(a))), blend].sort(byStrength);
}

/** One of them as it is said: "a little lonely", "very sad"; `as` "phrase" for a model. */
export const saidAs = (x: Pick<MoodSaid, "degree" | "word" | "phrase">, as: "word" | "phrase" = "word"): string => `${x.degree} ${x[as]}`.trim();
