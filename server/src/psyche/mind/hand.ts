// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: changes by hand (Settings > Mind), ported from the Tiiny's setValues and rebase (C-794). The base mood is not
// set by hand here: it follows the nature and the bonds. Pure. MIND.
import { AXES, TRAITS, type Mind, type MindConfig, type Mood, type Nature } from "./types.js";
import { HOUR, clamp, isTime, sane, valueAt } from "./curve.js";
import { baseOf } from "./nature.js";
import { mindSettle } from "./settle.js";

export type Change = { p?: Partial<Nature>; m?: Partial<Mood> };
const num = (x: unknown): x is number => typeof x === "number" && !Number.isNaN(x);

/** Each mood (but the one a thought holds) stamped where it stands now, so it fades from here to whatever base comes. */
function holdHere(next: Mind, now: number, T: number): void {
  const base = baseOf(next);
  for (const a of AXES) if (next.thought?.axis !== a) next.m[a] = { v: valueAt(next, a, base, now, T), at: now };
}

/** A thought whose mood now sits within thoughtEndWithin of its base is let go, the mood fading on from here. */
function letGoIfNear(next: Mind, now: number, c: MindConfig): void {
  const th = next.thought, T = c.returnHours * HOUR;
  if (!th) return;
  const base = baseOf(next), v = valueAt(next, th.axis, base, now, T);
  if (Math.abs(v - base[th.axis]) < c.thoughtEndWithin) {
    next.m[th.axis] = { v, at: now };
    next.thought = null;
  }
}

/** What it is or feels now: a trait at once (the hand is above the fence), a mood from now; setting a thought's mood ends it. */
export function mindSetValues(mind: Mind, change: Change, now: number, config: MindConfig): Mind {
  const c = sane(config);
  const next = mindSettle(mind, now, c);
  if (!isTime(now)) return next;
  for (const t of TRAITS) {
    const v = change?.p?.[t];
    if (!num(v)) continue;
    const want = clamp(v);
    next.species[t] = clamp(want - next.drift[t]);
    next.drift[t] = want - next.species[t];
  }
  for (const a of AXES) {
    const v = change?.m?.[a];
    if (!num(v)) continue;
    if (next.thought?.axis === a) next.thought = null;
    next.m[a] = { v: clamp(v), at: now };
  }
  return next;
}

/** Its species' nature, written anew: drift kept within the fence, and each mood fades to the new base from where it stands. */
export function mindSetSpecies(mind: Mind, species: Nature, now: number, config: MindConfig): Mind {
  const c = sane(config);
  const next = mindSettle(mind, now, c);
  if (!isTime(now)) return next;
  holdHere(next, now, c.returnHours * HOUR);
  for (const t of TRAITS) if (num(species?.[t])) next.species[t] = clamp(species[t]);
  letGoIfNear(next, now, c);
  return next;
}

/** One of its bonds (0..10), each only moving a resting value; each mood fades to the new base from where it stands. */
function setBond(mind: Mind, which: "bond" | "partner" | "family", value: number, now: number, config: MindConfig): Mind {
  const c = sane(config);
  const next = mindSettle(mind, now, c);
  if (!isTime(now) || !num(value)) return next;
  holdHere(next, now, c.returnHours * HOUR);
  next[which] = clamp(value, 0, 0, 10);
  letGoIfNear(next, now, c);
  return next;
}

/** Its friendship bond (0..10), which only moves belonging's resting value. */
export const mindSetBond = (mind: Mind, bond: number, now: number, config: MindConfig): Mind => setBond(mind, "bond", bond, now, config);

/** Its partner bond (0..10), which only raises companionship's resting value (the families design, 2026-12-13). */
export const mindSetPartner = (mind: Mind, partner: number, now: number, config: MindConfig): Mind =>
  setBond(mind, "partner", partner, now, config);

/** Its family bond (0..10): belonging rests at the larger of it and friendship (the families design, 2026-12-13). */
export const mindSetFamily = (mind: Mind, family: number, now: number, config: MindConfig): Mind =>
  setBond(mind, "family", family, now, config);
