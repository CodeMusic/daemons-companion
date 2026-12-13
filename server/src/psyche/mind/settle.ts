// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: settle -- what a mind did while nobody was looking. Ported from the Tiiny (C-794, app/src/mind/drift.ts): time at
// an extreme since `seen`, drift from it along the timeline, a thought that ended, stamps a wrong clock left in the future.
// Added by ONE MIND: drift is kept apart from the species (the fence is |drift| <= driftMost), a trauma's point at once,
// and healing, a point back toward the species every healDays with nothing pushing it out. Pure. MIND.
import { AXES, TRAITS, type Axis, type Mind, type MindConfig, type Mood, type Trait } from "./types.js";
import { HOUR, DAY, MAX_EXTREMES, clamp, extremeSpans, holdEnd, isTime, mindNormalize, sane, track, valueAt } from "./curve.js";
import { baseOf, natureOf } from "./nature.js";

/** The spec's drift table: time at an extreme of this axis moves these traits one point each. The far ends do the reverse. */
export const DRIFT: { axis: Axis; sign: 1 | -1; moves: Partial<Record<Trait, 1 | -1>> }[] = [
  { axis: "afraid", sign: 1, moves: { N: 1, E: -1 } },
  { axis: "afraid", sign: -1, moves: { N: -1, E: 1 } },
  { axis: "excitement", sign: 1, moves: { E: 1 } },
  { axis: "excitement", sign: -1, moves: { E: -1 } },
  { axis: "mad", sign: 1, moves: { A: -1 } },
  { axis: "mad", sign: -1, moves: { A: 1 } },
  { axis: "companionship", sign: 1, moves: { A: 1 } },
  { axis: "companionship", sign: -1, moves: { A: -1 } },
  { axis: "belonging", sign: 1, moves: { A: 1 } },
  { axis: "belonging", sign: -1, moves: { A: -1 } },
  { axis: "sad", sign: 1, moves: { N: 1 } },
  { axis: "sad", sign: -1, moves: { N: -1 } },
  { axis: "glad", sign: 1, moves: { N: -1 } },
  { axis: "glad", sign: -1, moves: { N: 1 } },
  { axis: "engagement", sign: 1, moves: { O: 1 } },
  { axis: "engagement", sign: -1, moves: { O: -1 } },
];

type C = MindConfig;
const ms = (c: C) => ({ T: c.returnHours * HOUR, driftMs: c.driftHours * HOUR, window: c.driftDays * DAY, every: c.driftEvery * DAY, heal: c.healDays * DAY });

/**
 * The mind as it is at `now`, made sound. Settling twice at one moment changes nothing the second time. With no clock
 * (`now` not a number) it only makes the mind sound. Extremes are measured against the base the mind had when settle
 * began; the drift it earns moves the base from then on.
 */
export function mindSettle(mind: Mind, now: number, config: MindConfig): Mind {
  const c = sane(config);
  const { T, window } = ms(c);
  const m0 = mindNormalize(mind, isTime(now) ? now : 0, baseOf);
  if (!isTime(now)) return m0;
  const base0 = baseOf(m0);
  const next: Mind = { ...m0, drift: { ...m0.drift }, m: { ...m0.m }, extreme: m0.extreme.map((e) => ({ ...e })), drifted: { ...m0.drifted }, causes: m0.causes.map((x) => ({ ...x })) };
  const back = now < m0.seen; // the clock went back: what was seen is still what happened

  // 1. time at an extreme since it was last looked at, from the real curves
  if (c.drift) {
    for (const axis of AXES) {
      const lo = Math.max(m0.seen, m0.m[axis].at);
      if (!(now > lo)) continue;
      const segs = track(m0, axis, base0, T);
      for (const sign of [1, -1] as const) {
        for (const [from, to] of extremeSpans(segs, sign, c.driftAt, lo, now)) {
          const prev = [...next.extreme].reverse().find((e) => e.axis === axis && e.sign === sign);
          if (prev && prev.to >= from - 1) prev.to = Math.max(prev.to, to);
          else next.extreme.push({ axis, sign, from, to });
        }
      }
    }
  }
  next.extreme = next.extreme.map((e) => ({ ...e, from: Math.min(e.from, now), to: Math.min(e.to, now) })).filter((e) => e.to > e.from);
  for (const t of TRAITS) {
    const d = next.drifted[t];
    if (d !== undefined && d > now) next.drifted[t] = now;
  }

  // 2. drift along the timeline, then healing; then what is older than the window goes and the newest hundred stay
  if (c.drift) driftAlong(next, c, now);
  heal(next, c, now);
  next.extreme = next.extreme.map((e) => ({ ...e, from: Math.max(e.from, now - window) })).filter((e) => e.to > e.from).slice(-MAX_EXTREMES);

  // 3. a thought that has run its course (or that rumination turned off) is let go, the mood fading on from where it stood
  const th = m0.thought;
  if (th) {
    const end = holdEnd(th, T);
    if (back) next.thought = c.ruminate ? { ...th, since: th.since > m0.seen ? now : th.since + (now - m0.seen) } : null;
    else if (th.since > now) next.thought = { ...th, since: now };
    else if (!c.ruminate || now >= end) {
      const e = m0.m[th.axis];
      next.m[th.axis] = { v: e.v, at: Math.max(e.at, Math.min(end, now)) };
      next.thought = null;
    } else next.thought = { ...th };
  }

  // 4. nothing is stamped later than now; after a clock that went back, each mood stands where it had faded to
  for (const axis of AXES) {
    if (back) next.m[axis] = { v: valueAt(m0, axis, base0, m0.seen, T), at: now };
    else if (next.m[axis].at > now) next.m[axis] = { v: valueAt(m0, axis, base0, now, T), at: now };
  }
  next.causes = next.causes.map((x) => ({ ...x, at: Math.min(x.at, now) }));
  if (next.together > now) next.together = now;
  next.seen = now;
  return next;
}

/** A trauma (T-831): the row of the mood it pushed hardest moves at once, within the fence and a point a day. */
export function applyTrauma(mind: Mind, shifts: Partial<Mood>, at: number, config: MindConfig): Mind {
  const c = sane(config);
  let top: { axis: Axis; d: number } | null = null;
  for (const axis of AXES) {
    const d = shifts?.[axis];
    if (typeof d === "number" && Number.isFinite(d) && d !== 0 && (!top || Math.abs(d) > Math.abs(top.d))) top = { axis, d };
  }
  if (!top || !isTime(at)) return mind;
  const row = DRIFT.find((r) => r.axis === top!.axis && r.sign === Math.sign(top!.d));
  if (!row) return mind;
  const next: Mind = { ...mind, drift: { ...mind.drift }, drifted: { ...mind.drifted } };
  step(next, row, at, c);
  return next;
}

type Span = Mind["extreme"][number];
type Row = (typeof DRIFT)[number];

/** Moves every trait of the row it may, at `t`. */
function step(next: Mind, row: Row, t: number, c: C): void {
  const { every } = ms(c);
  for (const trait of TRAITS) {
    const s = row.moves[trait];
    const last = next.drifted[trait];
    if (!s || (last !== undefined && t - last < every) || !canMove(next, trait, s, c)) continue;
    next.drift[trait] += s;
    next.drifted[trait] = t;
  }
}

/** Would a step move this trait's nature, and keep its drift within the fence (or nearer to the species than it was)? */
function canMove(next: Mind, t: Trait, s: number, c: C): boolean {
  const n = natureOf(next)[t];
  if (clamp(n + s) === n) return false;
  const to = Math.abs(next.drift[t] + s);
  return to <= c.driftMost || to < Math.abs(next.drift[t]);
}

/** The sum, over the spans, of what lies in the window ending at t and not after it. */
const heldAt = (spans: Span[], t: number, window: number): number =>
  spans.reduce((sum, e) => sum + Math.max(0, Math.min(e.to, t) - Math.max(e.from, t - window)), 0);

/** The first moment in [lo, now] at which `spans` have `target` within the window ending then, or null. */
function reached(spans: Span[], lo: number, now: number, target: number, window: number): number | null {
  if (lo > now) return null;
  const at = new Set<number>([lo, now]);
  for (const e of spans) for (const x of [e.from, e.to, e.from + window, e.to + window]) if (x > lo && x < now) at.add(x);
  const xs = [...at].sort((a, b) => a - b);
  if (heldAt(spans, xs[0], window) >= target) return xs[0];
  for (let i = 0; i + 1 < xs.length; i++) {
    const s1 = heldAt(spans, xs[i + 1], window);
    if (s1 < target) continue;
    const s0 = heldAt(spans, xs[i], window);
    return Math.round(xs[i] + ((target - s0) / (s1 - s0)) * (xs[i + 1] - xs[i]));
  }
  return null;
}

/** Applies every drift the extremes earned up to `now`, in the order it was earned. */
function driftAlong(next: Mind, c: C, now: number): void {
  const { driftMs, window, every } = ms(c);
  for (let guard = 0; guard < 400; guard++) {
    let best: { t: number; row: Row; spans: Span[] } | null = null;
    for (const row of DRIFT) {
      const spans = next.extreme.filter((e) => e.axis === row.axis && e.sign === row.sign);
      if (spans.reduce((sum, e) => sum + (e.to - e.from), 0) < driftMs) continue;
      const movable = TRAITS.filter((t) => row.moves[t] !== undefined && canMove(next, t, row.moves[t]!, c));
      if (movable.length === 0) continue;
      const unlock = Math.min(...movable.map((t) => (next.drifted[t] === undefined ? -Infinity : next.drifted[t]! + every)));
      const t = reached(spans, Math.max(unlock, Math.min(...spans.map((e) => e.from))), now, driftMs, window);
      if (t !== null && (!best || t < best.t)) best = { t, row, spans };
    }
    if (!best) return;
    const { t, row, spans } = best;
    step(next, row, t, c);
    let owed = driftMs; // what it took is used up, the oldest first
    for (const e of spans.sort((a, b) => a.from - b.from)) {
      e.from = Math.max(e.from, t - window);
      const take = Math.min(owed, Math.max(0, Math.min(e.to, t) - e.from));
      e.from += take;
      owed -= take;
    }
    next.extreme = next.extreme.filter((e) => e.to > e.from);
  }
}

/**
 * Healing (T-831): a trait with drift comes back a point toward its species once healDays have passed since it last
 * moved, unless an extreme still recorded would push it further out.
 */
function heal(next: Mind, c: C, now: number): void {
  const { heal: gap } = ms(c);
  for (const t of TRAITS) {
    if (next.drift[t] !== 0 && next.drifted[t] === undefined) next.drifted[t] = now; // no stamp: its clock starts now
    for (let guard = 0; guard < 40 && next.drift[t] !== 0; guard++) {
      const when = next.drifted[t]! + gap;
      if (!(when <= now)) break;
      const out = Math.sign(next.drift[t]);
      const pushed = next.extreme.some((e) => DRIFT.some((r) => r.axis === e.axis && r.sign === e.sign && r.moves[t] === out));
      if (pushed) break;
      next.drift[t] -= out;
      next.drifted[t] = when;
    }
  }
}
