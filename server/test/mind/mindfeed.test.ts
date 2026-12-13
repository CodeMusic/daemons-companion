// T-831 (ONE MIND part 3): the companion's log, and the clock's own events, replayed through the core over the last
// fourteen days (the user's choice, 2026-12-13): nothing is stored, so a phone alone and the hub read it the same
import { describe, expect, it } from "vitest";
import { derived, eventsOf, stateOf, WINDOW_DAYS } from "../../src/psyche/mindfeed.js";
import type { Interaction } from "../../src/damagotchi/life.js";
import type { Nature } from "../../src/psyche/mind/index.js";

const H = 3600000;
const at = (d: number, h: number, m: number, kind: string): Interaction => ({ at: new Date(2026, 9, d, h, m).toISOString(), kind });
const when = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m);
const ago = (now: Date, ms: number, kind: string): Interaction => ({ at: new Date(now.getTime() - ms).toISOString(), kind });
const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const now = when(20, 15, 0);

describe("the companion's mind, from its log", () => {
  it("with no log reads at its nature: every mood at rest, nothing restless", () => {
    const s = stateOf({ ...zero, N: 6 }, [], now);
    expect(s.mood).toEqual(s.base);
    expect(s.base.afraid).toBe(2);
    expect(s.restless).toBe(0);
    expect(WINDOW_DAYS).toBe(14);
  });

  it("feels a meal an hour ago, and knows that is what it is answering", () => {
    const s = stateOf(zero, [ago(now, H, "feed")], now);
    expect(s.mood.glad).toBeGreaterThan(s.base.glad);
    expect(s.strongest?.kind).toBe("feed");
  });

  it("is fed the clock's own events: a meal time passed with nothing eaten", () => {
    const s = stateOf(zero, [at(18, 8, 0, "water"), at(20, 8, 0, "water")], now);   // lunch (11-14) went by today
    expect(s.causes.some((c) => c.kind === "missed-meal")).toBe(true);
    expect(derived([], now)).toEqual([]);                                             // a daemon just come out misses nothing
  });

  it("reads rows out of order the same, and nothing from the future", () => {
    const rows = [ago(now, 5 * H, "feed"), ago(now, 2 * H, "water"), ago(now, H, "step")];
    const s = stateOf(zero, rows, now);
    expect(stateOf(zero, [...rows].reverse(), now)).toEqual(s);
    expect(stateOf(zero, [...rows, ago(now, -H, "lost")], now)).toEqual(s);
  });

  it("grows restless left alone, and settles the moment something is done together", () => {
    expect(stateOf(zero, [ago(now, 8 * H, "feed")], now).restless).toBeGreaterThan(6);
    expect(stateOf(zero, [ago(now, 8 * H, "feed"), ago(now, 10 * 60000, "walk")], now).restless).toBe(0);
  });

  it("forgets what is older than its window", () => {
    expect(stateOf(zero, [ago(now, 15 * 24 * H, "feed")], now)).toEqual(stateOf(zero, [], now));
  });

  it("with no nature reads as a nature of nothing", () => {
    expect(stateOf(null, [], now).nature).toEqual(zero);
  });

  it("keeps only what the core knows, sorted, in the window", () => {
    const e = eventsOf([ago(now, H, "msg"), ago(now, 2 * H, "feed"), ago(now, 20 * 24 * H, "feed")], now);
    expect(e.map((x) => x.kind)).toEqual(["feed"]);
    expect(e[0].at).toBe(now.getTime() - 2 * H);
  });

  const busy = (n: number) => {
    const kinds = ["feed", "water", "train", "step", "routine", "msg"];
    return Array.from({ length: n }, (_, i) => ago(now, Math.floor(i * 28 * 24 * H / n), kinds[i % kinds.length]));
  };
  // the quickest of three, so a suite running every file at once on a few cores does not time the machine's load
  const quickest = (f: () => unknown) => Math.min(...[0, 1, 2].map(() => { const t = performance.now(); f(); return performance.now() - t; }));
  it("replays a busy hub's four weeks quickly: seventy things a day", () => {
    const rows = busy(2000);
    stateOf(zero, busy(200), now);                      // the hub has read a mind before: time it warm
    expect(quickest(() => stateOf(zero, rows, now))).toBeLessThan(250);   // about once an answer (core.ts readingOf keeps it); ~50 ms alone, 250 with every file running at once
  });

  it("and seven hundred a day, under a second", () => {
    const rows = busy(20000);
    expect(quickest(() => stateOf(zero, rows, now))).toBeLessThan(1000);
  });
});

describe("the clock's own events (C-120, moved from feelings.ts)", () => {
  it("is woken when tended while it sleeps: once, not for every care after", () => {
    const night = [at(12, 22, 0, "sleep"), at(13, 2, 0, "feed"), at(13, 2, 1, "water")];
    expect(derived(night, when(13, 3, 0)).filter((e) => e.kind === "woken")).toHaveLength(1);
    expect(derived([at(12, 22, 0, "sleep"), at(13, 8, 0, "feed")], when(13, 9, 0)).some((e) => e.kind === "woken")).toBe(false);
  });

  it("is left up alone at night unless put to bed", () => {
    expect(derived([at(12, 19, 0, "feed")], when(12, 23, 10)).some((e) => e.kind === "alone-at-night")).toBe(true);
    expect(derived([at(12, 19, 0, "feed"), at(12, 21, 0, "sleep")], when(12, 23, 10)).some((e) => e.kind === "alone-at-night")).toBe(false);
  });
});
