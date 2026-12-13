// T-831: MEMORY-LIT FEELINGS, the memory and the night's fold
import { describe, expect, it } from "vitest";
import { DAY, HOUR } from "../../../src/psyche/mind/curve.js";
import { bandOf, chance, fade, fold, memoryNew, memoryNormalize, remember, tagsOf, zero } from "../../../src/psyche/mind/lit/memory.js";
import { LIT_CONFIG, type Memory } from "../../../src/psyche/mind/lit/types.js";

const T0 = Date.UTC(2026, 11, 1, 8);
const feel = (m: Memory, kind: string, at: number, push: Record<string, number>, tags: string[] = []) => remember(m, { kind, at, tags }, push, at);

describe("a sound memory (T-831)", () => {
  it("makes anything into a memory and never throws", () => {
    for (const junk of [null, undefined, 3, "x", [], {}, { traces: "no" }, { traces: [{ kind: "feed", at: NaN }] }])
      expect(memoryNormalize(junk)).toEqual(memoryNew());
  });
  it("drops unknown kinds and junk numbers, holds pushes to +-3", () => {
    const m = memoryNormalize({ traces: [{ kind: "feed", at: 1, push: { glad: 99, sad: "x", nope: 1 }, tags: ["Meal Time", 4, "x".repeat(99)] }, { kind: "bad kind!", at: 2, push: {} }] });
    expect(m.traces).toEqual([{ kind: "feed", at: 1, push: { glad: 3 }, tags: ["meal-time", "x".repeat(24)] }]);
  });
  it("keeps at most 64 traces of 10 000, the kept ones longest", () => {
    const traces = Array.from({ length: 10_000 }, (_, i) => ({ kind: "feed", at: i, push: { glad: 1 }, tags: [], ...(i === 0 ? { kept: true } : {}) }));
    const m = memoryNormalize({ traces });
    expect(m.traces).toHaveLength(64);
    expect(m.traces[0].at).toBe(0);
    expect(m.traces[1].at).toBe(10_000 - 63);
  });
  it("keeps at most 8 tags, lowercase words", () => expect(tagsOf(["A", "b", "c", "d", "e", "f", "g", "h", "i", "a"])).toHaveLength(8));
});

describe("chance (T-831)", () => {
  it("is 0..1, the same for the same inputs, and spreads", () => {
    expect(chance(7, 1000, "x")).toBe(chance(7, 1000, "x"));
    expect(chance(7, 1000, "x")).not.toBe(chance(8, 1000, "x"));
    const draws = Array.from({ length: 1000 }, (_, i) => chance(42, i * 60_000, "p"));
    expect(Math.min(...draws)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...draws)).toBeLessThan(1);
    const mean = draws.reduce((a, b) => a + b, 0) / draws.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});

describe("remembering and fading (T-831)", () => {
  it("writes a trace only for a push that moved something, kept at 2 or more or a trauma", () => {
    let m = feel(memoryNew(), "woke", T0, {});
    expect(m.traces).toHaveLength(0);
    m = feel(m, "feed", T0, { glad: 1.2 });
    m = feel(m, "abandoned", T0 + 1, { sad: 3 });
    m = remember(m, { kind: "traded", at: T0 + 2, trauma: true }, { afraid: 1 }, T0 + 2);
    expect(m.traces.map((t) => !!t.kept)).toEqual([false, true, true]);
  });
  it("lets the oldest unkept go first past 64", () => {
    let m = feel(memoryNew(), "abandoned", T0, { sad: 3 });
    for (let i = 1; i <= 64; i++) m = feel(m, "feed", T0 + i, { glad: 1 });
    expect(m.traces).toHaveLength(64);
    expect(m.traces[0].kind).toBe("abandoned");
    expect(m.traces[1].at).toBe(T0 + 2);
  });
  it("fades by half a week, kept by half a month, and a stamp from the future is new", () => {
    const t = { kind: "feed", at: T0, push: { glad: 1 }, tags: [] };
    expect(fade(t, T0 + 7 * DAY)).toBeCloseTo(0.5, 5);
    expect(fade({ ...t, kept: true }, T0 + 30 * DAY)).toBeCloseTo(0.5, 5);
    expect(fade(t, T0 - DAY)).toBe(1);
  });
  it("finds the hour band in local time", () => {
    expect(bandOf(Date.UTC(2026, 0, 1, 9))).toBe(2);
    expect(bandOf(Date.UTC(2026, 0, 1, 9), -300)).toBe(1);
  });
});

describe("the night's fold (T-831)", () => {
  it("folds week-old unkept traces into gist and keeps the kept", () => {
    let m = memoryNew();
    for (let d = 0; d < 3; d++) m = feel(m, "feed", T0 + d * DAY, { glad: 1.2, belonging: 0.5 });
    m = feel(m, "abandoned", T0, { sad: 3, belonging: -3 });
    m = fold(m, T0 + 20 * DAY);
    expect(m.traces.map((t) => t.kind)).toEqual(["abandoned"]);
    expect(m.gist.feed.n).toBe(3);
    expect(m.gist.feed.mean.glad).toBeCloseTo(1.2, 3);
    expect(m.gist.feed.hours[2]).toBe(3);
    expect(m.gist.feed.every).toBeCloseTo(24 * 60, 1);
  });
  it("keeps at most 24 kept traces, the weakest going first", () => {
    let m = memoryNew();
    for (let i = 0; i < 30; i++) m = feel(m, "abandoned", T0 + i * HOUR, { sad: i < 6 ? 2 : 3 });
    m = fold(m, T0 + 2 * DAY);
    expect(m.traces).toHaveLength(24);
    expect(m.traces.every((t) => t.push.sad === 3)).toBe(true);
  });
  it("makes a likeness of three crossings in 30 days, none of three over 40", () => {
    const c = (a: string, b: string, at: number) => ({ a, b, shape: { ...zero(), glad: 1 }, at });
    let m: Memory = { ...memoryNew(), pending: [c("walk", "won", T0), c("won", "walk", T0 + 10 * DAY), c("walk", "won", T0 + 20 * DAY)] };
    m = fold(m, T0 + 21 * DAY);
    expect(m.likenesses).toEqual([{ a: "walk", b: "won", shape: { ...zero(), glad: 1 }, seen: 3, at: T0 + 21 * DAY }]);
    expect(m.pending).toHaveLength(0);
    let n: Memory = { ...memoryNew(), pending: [c("walk", "won", T0), c("walk", "won", T0 + 20 * DAY), c("walk", "won", T0 + 40 * DAY)] };
    n = fold(n, T0 + 41 * DAY);
    expect(n.likenesses).toHaveLength(0);
    expect(n.pending).toHaveLength(2);
  });
  it("holds seven likenesses, the least seen let go", () => {
    const likenesses = Array.from({ length: 7 }, (_, i) => ({ a: `a${i}`, b: "b", shape: zero(), seen: 10 + i, at: T0 }));
    const pending = [0, 1, 2].map((i) => ({ a: "x", b: "y", shape: zero(), at: T0 + i }));
    const m = fold({ ...memoryNew(), likenesses, pending }, T0 + DAY);
    expect(m.likenesses).toHaveLength(LIT_CONFIG.likenessesMost);
    expect(m.likenesses.some((l) => l.a === "x")).toBe(false);
    expect(m.likenesses.some((l) => l.a === "a6")).toBe(true);
  });
  it("folds once a night: again, or with the clock gone back, it changes nothing", () => {
    let m = memoryNew();
    for (let d = 0; d < 3; d++) m = feel(m, "feed", T0 + d * DAY, { glad: 1 });
    const once = fold(m, T0 + 20 * DAY);
    expect(fold(once, T0 + 20 * DAY)).toBe(once);
    expect(fold(once, T0 + 19 * DAY)).toBe(once);
  });
});
