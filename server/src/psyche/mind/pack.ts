// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: the compact mind, the game's (the spec's "Full and compact"; the 30 spare bits are the user's, 2026-12-12). Inside
// a daemon's record, 0 B of new save:
//   contest  the six condition bytes (cool, beauty, cute, smart, tough, sheen) read as one 48-bit little-endian number,
//            BEAUTY's top bit (bit 15) skipped: it is FEEBAS's (T-471). Of the 47 left: bits 0-35 the eight moods packed
//            base 21 (value + 10) in axis order, bits 36-46 the stamp in 10-minute ticks, mod 2048 (14 days).
//   filler   Substruct0's filler: bit 0 is the game's own; bits 1-15 the extra word's first 15 bits.
//   ribbons  the five contest ranks, cool to tough (15 bits, never awarded in FRLG): the extra word's last 15.
//   extra    bit 0 the format bit (1: ONE MIND's), in the filler, which no cartridge writes, so a daemon traded in with
//            contest ranks is never mistaken for one; bits 1-16 drift packed base 9 (drift + 4) in trait order; 17-19
//            the thought's axis; 20-21 its rounds left (0 = none); 22-27 ticks since together at the stamp (63 at most);
//            28-29 0.
// The stamp is the caller's tick (the game's clock), on both sides. Not kept: causes, the thought's why, extremes.
// Format 0 is a daemon from before: its four old values (T-431), read only when the game marked them its own (the
// unused-ribbons INIT bit) and stamped by this clock (its CLOCK bit), faded by their own u16 stamp on the old 3-hour
// half-life, are carried across once. Pure. MIND.
import { AXES, TRAITS, type Mind, type MindConfig, type Mood, type Nature } from "./types.js";
import { HOUR, clamp, holdEnd, isTime, sane, valueAt } from "./curve.js";
import { baseOf, roundAway } from "./nature.js";
import { mindNew } from "./push.js";
import { mindSettle } from "./settle.js";

export const TICK = 600_000; // ten minutes
export const STAMP_MOD = 2048;
/** `flags` is the record's unusedRibbons bits: bit 0 INIT (the old feelings are the game's), bit 1 the clock that stamped them. */
export type Packed = { contest: number[]; filler: number; ribbons: number; flags?: number };
export type UnpackOptions = { atLeastTicks?: number; clock?: 0 | 1 };
export type Keep = { beautyTop: 0 | 1; fillerBit0: 0 | 1 };

const B = BigInt;
/** The 47 payload bits laid into 48, skipping bit 15. */
const spread = (p: bigint): bigint => (p & 0x7fffn) | ((p >> 15n) << 16n);
const gather = (x: bigint): bigint => (x & 0x7fffn) | ((x >> 16n) << 15n);

export function mindPack(mind: Mind, now: number, nowTick: number, config: MindConfig, keep: Keep): Packed {
  const c = sane(config), T = c.returnHours * HOUR;
  const m = mindSettle(mind, now, c);
  const base = baseOf(m);
  let moods = 0n;
  for (let i = AXES.length - 1; i >= 0; i--) moods = moods * 21n + B(roundAway(clamp(valueAt(m, AXES[i], base, now, T))) + 10);
  const stamp = B((((Math.floor(nowTick) || 0) % STAMP_MOD) + STAMP_MOD) % STAMP_MOD);
  const x = spread(moods | (stamp << 36n)) | (keep.beautyTop ? 1n << 15n : 0n);
  const contest = [0, 1, 2, 3, 4, 5].map((i) => Number((x >> B(8 * i)) & 0xffn));

  let drift = 0;
  for (let i = TRAITS.length - 1; i >= 0; i--) drift = drift * 9 + (clamp(m.drift[TRAITS[i]], 0, -4, 4) + 4);
  const th = m.thought;
  const left = th ? Math.max(0, Math.min(3, Math.ceil((holdEnd(th, T) - now) / T))) : 0;
  const axis = th && left ? AXES.indexOf(th.axis) : 0;
  const idle = Math.max(0, Math.min(63, Math.floor((now - m.together) / TICK)));
  const extra = 1 | (drift << 1) | (axis << 17) | ((th ? left : 0) << 20) | (idle << 22);
  return { contest, filler: (keep.fillerBit0 & 1) | ((extra & 0x7fff) << 1), ribbons: (extra >>> 15) & 0x7fff };
}

/**
 * The mind a compact record holds, at `now` (whose tick in the game's clock is `nowTick`). The stamp's age is known only
 * mod 2048 ticks; `atLeastTicks`, when the caller knows a lower bound (a daemon a fortnight in a box), lifts it past that.
 */
export function mindUnpack(p: Packed, species: Nature, nowTick: number, now: number, config: MindConfig, opts: UnpackOptions = {}): Mind {
  const c = sane(config);
  const t = isTime(now) ? now : 0;
  const fresh = mindNew(species, t);
  const bytes = (p?.contest ?? []).map((b) => (Number(b) | 0) & 0xff);
  while (bytes.length < 6) bytes.push(0);
  const extra = ((((p?.filler ?? 0) >>> 1) & 0x7fff) | (((p?.ribbons ?? 0) & 0x7fff) << 15)) >>> 0;
  if (!(extra & 1)) return (p?.flags ?? 0) & 1 && ((p!.flags! >> 1) & 1) === (opts.clock ?? 0) ? fromLegacy(fresh, bytes, nowTick, t, c) : fresh;

  const x = bytes.reduce((acc, b, i) => acc | (B(b) << B(8 * i)), 0n);
  const payload = gather(x & ~(1n << 15n));
  let moods = payload & ((1n << 36n) - 1n);
  const stamp = Number(payload >> 36n) & (STAMP_MOD - 1);
  let age = (((Math.floor(nowTick) - stamp) % STAMP_MOD) + STAMP_MOD) % STAMP_MOD;
  const atLeast = Math.max(0, Math.min(opts.atLeastTicks ?? 0, 1e6));
  if (age < atLeast) age += Math.ceil((atLeast - age) / STAMP_MOD) * STAMP_MOD;
  const at = t - age * TICK;

  const m: Mind = { ...fresh, m: { ...fresh.m } };
  let d = (extra >>> 1) & 0xffff;
  for (const k of TRAITS) { m.drift[k] = (d % 9) - 4; d = Math.floor(d / 9); }
  for (const a of AXES) { m.m[a] = { v: Number(moods % 21n) - 10, at }; moods /= 21n; }
  const rounds = (extra >>> 20) & 3;
  m.thought = rounds ? { axis: AXES[(extra >>> 17) & 7], why: "", rounds, since: at } : null;
  m.together = at - ((extra >>> 22) & 63) * TICK;
  m.seen = at;
  return mindSettle(m, t, c);
}

/** The old four values (T-431: GLAD, MAD, SAD 0..100, CALM -100..100) as moods: a tenth each, CALM turned to afraid. */
export function fromFeelings(f: { glad: number; mad: number; sad: number; calm: number }): Partial<Mood> {
  const r = (x: number) => clamp(roundAway(x) || 0);
  return { glad: r(f.glad / 10), mad: r(f.mad / 10), sad: r(f.sad / 10), afraid: r(-f.calm / 10) };
}

const HALF_LIFE_TICKS = 18; // the old model's 3 hours

function fromLegacy(fresh: Mind, b: number[], nowTick: number, now: number, c: MindConfig): Mind {
  const stamp = b[4] | (b[5] << 8);
  if (!b[0] && !(b[1] & 0x7f) && !b[2] && !b[3] && !stamp) return fresh; // never felt anything: its nature
  const age = (((Math.floor(nowTick) - stamp) % 65536) + 65536) % 65536;
  const left = 0.5 ** (age / HALF_LIFE_TICKS);
  const calm = b[3] > 127 ? b[3] - 256 : b[3];
  const moods = fromFeelings({ glad: b[0] * left, mad: (b[1] & 0x7f) * left, sad: b[2] * left, calm: calm * left });
  const m: Mind = { ...fresh, m: { ...fresh.m } };
  for (const a of AXES) if (moods[a] !== undefined && moods[a] !== 0) m.m[a] = { v: moods[a]!, at: now };
  return mindSettle(m, now, c);
}
