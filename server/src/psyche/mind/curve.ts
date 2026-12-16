// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: ported from the Tiiny (C-794, the-tiiny-daemons app/src/mind/curve.ts). The shared arithmetic of a mind: what a
// damaged one is made into, and the curve a mood follows. Pure; no clock. The base is handed in: it comes from the
// daemon's nature (nature.ts), and is never stored. MIND.
import { AXES, DEFAULT_CONFIG, TRAITS, type Axis, type Cause, type Mind, type MindConfig, type Mood, type Nature } from "./types.js";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
/** A shift up in these is unpleasant; in the other five, a shift down is. */
export const UNPLEASANT: ReadonlySet<Axis> = new Set<Axis>(["mad", "sad", "afraid"]);
/** What the `why` of a thought or a cause may be at its longest. */
export const MAX_WHY = 120;
export const MAX_EXTREMES = 100;
const MAX_CAUSES = 10;
const FENCE = 4; // the most drift a record may carry; the config can only narrow it

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
export const isTime = finite;

/** n kept in -10..10 (or lo..hi); NaN and what is not a number become `fallback`. */
export function clamp(n: unknown, fallback = 0, lo = -10, hi = 10): number {
  if (typeof n !== "number" || Number.isNaN(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

/** One line, quotation marks softened, at most MAX_WHY characters. */
export function oneLine(why: unknown): string {
  const line = (typeof why === "string" ? why : "").replace(/\s+/g, " ").replace(/"/g, "'").trim();
  return line.length > MAX_WHY ? `${line.slice(0, MAX_WHY - 1).trimEnd()}…` : line;
}

type Parts = { species: Nature; drift: Nature; bond: number; partner: number; family: number };
const obj = (x: unknown): Record<string, any> => (x !== null && typeof x === "object" ? (x as Record<string, any>) : {});

/**
 * A mind with everything in range and nothing missing; `now` stands in for any time that is not one. A copy, and never
 * throws. A mood that is missing becomes its base: the one given, or the one worked out from the record's own nature.
 */
export function mindNormalize(mind: unknown, now: number, base: Mood | ((n: Parts) => Mood)): Mind {
  const r = obj(mind);
  const t = finite(now) ? now : 0;
  const species = Object.fromEntries(TRAITS.map((k) => [k, clamp(obj(r.species)[k])])) as Nature;
  const drift = Object.fromEntries(TRAITS.map((k) => [k, Math.round(clamp(obj(r.drift)[k], 0, -FENCE, FENCE))])) as Nature;
  const bond = clamp(r.bond, 0, 0, 10), partner = clamp(r.partner, 0, 0, 10), family = clamp(r.family, 0, 0, 10);
  const b = typeof base === "function" ? base({ species, drift, bond, partner, family }) : base;
  const m = {} as Mind["m"];
  for (const a of AXES) {
    const e = obj(obj(r.m)[a]);
    m[a] = { v: clamp(e.v, clamp(b?.[a])), at: finite(e.at) ? e.at : t };
  }
  const th = obj(r.thought);
  const thought = AXES.includes(th.axis) && finite(th.since) && finite(th.rounds) && th.rounds >= 1
    ? { axis: th.axis as Axis, why: oneLine(th.why), rounds: Math.min(10, Math.round(th.rounds)), since: th.since }
    : null;
  const extreme = (Array.isArray(r.extreme) ? r.extreme : [])
    .map(obj)
    .filter((e) => AXES.includes(e.axis) && (e.sign === 1 || e.sign === -1) && finite(e.from) && finite(e.to) && e.from <= e.to)
    .map((e) => ({ axis: e.axis as Axis, sign: e.sign as 1 | -1, from: e.from as number, to: e.to as number }));
  const drifted: Mind["drifted"] = {};
  for (const k of TRAITS) if (finite(obj(r.drifted)[k])) drifted[k] = obj(r.drifted)[k];
  const causes: Cause[] = (Array.isArray(r.causes) ? r.causes : [])
    .map(obj)
    .filter((c) => typeof c.kind === "string" && AXES.includes(c.axis) && finite(c.at) && finite(c.size))
    .slice(0, MAX_CAUSES)
    .map((c) => ({ kind: c.kind as string, why: oneLine(c.why), at: c.at as number, axis: c.axis as Axis, size: clamp(c.size, 0, -20, 20) }));
  return {
    v: 1, species, drift, bond, partner, family, m, thought, extreme, drifted,
    together: finite(r.together) ? r.together : t,
    causes,
    seen: finite(r.seen) ? r.seen : t,
  };
}

/** When a thought stops holding its axis. */
export const holdEnd = (th: { rounds: number; since: number }, T: number): number => th.since + th.rounds * T;

export type Seg = { t0: number; t1: number; y0: number; y1: number };

/** The curve an axis follows from its `at` on: held through its thought, a straight line to base, then base. */
export function track(mind: Mind, axis: Axis, base: Mood, T: number): Seg[] {
  const { v, at } = mind.m[axis];
  const b = base[axis];
  const th = mind.thought?.axis === axis ? mind.thought : null;
  const segs: Seg[] = [];
  let from = at;
  if (th) {
    const end = holdEnd(th, T);
    if (end > at) segs.push({ t0: at, t1: end, y0: v, y1: v });
    from = Math.max(at, end);
  }
  segs.push({ t0: from, t1: from + T, y0: v, y1: b }, { t0: from + T, t1: Infinity, y0: b, y1: b });
  return segs;
}

export const along = (s: Seg, t: number): number => (s.y0 === s.y1 ? s.y0 : s.y0 + ((s.y1 - s.y0) * (t - s.t0)) / (s.t1 - s.t0));

/** The value of an axis at `now` of a normalised mind. Before its `at`, or with no clock, the value stored. */
export function valueAt(mind: Mind, axis: Axis, base: Mood, now: number, T: number): number {
  const e = mind.m[axis];
  if (!finite(now) || !(now > e.at)) return e.v;
  for (const s of track(mind, axis, base, T)) if (now < s.t1) return clamp(along(s, now), e.v);
  return base[axis];
}

/** The stretches of [lo, hi] in which sign * value is `extreme` or more, as [from, to] in whole milliseconds. */
export function extremeSpans(segs: Seg[], sign: 1 | -1, extreme: number, lo: number, hi: number): [number, number][] {
  const out: [number, number][] = [];
  for (const s of segs) {
    const a = Math.max(s.t0, lo);
    const b = Math.min(s.t1, hi);
    if (!(b > a)) continue;
    const y0 = sign * along(s, a);
    const y1 = sign * along(s, b);
    let span: [number, number] | null = null;
    if (y0 >= extreme && y1 >= extreme) span = [a, b];
    else if (y0 >= extreme || y1 >= extreme) {
      const cross = a + ((extreme - y0) / (y1 - y0)) * (b - a);
      span = y0 >= extreme ? [a, cross] : [cross, b];
    }
    if (!span) continue;
    const last = out[out.length - 1];
    if (last && span[0] <= last[1]) last[1] = span[1];
    else out.push(span);
  }
  return out.map(([x, y]) => [Math.round(x), Math.round(y)] as [number, number]).filter(([x, y]) => y > x);
}

/** The config as numbers that can be used: out of range or missing becomes the default or the nearest limit. */
export function sane(cfg: Partial<MindConfig> | null | undefined): MindConfig {
  const c = obj(cfg), d = DEFAULT_CONFIG;
  const num = (k: keyof MindConfig, lo: number, hi: number) => (finite(c[k]) ? Math.min(hi, Math.max(lo, c[k])) : (d[k] as number));
  return {
    returnHours: num("returnHours", 0.01, 720), eventMost: num("eventMost", 0, 10), ruminate: c.ruminate !== false,
    maxRounds: Math.round(num("maxRounds", 0, 10)), thoughtAt: num("thoughtAt", 1, 20), thoughtEndWithin: num("thoughtEndWithin", 0, 10),
    drift: c.drift !== false, driftAt: num("driftAt", 1, 10), driftHours: num("driftHours", 0.01, 72), driftDays: num("driftDays", 0.1, 14),
    driftEvery: num("driftEvery", 0.1, 14), driftMost: num("driftMost", 0, FENCE), healDays: num("healDays", 0.1, 365),
    restlessAfterH: num("restlessAfterH", 0, 48), restlessPerH: num("restlessPerH", 0, 10), restlessDragAt: num("restlessDragAt", 0, 10),
    restlessDragPerH: num("restlessDragPerH", 0, 10), causesKept: Math.round(num("causesKept", 0, MAX_CAUSES)), blendAt: num("blendAt", 0, 20),
  };
}
