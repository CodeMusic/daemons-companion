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

/** Where every mood returns to: a third of the trait each leans on (the Tiiny's rule); belonging rests at half its bond. */
export function baseMood(n: Nature, bond = 0): Mood {
  const r = (x: number) => roundAway(x) || 0;
  return {
    glad: r(-n.N / 3), mad: 0, sad: 0, afraid: r(n.N / 3), companionship: r(n.A / 3),
    belonging: r(clamp(bond, 0, 0, 10) / 2), engagement: r(n.O / 3), excitement: r(n.E / 3),
  };
}

/** The base of a mind as it is now. */
export const baseOf = (mind: Pick<Mind, "species" | "drift" | "bond">): Mood => baseMood(natureOf(mind), mind.bond);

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
