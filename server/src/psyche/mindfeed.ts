// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831 (ONE MIND part 3): the companion's mind, fed from its log. The companion keeps its log (the interactions kept
// since C-13) and the core is fed from it: every row the core's PUSHES knows, and the events only the clock can tell (a
// meal time passed, a night up alone, woken while asleep), replayed through mindPush from a mind born at its species'
// nature fourteen days back, and read at now (the user's choice, 2026-12-13: replayed, never stored -- so a phone
// hosting alone and the hub always read it the same). MIND: nothing here imports the machine or calls a model.
import type { Interaction } from "../damagotchi/life.js";
import { MEALS } from "../damagotchi/life.js";
import { dreamtShifts, readDreamt, type Dreamt } from "../damagotchi/dreams.js";   // T-831: the dreams plan, Task 3
import type { Seed } from "./mindseed.js";
import { DEFAULT_CONFIG, PUSHES, mindNew, mindPush, mindRead, mindSettle, type Mind, type MindConfig, type MindEvent, type Nature, type State } from "./mind/index.js";

export const WINDOW_DAYS = 14;
const DAY_MS = 24 * 3600000;
const LOOK_BACK_MS = DAY_MS;                        // the clock's events: each day's are found from its own end
const ZERO: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
// kinds the old feelings counted as time together that the core's table does not name (a board's tick)
const TOGETHER_TOO = new Set(["tick"]);

const day = (d: Date, h: number) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x; };

// The events the clock adds to the log: missed meals, being woken, a night alone
// Each event's moment, read once: the four weeks of spirits ask the same rows again for each of their days (spirits.ts)
const MOMENT = new WeakMap<Interaction, number>();
const momentOf = (e: Interaction) => { let t = MOMENT.get(e); if (t === undefined) { t = Date.parse(e.at); MOMENT.set(e, t); } return t; };

export function derived(events: Interaction[], now = new Date()): Interaction[] {
  return [...clockDerived(events, now), ...wokenOf(events)];
}

// the clock's own: a meal time passed with nothing eaten, and eleven at night never put to bed -- the last day's
export function clockDerived(events: Interaction[], now = new Date()): Interaction[] {
  const at = momentOf;
  const out: Interaction[] = [];
  const since = now.getTime() - LOOK_BACK_MS;
  const first = events.reduce((m, e) => Math.min(m, at(e)), Infinity);       // "anything before": only the earliest matters
  for (let back = 1; back >= 0; back--) {
    const d = new Date(now); d.setDate(d.getDate() - back);
    for (const [from, to] of MEALS) {
      const end = day(d, to);
      if (end.getTime() > now.getTime() || end.getTime() < since) continue;
      const ate = events.some((e) => (e.kind === "feed" || e.kind === "step") && at(e) >= day(d, from).getTime() && at(e) < end.getTime());
      if (!ate && first < end.getTime()) out.push({ at: end.toISOString(), kind: "missed-meal" });
    }
    const eleven = day(d, 23);
    if (eleven.getTime() <= now.getTime() && eleven.getTime() >= since) {
      const bedded = events.some((e) => e.kind === "sleep" && at(e) >= day(d, 20).getTime() && at(e) <= eleven.getTime());
      if (!bedded && first < eleven.getTime()) out.push({ at: eleven.toISOString(), kind: "alone-at-night" });
    }
  }
  return out;
}

// tended while asleep: a care after a sleep, before the morning (or within a nap), with no care between them. Every care
// in the log is asked, so each sleep and each care is found by halving (it was every care against every other: 6 s on
// the hub's one core for four weeks, 2026-11-14)
const CARE = ["feed", "water", "train"];
export function wokenOf(events: Interaction[]): Interaction[] {
  const at = momentOf, out: Interaction[] = [];
  const sleeps = events.filter((e) => e.kind === "sleep").map(at).sort((a, b) => a - b);
  const cares = events.filter((e) => CARE.includes(e.kind)).map(at).sort((a, b) => a - b);
  const lastBelow = (xs: number[], t: number) => {                         // the greatest x < t, or undefined
    let lo = 0, hi = xs.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < t) lo = m + 1; else hi = m; }
    return lo ? xs[lo - 1] : undefined;
  };
  for (const e of events) {
    if (!CARE.includes(e.kind)) continue;
    const t = at(e), last = lastBelow(sleeps, t);
    if (last === undefined) continue;
    const slept = new Date(last), h = slept.getHours();
    const until = h >= 20 || h < 6 ? (() => { const u = new Date(slept); if (h >= 6) u.setDate(u.getDate() + 1); u.setHours(6, 0, 0, 0); return u.getTime(); })()
                                   : last + 90 * 60000;
    const before = lastBelow(cares, t), wokenBefore = before !== undefined && before > last;
    if (t < until && !wokenBefore) out.push({ at: e.at, kind: "woken" });
  }
  return out;
}


/** The log and the clock's own events within the window, as the core's events, oldest first. Kinds it does not know are left out. */
export function eventsOf(log: Interaction[], now: Date): MindEvent[] {
  const t = now.getTime(), from = t - WINDOW_DAYS * DAY_MS;
  const rows = log.filter((e) => { const a = momentOf(e); return Number.isFinite(a) && a <= t && a >= from; });
  const clock = new Map<string, Interaction>();
  const sorted = [...rows].sort((a, b) => momentOf(a) - momentOf(b));
  for (let back = WINDOW_DAYS - 1; back >= 0; back--) {          // each day's clock events, read from that day's end
    const end = back === 0 ? now : (() => { const d = new Date(t - back * DAY_MS); d.setHours(23, 59, 59, 999); return d; })();
    // it asks only the two days before that end, and the earliest row of all ("anything before" is all it wants of the rest)
    const lo = end.getTime() - 2 * DAY_MS, hi = end.getTime();
    const near = sorted.filter((e) => { const a = momentOf(e); return a >= lo && a <= hi; });
    for (const e of clockDerived(sorted.length ? [sorted[0], ...near] : near, end)) clock.set(`${e.kind}@${e.at}`, e);
  }
  const all = [...rows, ...clock.values(), ...wokenOf(rows)].filter((e) => { const a = momentOf(e); return a <= t && a >= from; });
  return all
    .filter((e) => PUSHES[e.kind] || TOGETHER_TOO.has(e.kind))
    .filter((e) => e.kind !== "dreamt")
    .map((e): MindEvent => (PUSHES[e.kind] ? { kind: e.kind, at: momentOf(e) } : { kind: e.kind, at: momentOf(e), together: true }))
    .concat(dreamtOf(rows))
    .sort((a, b) => a.at - b.at);
}

// T-831 (the dreams plan, Task 3): each dream woken from, once -- the last row for its id (a dream told after it was
// written is logged again, with the tone its telling named) -- as its push; a VIVID night eases the thought a round
function dreamtOf(rows: Interaction[]): MindEvent[] {
  const last = new Map<number, { at: number; d: Dreamt }>();
  for (const e of rows) {
    if (e.kind !== "dreamt") continue;
    const d = readDreamt(e.detail);
    if (d) last.set(d.id, { at: momentOf(e), d });
  }
  return [...last.values()].map(({ at, d }) => ({ kind: "dreamt", at, shifts: dreamtShifts(d.quality, d.tone, d.near),
                                                   ...(d.quality === "vivid" ? { eases: 1 } : {}) }));
}

/**
 * The mind, born at its nature at the window's start and pushed with each event at its own time. No nature: one of
 * nothing. T-849: a daemon sent from the game starts from its SEED (mindseed.ts) instead, at the moment it was read --
 * or, read before the window began, settled to the window's start -- and only what happened after it is pushed.
 */
export function mindOf(nature: Nature | null | undefined, log: Interaction[], now: Date, cfg: MindConfig = DEFAULT_CONFIG,
                       seed: Seed | null = null): Mind {
  const t = now.getTime(), from = t - WINDOW_DAYS * DAY_MS;
  if (seed && seed.at <= t) {
    const start = Math.max(seed.at, from);
    let mind = seed.at < from ? mindSettle(seed.mind, from, cfg) : seed.mind;
    for (const e of eventsOf(log, now)) if (e.at > seed.at && e.at >= start) mind = mindPush(mind, e, e.at, cfg);
    return mind;
  }
  const events = eventsOf(log, now);
  let mind = mindNew({ ...ZERO, ...(nature ?? {}) }, from);
  // left alone is counted from the first time together in the window; with none, it has not been left (as C-120 had it)
  if (!events.some((e) => e.together || PUSHES[e.kind]?.together)) mind = { ...mind, together: t };
  for (const e of events) mind = mindPush(mind, e, e.at, cfg);
  return mind;
}

/** How it is now, as the core reads it. */
export function stateOf(nature: Nature | null | undefined, log: Interaction[], now: Date, cfg: MindConfig = DEFAULT_CONFIG,
                        seed: Seed | null = null): State {
  return mindRead(mindOf(nature, log, now, cfg, seed), now.getTime(), cfg);
}
