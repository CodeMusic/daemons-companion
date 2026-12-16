// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: ONE MIND's core, its types (DAEMONS docs/superpowers/specs/2026-12-09-one-mind-design.md). MIND: a daemon's
// nature and mood, the same rules on every platform. Every value is a plain number, so a mind keeps as JSON.

/** The five OCEAN traits, each -10..10. A is agreeableness. */
export type Trait = "O" | "C" | "E" | "A" | "N";
export const TRAITS: readonly Trait[] = ["O", "C", "E", "A", "N"];

/** The eight moods, each -10..10. The order is the one every platform packs them in. */
export type Axis = "glad" | "mad" | "sad" | "afraid" | "companionship" | "belonging" | "engagement" | "excitement";
export const AXES: readonly Axis[] = ["glad", "mad", "sad", "afraid", "companionship", "belonging", "engagement", "excitement"];

export type Nature = Record<Trait, number>;
export type Mood = Record<Axis, number>;

/** What a mood is answering: an event's push, as large as it was. Its strength now is size times what is left of it. */
export type Cause = { kind: string; why: string; at: number; axis: Axis; size: number };

/** The one thing it is stuck on: its axis holds for `rounds` times the return time from `since`. */
export type Thought = { axis: Axis; why: string; rounds: number; since: number };

/**
 * A daemon's mind. Times are milliseconds.
 * - `species` is what it was born with; `drift` what life has added, each within the fence. Its nature is the two summed.
 * - `bond` (0..10) is the platform's friendship: its own bond, which only raises belonging's resting value.
 * - `partner` (0..10) is a romance's bond (DAEMONS families design, 2026-12-13): it raises companionship's resting value.
 * - `family` (0..10) is the bond with its parents or children: belonging rests at the larger of it and `bond`.
 *   A child's `species` is its born nature (forkNature), so its fence of 4 is measured from where it was born.
 * - `m[axis]` is the value at time `at`; it returns in a straight line to the base from there (or holds, in a thought).
 * - `extreme` is time spent at the drift line or beyond, the last few days of it; `drifted[trait]` when that trait last moved.
 * - `together` is when anything was last done together (RESTLESS builds from it).
 * - `causes` are the strongest pushes still felt; `seen` is when it was last settled.
 */
export type Mind = {
  v: 1;
  species: Nature;
  drift: Nature;
  bond: number;
  partner: number;
  family: number;
  m: Record<Axis, { v: number; at: number }>;
  thought: Thought | null;
  extreme: { axis: Axis; sign: 1 | -1; from: number; to: number }[];
  drifted: Partial<Record<Trait, number>>;
  together: number;
  causes: Cause[];
  seen: number;
};

/** What happened, as any platform tells it. `at` is when it happened, not when it arrived. */
export type MindEvent = {
  kind: string;
  at: number;
  shifts?: Partial<Mood>;
  why?: string;
  together?: boolean;
  trauma?: boolean;
  resolved?: boolean;
  novel?: boolean;
  eases?: number;     // the dreams plan (call A, DRAFT): rounds taken off the thought, as a VIVID night's sleep does
};

export type Blend = "homesick" | "in awe" | "hurt";

/** What every platform reads back. */
export type State = {
  nature: Nature;
  species: Nature;
  mood: Mood;
  base: Mood;
  restless: number;
  strongest: Cause | null;
  causes: Cause[];
  thought: { axis: Axis; why: string } | null;
  valence: number;
  arousal: number;
  blend: Blend | null;
};

export type MindConfig = {
  returnHours: number; eventMost: number; ruminate: boolean; maxRounds: number; thoughtAt: number; thoughtEndWithin: number;
  drift: boolean; driftAt: number; driftHours: number; driftDays: number; driftEvery: number; driftMost: number; healDays: number;
  restlessAfterH: number; restlessPerH: number; restlessDragAt: number; restlessDragPerH: number; causesKept: number; blendAt: number;
};

/** DRAFT, T-831: every number is the spec's, and the user's to change. */
export const DEFAULT_CONFIG: MindConfig = {
  returnHours: 4, eventMost: 3, ruminate: true, maxRounds: 3, thoughtAt: 6, thoughtEndWithin: 2, drift: true,
  driftAt: 8, driftHours: 6, driftDays: 3, driftEvery: 1, driftMost: 4, healDays: 14, restlessAfterH: 2,
  restlessPerH: 1.2, restlessDragAt: 6, restlessDragPerH: 1, causesKept: 3, blendAt: 4,
};
