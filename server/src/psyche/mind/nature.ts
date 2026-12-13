// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: a daemon's nature (its species' OCEAN plus what life has drifted it), the mood it rests at, and how its nature
// bends a push. Every factor DRAFT (the spec's [guess]es). MIND.
import { UNPLEASANT, clamp } from "./curve.js";
import { AXES, TRAITS, type Axis, type Mind, type Mood, type Nature } from "./types.js";

/** Rounded half away from zero, as tools/copy_daemons.py's round_half_away. */
export const roundAway = (x: number): number => Math.sign(x) * Math.round(Math.abs(x));

export function natureOf(mind: Pick<Mind, "species" | "drift">): Nature {
  return Object.fromEntries(TRAITS.map((t) => [t, clamp(mind.species[t] + mind.drift[t])])) as Nature;
}

/**
 * Where every mood returns to: a third of the trait each leans on (the Tiiny's rule); belonging rests at half the larger
 * of its friendship and family bonds; companionship rises by half its partner bond (the families design, 2026-12-13).
 */
export function baseMood(n: Nature, bond = 0, partner = 0, family = 0): Mood {
  const r = (x: number) => roundAway(x) || 0;
  const b = (x: number) => clamp(x, 0, 0, 10);
  return {
    glad: r(-n.N / 3), mad: 0, sad: 0, afraid: r(n.N / 3), companionship: clamp(r(n.A / 3) + r(b(partner) / 2)),
    belonging: r(Math.max(b(bond), b(family)) / 2), engagement: r(n.O / 3), excitement: r(n.E / 3),
  };
}

/** The base of a mind as it is now. A record from before the families design has no partner or family: none. */
export const baseOf = (mind: Pick<Mind, "species" | "drift" | "bond"> & Partial<Pick<Mind, "partner" | "family">>): Mood =>
  baseMood(natureOf(mind), mind.bond, mind.partner ?? 0, mind.family ?? 0);

/** How far a child's own seed may move each trait from its parents' midpoint. */
export const SEED_MOST = 2;

/**
 * A child's born nature (the families design, 2026-12-13): each trait the midpoint of its parents' SPECIES natures
 * (never their drift: nature from the DNA, nurture from life), rounded half away from zero, plus its own seed of
 * -2..2, clamped to -10..10. The seed is the caller's, so a fork is the same every run it is given the same seed.
 */
export function forkNature(a: Nature, b: Nature, seed: Partial<Nature> = {}): Nature {
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  return Object.fromEntries(TRAITS.map((t) => {
    const s = Math.round(clamp(n(seed[t]), 0, -SEED_MOST, SEED_MOST));
    return [t, clamp(roundAway((clamp(n(a?.[t])) + clamp(n(b?.[t]))) / 2) + s)];
  })) as Nature;
}

/** A seed drawn from `rand` (0..1, Math.random's shape): each trait a whole number from -2 to 2, evenly. */
export function forkSeed(rand: () => number): Nature {
  return Object.fromEntries(TRAITS.map((t) => [t, Math.min(SEED_MOST, Math.floor(rand() * (2 * SEED_MOST + 1)) - SEED_MOST)])) as Nature;
}

/** Each shift clamped to +-eventMost, then bent by the nature (the factors multiply). Junk and zeros are dropped. */
export function bend(shifts: Partial<Mood>, n: Nature, novel: boolean, eventMost: number): Partial<Mood> {
  const out: Partial<Mood> = {};
  const given = shifts !== null && typeof shifts === "object" ? (shifts as Record<string, unknown>) : {};
  for (const axis of AXES) {
    const raw = given[axis];
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw === 0) continue;
    let d = clamp(raw, 0, -eventMost, eventMost);
    const up = d > 0;
    if (UNPLEASANT.has(axis) ? up : !up) d *= 1 + n.N / 20;
    if (axis === "companionship") d *= 1 + n.E / 40;
    if (axis === "mad" && up) d *= 1 - n.A / 40;
    if (axis === "engagement" && up && novel) d *= 1 + n.O / 40;
    if (d !== 0) out[axis as Axis] = d;
  }
  return out;
}
