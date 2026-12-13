// T-831: settle -- drift from long moods (ported from the Tiiny's drift.test.ts), a trauma's point at once, and healing
import { describe, expect, it } from "vitest";
import { DRIFT, applyTrauma, mindSettle } from "../../src/psyche/mind/settle.js";
import { mindNew, mindPush } from "../../src/psyche/mind/push.js";
import { DAY, HOUR, valueAt } from "../../src/psyche/mind/curve.js";
import { baseOf, natureOf } from "../../src/psyche/mind/nature.js";
import { AXES, DEFAULT_CONFIG, TRAITS, type Axis, type Mind, type Nature, type Trait } from "../../src/psyche/mind/types.js";

const H = HOUR, D = DAY;
const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const LONG = { ...DEFAULT_CONFIG, returnHours: 100, maxRounds: 10 };
const settle = mindSettle;
const held = (axis: Axis, v: number, mind = mindNew(zero, 0)): Mind => ({
  ...mind, m: { ...mind.m, [axis]: { v, at: 0 } }, thought: { axis, why: "x", rounds: 10, since: 0 },
});
const moved = (m: Mind): Partial<Record<Trait, number>> => Object.fromEntries(TRAITS.filter((t) => m.drift[t] !== 0).map((t) => [t, m.drift[t]]));

describe("drift: extremes held 6 hours in 3 days move a trait one point (T-831, from the Tiiny)", () => {
  for (const row of DRIFT) {
    it(`${row.axis} ${row.sign > 0 ? "high" : "low"}`, () => {
      const m = held(row.axis, 9 * row.sign);
      expect(moved(settle(m, 5.9 * H, LONG))).toEqual({});
      expect(moved(settle(m, 6 * H, LONG))).toEqual(row.moves);
    });
  }

  it("has the spec's table", () => {
    expect(DRIFT.find((r) => r.axis === "afraid" && r.sign === 1)?.moves).toEqual({ N: 1, E: -1 });
    expect(DRIFT.find((r) => r.axis === "engagement" && r.sign === -1)?.moves).toEqual({ O: -1 });
    expect(DRIFT).toHaveLength(16);
  });

  it("counts 8 as the edge, and not 7.9", () => {
    expect(settle(held("sad", 8), 7 * H, LONG).drift.N).toBe(1);
    expect(moved(settle(held("sad", 7.9), 20 * H, LONG))).toEqual({});
  });

  it("is worked out from the curves, with nobody looking", () => {
    expect(settle(held("afraid", 9), 30 * H, LONG).drift.N).toBe(2);
  });

  it("counts only the part of a fade at 8 or beyond", () => {
    const m = mindNew(zero, 0);
    const s = settle({ ...m, m: { ...m.m, afraid: { v: 10, at: 0 } } }, 24 * H, DEFAULT_CONFIG);
    expect(moved(s)).toEqual({});
    expect(s.extreme).toEqual([{ axis: "afraid", sign: 1, from: 0, to: 2_880_000 }]);
  });

  it("is once a day for a trait", () => {
    let m = settle(held("afraid", 9), 7 * H, LONG);
    m = settle(m, 13 * H, LONG);
    expect(m.drift.N).toBe(1);
    m = settle(m, 31 * H, LONG);
    expect(m.drift.N).toBe(2);
  });

  it("never passes the fence of 4, a point a day at most", () => {
    let m = held("afraid", 9), last = 0;
    for (let day = 1; day <= 14; day++) {
      m = settle(m, day * D, LONG);
      expect(m.drift.N - last).toBeLessThanOrEqual(1);
      last = m.drift.N;
    }
    expect(m.drift).toMatchObject({ N: 4, E: -4 });
  });

  it("measures the fence from the species, and a nature never passes 10", () => {
    let m = held("afraid", 9, mindNew({ ...zero, N: 7 }, 0));
    for (let day = 1; day <= 8; day++) m = settle(m, day * D, LONG);
    expect(natureOf(m).N).toBe(10);
    expect(m.drift.E).toBe(-4);
  });

  it("is the same whether settled once or often", () => {
    const afraid = (): Mind => { const m = mindNew(zero, 0); return { ...m, m: { ...m.m, afraid: { v: 10, at: 0 } }, thought: { axis: "afraid", why: "x", rounds: 3, since: 0 } }; };
    const once = settle(afraid(), 96 * H, DEFAULT_CONFIG);
    let often = afraid();
    for (const t of [5, 13, 29, 31, 50, 70.5, 96]) often = settle(often, t * H, DEFAULT_CONFIG);
    expect([often.drift, often.drifted]).toEqual([once.drift, once.drifted]);
    expect(once.drifted).toEqual({ N: 30 * H, E: 30 * H });
  });

  it("drift off changes nothing", () => {
    expect(moved(settle(held("afraid", 9), 30 * H, { ...LONG, drift: false }))).toEqual({});
  });

  it("is idempotent at one moment, and does not change what it is given", () => {
    const m = held("afraid", 9), before = JSON.stringify(m);
    const once = settle(m, 7 * H, LONG);
    expect(settle(once, 7 * H, LONG)).toEqual(once);
    expect(JSON.stringify(m)).toBe(before);
  });

  it("stays small however long it runs", () => {
    let m = mindNew(zero, 0);
    for (let i = 1; i <= 400; i++) m = mindPush(m, { kind: "chat", shifts: { afraid: 3, mad: 3, sad: 3 }, at: i * 2 * H }, i * 2 * H, DEFAULT_CONFIG);
    expect(m.extreme.length).toBeLessThanOrEqual(100);
  });
});

describe("a trauma (T-831)", () => {
  it("moves the row of the mood it pushed hardest, at once", () => {
    const m = applyTrauma(mindNew(zero, 0), { afraid: 3, sad: 1 }, 0, DEFAULT_CONFIG);
    expect(m.drift).toMatchObject({ N: 1, E: -1 });
    expect(m.drifted).toEqual({ N: 0, E: 0 });
  });

  it("goes no further than the fence", () => {
    const m = { ...mindNew(zero, 0), drift: { ...zero, N: 4 } };
    expect(applyTrauma(m, { afraid: 3 }, 0, DEFAULT_CONFIG).drift.N).toBe(4);
  });

  it("moves a trait once a day at most", () => {
    let m = applyTrauma(mindNew(zero, 0), { afraid: 3 }, 0, DEFAULT_CONFIG);
    m = applyTrauma(m, { afraid: 3 }, H, DEFAULT_CONFIG);
    expect(m.drift.N).toBe(1);
  });

  it("still moves a trait when the trauma arrives too late for its mood to be felt", () => {
    const m = mindPush(mindNew(zero, 0), { kind: "abandoned", at: 72 * H }, 80 * H, DEFAULT_CONFIG);
    expect(m.drift.N).toBe(1); // sad 3 and belonging -3 tie: the first axis in order, sad, wins
  });

  it("comes in through an event marked trauma, and never through talk", () => {
    expect(mindPush(mindNew(zero, 0), { kind: "remnant-unveiled", at: 0 }, 0, DEFAULT_CONFIG).drift).toMatchObject({ N: 1, E: -1 });
    expect(mindPush(mindNew(zero, 0), { kind: "traded", at: 0 }, 0, DEFAULT_CONFIG).drift).toMatchObject({ A: -1 }); // T-849: belonging -3 is its hardest
    expect(mindPush(mindNew(zero, 0), { kind: "chat", shifts: { afraid: 3 }, trauma: true, at: 0 }, 0, DEFAULT_CONFIG).drift.N).toBe(0);
  });
});

describe("healing (T-831)", () => {
  it("brings a drifted trait back a point every 14 days with nothing pushing it", () => {
    const m = { ...mindNew(zero, 0), drift: { ...zero, N: 2 }, drifted: { N: 0 } };
    expect(settle(m, 13.9 * D, DEFAULT_CONFIG).drift.N).toBe(2);
    expect(settle(m, 14 * D, DEFAULT_CONFIG).drift.N).toBe(1);
    expect(settle(m, 28 * D, DEFAULT_CONFIG).drift.N).toBe(0);
    expect(settle(settle(m, 14 * D, DEFAULT_CONFIG), 28 * D, DEFAULT_CONFIG).drift.N).toBe(0);
  });

  it("starts the healing clock on drift with no stamp (an old or damaged record), rather than healing at once", () => {
    const m = { ...mindNew(zero, 0), drift: { ...zero, N: 2 } };
    const s = settle(m, H, DEFAULT_CONFIG);
    expect(s.drift.N).toBe(2);
    expect(s.drifted.N).toBe(H);
  });

  it("does not heal while the mood that drove it is still at its extreme", () => {
    let m = held("afraid", 9);
    for (let day = 1; day <= 40; day++) m = settle(m, day * D, LONG);
    expect(m.drift.N).toBe(4);
  });
});

describe("a clock that goes back (Review Focus 1)", () => {
  it("keeps every value in range, no stamp after now, and drift as it was", () => {
    let m = mindPush(held("afraid", 9), { kind: "chat", shifts: { sad: 3 }, why: "x", at: 9 * H }, 9 * H, LONG);
    m = settle(m, 10 * H, LONG);
    const drift = { ...m.drift };
    const back = settle(m, 5 * H, LONG);
    for (const a of AXES) {
      expect(back.m[a].at).toBeLessThanOrEqual(5 * H);
      const v = valueAt(back, a, baseOf(back), 5 * H, LONG.returnHours * H);
      expect(v).toBeGreaterThanOrEqual(-10);
      expect(v).toBeLessThanOrEqual(10);
    }
    expect(back.drift).toEqual(drift);
    expect(back.seen).toBe(5 * H);
    for (const e of back.extreme) expect(e.to).toBeLessThanOrEqual(5 * H);
  });

  it("tolerates a damaged record and a bad clock", () => {
    const bad = { ...held("afraid", 9), extreme: [null, { axis: "x" }, { axis: "afraid", sign: 1, from: 5, to: 2 }], drifted: { N: NaN }, seen: NaN } as unknown as Mind;
    expect(() => settle(bad, 7 * H, LONG)).not.toThrow();
    expect(settle({} as Mind, 5 * H, LONG).drift.N).toBe(0);
    expect(settle(held("afraid", 9), NaN, LONG).drift.N).toBe(0);
  });
});
