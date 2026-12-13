// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: MEMORY-LIT FEELINGS, the memory: traces of what was felt, gist of what each kind usually is, and the night that
// folds one into the other and turns a recurring PARALLAX crossing into a likeness. Pure: the caller brings the clock,
// and the only chance is a hash of the seed. MIND.
import { AXES, type Mood } from "../types.js";
import { DAY, HOUR, isTime } from "../curve.js";
import { LIT_CONFIG, type Crossing, type GistRow, type LitConfig, type Likeness, type Memory, type Trace } from "./types.js";

const obj = (x: unknown): Record<string, any> => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, any>) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const num = (x: unknown, lo: number, hi: number, fallback = 0): number =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback;
const KIND = /^[\w:.\-]{1,48}$/;

export const zero = (): Mood => Object.fromEntries(AXES.map((a) => [a, 0])) as Mood;

/** A push with every value a number within -3..3 and zeros dropped, rounded to hundredths. */
export function pushOf(x: unknown): Partial<Mood> {
  const r = obj(x), out: Partial<Mood> = {};
  for (const a of AXES) {
    const v = Math.round(num(r[a], -3, 3) * 100) / 100;
    if (v !== 0) out[a] = v;
  }
  return out;
}
const moodOf = (x: unknown): Mood => ({ ...zero(), ...Object.fromEntries(AXES.map((a) => [a, num(obj(x)[a], -10, 10)])) });

/** Tags: short lowercase words, at most tagsMost of tagLength characters, no repeats. */
export function tagsOf(x: unknown, cfg: LitConfig = LIT_CONFIG): string[] {
  const out: string[] = [];
  for (const t of arr(x)) {
    if (typeof t !== "string") continue;
    const w = t.trim().toLowerCase().replace(/\s+/g, "-").slice(0, cfg.tagLength);
    if (/^[\p{L}\p{N}:#\-_/]+$/u.test(w) && !out.includes(w)) out.push(w);
    if (out.length >= cfg.tagsMost) break;
  }
  return out;
}

export const memoryNew = (): Memory => ({ v: 1, traces: [], gist: {}, likenesses: [], pending: [], noise: [], folded: 0, split: null, lit: [] });

/** Nothing remembered yet: litPush then takes the core's own path, unchanged. */
export const memoryEmpty = (m: Memory): boolean => !m.traces.length && !Object.keys(m.gist).length && !m.likenesses.length;

/** A memory with everything in range and nothing missing. A copy, and never throws. */
export function memoryNormalize(memory: unknown, cfg: LitConfig = LIT_CONFIG): Memory {
  try {
    const r = obj(memory);
    const traces: Trace[] = arr(r.traces).map(obj)
      .filter((t) => typeof t.kind === "string" && KIND.test(t.kind) && isTime(t.at))
      .map((t) => ({ kind: t.kind, at: t.at, push: pushOf(t.push), tags: tagsOf(t.tags, cfg), ...(t.kept === true ? { kept: true as const } : {}) }))
      .sort((a, b) => a.at - b.at);
    const gist: Record<string, GistRow> = {};
    for (const [k, g0] of Object.entries(obj(r.gist))) {
      const g = obj(g0);
      if (!KIND.test(k) || !(num(g.n, 0, 1e9) >= 1)) continue;
      const hours = Array.from({ length: 6 }, (_, i) => Math.round(num(arr(g.hours)[i], 0, 1e9)));
      gist[k] = { n: Math.round(num(g.n, 1, 1e9)), mean: moodOf(g.mean), hours, every: num(g.every, 0, 1e9), last: num(g.last, 0, 1e15) };
    }
    const rows = Object.entries(gist).sort((a, b) => b[1].n - a[1].n).slice(0, cfg.gistMost);
    const crossing = (c: Record<string, any>): boolean => typeof c.a === "string" && typeof c.b === "string" && KIND.test(c.a) && KIND.test(c.b) && isTime(c.at);
    const likenesses: Likeness[] = arr(r.likenesses).map(obj).filter(crossing)
      .map((l) => ({ a: l.a, b: l.b, shape: moodOf(l.shape), seen: Math.round(num(l.seen, 1, 1e9, 1)), at: l.at }))
      .slice(0, cfg.likenessesMost);
    const pending: Crossing[] = arr(r.pending).map(obj).filter(crossing)
      .map((c) => ({ a: c.a, b: c.b, shape: moodOf(c.shape), at: c.at })).slice(-cfg.pendingMost);
    const noise = arr(r.noise).map(obj).filter((n) => isTime(n.at)).map((n) => ({ at: n.at, v: num(n.v, 0, 10) })).slice(-20);
    const s = obj(r.split);
    const split = AXES.includes(s.axis) && isTime(s.at) ? { axis: s.axis, atOnce: num(s.atOnce, -3, 3), inOrder: num(s.inOrder, -3, 3), at: s.at } : null;
    const lit = arr(r.lit).filter((k): k is string => typeof k === "string" && KIND.test(k)).slice(0, cfg.litMost + 1);
    return { v: 1, traces: trim(traces, cfg), gist: Object.fromEntries(rows), likenesses, pending, noise, folded: num(r.folded, 0, 1e15), split, lit };
  } catch {
    return memoryNew();
  }
}

/** Past tracesMost, the oldest unkept trace goes first (the oldest kept when none is unkept). */
function trim(traces: Trace[], cfg: LitConfig): Trace[] {
  const out = [...traces];
  while (out.length > cfg.tracesMost) {
    const i = out.findIndex((t) => !t.kept);
    out.splice(i >= 0 ? i : 0, 1);
  }
  return out;
}

/** What is left of a trace's light at `now`: half every fadeDays (keptFadeDays when kept). A trace from the future is new. */
export function fade(t: Trace, now: number, cfg: LitConfig = LIT_CONFIG): number {
  const days = Math.max(0, now - t.at) / DAY;
  return 0.5 ** (days / (t.kept ? cfg.keptFadeDays : cfg.fadeDays));
}

/** Which four-hour band of the local day `at` falls in, 0..5. */
export const bandOf = (at: number, offsetMin = 0): number => {
  const h = (((at + offsetMin * 60_000) % DAY) + DAY) % DAY;
  return Math.floor(h / (4 * HOUR));
};

/** The one chance in this folder: a 32-bit hash of seed, time and salt, as 0..1. The same on every machine. */
export function chance(seed: number, at: number, salt: string): number {
  const s = `${Math.trunc(Number.isFinite(seed) ? seed : 0)}|${Math.trunc(Number.isFinite(at) ? at : 0)}|${salt}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A trace for an event whose push moved anything; kept when any push is keptAt or more, or it was a trauma. */
export function remember(memory: Memory, e: { kind: string; at: number; tags?: unknown; trauma?: boolean }, push: Partial<Mood>, now: number, cfg: LitConfig = LIT_CONFIG): Memory {
  const p = pushOf(push);
  if (!Object.keys(p).length || typeof e.kind !== "string" || !KIND.test(e.kind)) return memory;
  const at = isTime(e.at) ? Math.min(e.at, now) : now;
  const kept = e.trauma === true || Object.values(p).some((v) => Math.abs(v ?? 0) >= cfg.keptAt);
  const t: Trace = { kind: e.kind, at, push: p, tags: tagsOf(e.tags, cfg), ...(kept ? { kept: true as const } : {}) };
  const traces = [...memory.traces, t].sort((a, b) => a.at - b.at);
  return { ...memory, traces: trim(traces, cfg) };
}

/** A trace folded into its kind's gist. */
function into(g: GistRow | undefined, t: Trace, offsetMin: number): GistRow {
  const row = g ? { ...g, mean: { ...g.mean }, hours: [...g.hours] } : { n: 0, mean: zero(), hours: [0, 0, 0, 0, 0, 0], every: 0, last: 0 };
  const n = row.n + 1;
  for (const a of AXES) row.mean[a] = Math.round(((row.mean[a] * row.n + (t.push[a] ?? 0)) / n) * 1000) / 1000;
  row.hours[bandOf(t.at, offsetMin)] += 1;
  if (row.last > 0 && t.at > row.last) {
    const gaps = Math.max(0, row.n - 1);
    row.every = Math.round(((row.every * gaps + (t.at - row.last) / 60_000) / (gaps + 1)) * 10) / 10;
  }
  row.last = Math.max(row.last, t.at);
  row.n = n;
  return row;
}

/** A trace's weight when kept traces are too many: its light now times its largest push. */
const weight = (t: Trace, now: number, cfg: LitConfig) => fade(t, now, cfg) * Math.max(...AXES.map((a) => Math.abs(t.push[a] ?? 0)));

/**
 * The night: unkept traces older than foldDays fold into gist and are let go; kept traces past keptMost go weakest first;
 * crossings of one pair that came likenessAfter times within likenessDays become a likeness (likenessesMost, the least
 * seen let go). Done once a night: a fold at or before the last one changes nothing.
 */
export function fold(memory: Memory, now: number, cfg: LitConfig = LIT_CONFIG, offsetMin = 0): Memory {
  if (!isTime(now) || now <= memory.folded) return memory;
  const cutoff = now - cfg.foldDays * DAY;
  const gist = { ...memory.gist };
  const stay: Trace[] = [];
  for (const t of memory.traces) {
    if (!t.kept && t.at < cutoff) gist[t.kind] = into(gist[t.kind], t, offsetMin);
    else stay.push(t);
  }
  const kept = stay.filter((t) => t.kept).sort((a, b) => weight(b, now, cfg) - weight(a, now, cfg)).slice(cfg.keptMost);
  const traces = stay.filter((t) => !kept.includes(t));
  const rows = Object.entries(gist).sort((a, b) => b[1].n - a[1].n).slice(0, cfg.gistMost);

  // likenesses: the pending crossings still inside the window, by pair
  const recent = memory.pending.filter((c) => c.at > now - cfg.likenessDays * DAY && c.at <= now);
  const pairs = new Map<string, Crossing[]>();
  for (const c of recent) {
    const [a, b] = [c.a, c.b].sort();
    pairs.set(`${a}|${b}`, [...(pairs.get(`${a}|${b}`) ?? []), c]);
  }
  let likenesses = [...memory.likenesses];
  let pending = recent;
  for (const [key, cs] of pairs) {
    if (cs.length < cfg.likenessAfter) continue;
    const [a, b] = key.split("|");
    const shape = zero();
    for (const ax of AXES) shape[ax] = Math.round((cs.reduce((s, c) => s + c.shape[ax], 0) / cs.length) * 1000) / 1000;
    const had = likenesses.find((l) => l.a === a && l.b === b);
    likenesses = had
      ? likenesses.map((l) => (l === had ? { ...l, seen: l.seen + cs.length, at: now, shape: Object.fromEntries(AXES.map((ax) => [ax, (l.shape[ax] + shape[ax]) / 2])) as Mood } : l))
      : [...likenesses, { a, b, shape, seen: cs.length, at: now }];
    pending = pending.filter((c) => !cs.includes(c));
  }
  likenesses = likenesses.sort((x, y) => y.seen - x.seen || y.at - x.at).slice(0, cfg.likenessesMost);
  return { ...memory, traces, gist: Object.fromEntries(rows), likenesses, pending, folded: now };
}
