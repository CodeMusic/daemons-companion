// T-831: MEMORY-LIT FEELINGS, AT ONCE: kin, PARALLAX, likenesses, senses and noise
import { describe, expect, it } from "vitest";
import { DAY, HOUR } from "../../../src/psyche/mind/curve.js";
import { PUSHES } from "../../../src/psyche/mind/pushes.js";
import { atOnce, dialOf } from "../../../src/psyche/mind/lit/atonce.js";
import { chance, memoryNew, remember, zero } from "../../../src/psyche/mind/lit/memory.js";
import type { LitWho, Memory } from "../../../src/psyche/mind/lit/types.js";

const T0 = Date.UTC(2026, 11, 1, 8);
const open = { O: 0 };
const calm = { shut: false, excited: false };
const who: LitWho = { seed: 1, sides: ["REASON", "INSTINCT"] };
const feel = (m: Memory, kind: string, at: number, push = PUSHES[kind].shifts, tags: string[] = []) => remember(m, { kind, at, tags }, push, at);
/** A seed that does (or does not) cross at `at` for `kind`, under dial `d`. */
const seedFor = (at: number, kind: string, crosses: boolean, d = 0.1) => {
  for (let s = 0; ; s++) if ((chance(s, at, `parallax:${kind}`) < d) === crosses) return s;
};

describe("AT ONCE, kin (T-831)", () => {
  it("colours a fourth meal toward the first three, never past +-1", () => {
    let m = memoryNew();
    for (let i = 0; i < 3; i++) m = feel(m, "feed", T0 + i * DAY);
    const at = T0 + 3 * DAY;
    const r = atOnce(m, { kind: "feed", at }, PUSHES.feed.shifts, at, { ...who, seed: seedFor(at, "feed", false) }, open, calm);
    expect(r.colour.glad).toBeGreaterThan(0);
    expect(r.colour.glad).toBeLessThanOrEqual(1);
    expect(r.lit).toEqual(["feed"]);
    let big = memoryNew();
    for (let i = 0; i < 20; i++) big = feel(big, "abandoned", at - i * HOUR);
    const s = atOnce(big, { kind: "abandoned", at }, PUSHES.abandoned.shifts, at, { ...who, seed: seedFor(at, "abandoned", false) }, open, calm);
    expect(s.colour).toEqual({ sad: 1, belonging: -1 });
  });
  it("lights at most seven", () => {
    let m = memoryNew();
    for (let i = 0; i < 20; i++) m = feel(m, "feed", T0 + i * HOUR);
    const at = T0 + DAY;
    const r = atOnce(m, { kind: "feed", at }, PUSHES.feed.shifts, at, { ...who, seed: seedFor(at, "feed", false) }, open, calm);
    expect(r.colour.glad).toBeCloseTo(Math.min(1, 7 * 0.2 * 1.2 * 0.75), 1);
  });
});

describe("AT ONCE, PARALLAX (T-831)", () => {
  const at = T0 + DAY;
  const won = feel(memoryNew(), "won", T0, { glad: 0.8 });   // a win as it was felt (its row may change; this is the trace)
  it("crosses the same way for the same seed and time, every run", () => {
    const s = seedFor(at, "walk", true);
    const a = atOnce(won, { kind: "walk", at }, PUSHES.walk.shifts, at, { ...who, seed: s }, open, calm);
    const b = atOnce(won, { kind: "walk", at }, PUSHES.walk.shifts, at, { ...who, seed: s }, open, calm);
    expect(a).toEqual(b);
    expect(a.crossing).toMatchObject({ a: "walk", b: "won", at });
    expect(a.lit).toEqual(["won"]);
  });
  it("does not cross for a seed that misses", () => {
    const r = atOnce(won, { kind: "walk", at }, PUSHES.walk.shifts, at, { ...who, seed: seedFor(at, "walk", false) }, open, calm);
    expect(r.crossing).toBeNull();
    expect(r.colour).toEqual({});
  });
  it("only by shape: a sad trace never crosses to a glad event", () => {
    const m = feel(memoryNew(), "lost", T0);
    const r = atOnce(m, { kind: "walk", at }, PUSHES.walk.shifts, at, { ...who, seed: seedFor(at, "walk", true) }, open, calm);
    expect(r.crossing).toBeNull();
  });
  it("has a dial from Openness and instinct types, wider when excited, shut by fear", () => {
    expect(dialOf({ O: -10 }, { seed: 0, sides: ["REASON", "REASON"] }, calm)).toBeCloseTo(0, 5);
    expect(dialOf({ O: 10 }, { seed: 0, sides: ["SIGNAL" as never, "INSTINCT"] }, calm)).toBeCloseTo(0.23, 5);
    expect(dialOf({ O: 10 }, { seed: 0, sides: ["INSTINCT"] }, calm)).toBeCloseTo(0.26, 5);
    expect(dialOf({ O: 10 }, { seed: 0, sides: ["INSTINCT"] }, { shut: false, excited: true })).toBeCloseTo(0.39, 5);
    expect(dialOf({ O: 10 }, { seed: 0, sides: ["INSTINCT"] }, { shut: true, excited: false })).toBe(0);
  });
  it("crosses about as often as the dial says", () => {
    let open10 = 0, closed = 0;
    for (let i = 0; i < 1000; i++) {
      const t = at + i * 60_000;
      if (atOnce(won, { kind: "walk", at: t }, PUSHES.walk.shifts, t, { seed: 5, sides: ["INSTINCT"] }, { O: 10 }, calm).crossing) open10++;
      if (atOnce(won, { kind: "walk", at: t }, PUSHES.walk.shifts, t, { seed: 5, sides: ["REASON"] }, { O: -10 }, calm).crossing) closed++;
    }
    expect(open10 / 1000).toBeGreaterThan(0.2);
    expect(open10 / 1000).toBeLessThan(0.32);
    expect(closed).toBe(0);
  });
  it("counts a likeness's pair as kin", () => {
    const m: Memory = { ...won, likenesses: [{ a: "walk", b: "won", shape: { ...zero(), glad: 1 }, seen: 3, at: T0 }] };
    const r = atOnce(m, { kind: "walk", at }, PUSHES.walk.shifts, at, { ...who, seed: seedFor(at, "walk", false) }, open, calm);
    expect(r.lit).toEqual(["won"]);
    expect(r.crossing).toBeNull();
  });
  it("under the fear gate, lights what is only shaped like it", () => {
    const m = feel(memoryNew(), "faint", T0);
    const r = atOnce(m, { kind: "woken", at }, PUSHES.woken.shifts, at, { ...who, seed: 0 }, open, { shut: true, excited: false });
    expect(r.lit).toEqual(["faint"]);
    expect(r.crossing).toBeNull();
  });
});

describe("AT ONCE, senses and noise (T-831)", () => {
  const at = T0 + DAY;
  const base = (song: Record<string, number>) => {
    let m = memoryNew();
    for (let i = 0; i < 3; i++) m = feel(m, "played", T0 + i * HOUR, { glad: 1 });
    return feel(m, "routine", T0 + 5 * HOUR, song, ["music", "key:d"]);
  };
  const s = seedFor(at, "played", false);
  it("a song in the daemon's own key steadies: agreeing colour is added", () => {
    const without = atOnce(base({ glad: 1 }), { kind: "played", at }, { glad: 1 }, at, { ...who, seed: s }, open, calm);
    const withKey = atOnce(base({ glad: 1 }), { kind: "played", at, tags: ["music", "key:d"] }, { glad: 1 }, at, { ...who, seed: s }, open, calm);
    expect(withKey.colour.glad!).toBeGreaterThan(without.colour.glad!);
    expect(withKey.noise).toBe(0);
  });
  it("a clashing one is dropped and counted as noise", () => {
    const r = atOnce(base({ glad: -3 }), { kind: "played", at, tags: ["music", "key:d"] }, { glad: 1 }, at, { ...who, seed: s }, open, calm);
    const plain = atOnce(base({ glad: -3 }), { kind: "played", at }, { glad: 1 }, at, { ...who, seed: s }, open, calm);
    expect(r.colour.glad).toBe(plain.colour.glad);
    expect(r.noise).toBeGreaterThan(0.5);
  });
  it("noise of 1 in an hour drags engagement once, and an hour later no longer counts", () => {
    const m = feel(feel(base({ glad: -3 }), "routine", T0 + 6 * HOUR, { glad: -3 }, ["music", "key:d"]), "routine", T0 + 7 * HOUR, { glad: -3 }, ["music", "key:d"]);
    const first = atOnce(m, { kind: "played", at, tags: ["music", "key:d"] }, { glad: 1 }, at, { ...who, seed: s }, open, calm);
    expect(first.noise).toBeGreaterThanOrEqual(1);
    expect(first.colour.engagement).toBe(-0.5);
    const noisy = { ...m, noise: [{ at, v: first.noise }] };
    const again = atOnce(noisy, { kind: "played", at: at + 60_000, tags: ["music", "key:d"] }, { glad: 1 }, at + 60_000, { ...who, seed: s }, open, calm);
    expect(again.colour.engagement).toBeUndefined();
    const later = atOnce({ ...m, noise: [{ at, v: 0.5 }] }, { kind: "played", at: at + 2 * HOUR, tags: ["music", "key:d"] }, { glad: 1 }, at + 2 * HOUR, { ...who, seed: s }, open, calm);
    expect(later.colour.engagement).toBe(-0.5);
  });
});
