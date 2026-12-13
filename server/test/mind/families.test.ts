// DAEMONS' families design (2026-12-13), stage 1: the partner and family bonds, a child's born nature, the family PUSHES
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG as cfg, PUSHES, forkNature, forkSeed, mindNew, mindPush, mindRead, mindSetBond, mindSetFamily,
  mindSetPartner, type Nature,
} from "../../src/psyche/mind/index.js";
import { baseMood } from "../../src/psyche/mind/nature.js";
import { mindNormalize } from "../../src/psyche/mind/curve.js";
import { HOUR as H } from "../../src/psyche/mind/curve.js";

const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };

describe("the partner and family bonds", () => {
  it("raise companionship by half the partner bond, on top of what A gives it", () => {
    expect(baseMood({ ...zero, A: 6 }, 0, 6).companionship).toBe(5);
    expect(baseMood({ ...zero, A: 10 }, 0, 10).companionship).toBe(8);
    expect(baseMood({ ...zero, A: 10 }, 0, 99).companionship).toBe(8);
  });

  it("rest belonging at the larger of friendship and family, never their sum", () => {
    expect(baseMood(zero, 4, 0, 10).belonging).toBe(5);
    expect(baseMood(zero, 10, 0, 2).belonging).toBe(5);
    expect(baseMood(zero, 4, 0, 4).belonging).toBe(2);
  });

  it("are none in a record from before them", () => {
    const old = mindNormalize({ species: zero, drift: zero, bond: 4 }, 0, baseMood(zero, 4));
    expect(old.partner).toBe(0);
    expect(old.family).toBe(0);
    expect(mindRead(old, 0, cfg).base.companionship).toBe(0);
  });

  it("move the base, and each mood fades to it from where it stood", () => {
    const m = mindSetPartner(mindNew(zero, 0), 8, 0, cfg);
    expect(m.partner).toBe(8);
    expect(mindRead(m, 0, cfg).mood.companionship).toBe(0);
    expect(mindRead(m, 2 * H, cfg).mood.companionship).toBeCloseTo(2);
    expect(mindRead(m, 4 * H, cfg).base.companionship).toBe(4);
    const f = mindSetFamily(mindSetBond(mindNew(zero, 0), 2, 0, cfg), 10, 0, cfg);
    expect(mindRead(f, 4 * H, cfg).base.belonging).toBe(5);
    expect(mindSetFamily(f, -3, H, cfg).family).toBe(0);
  });
});

describe("a child's born nature (forkNature)", () => {
  const a: Nature = { O: 8, C: -3, E: 5, A: 2, N: -7 };
  const b: Nature = { O: 2, C: 4, E: -5, A: 3, N: 10 };

  it("is the midpoint of its parents', rounded half away from zero", () => {
    expect(forkNature(a, b)).toEqual({ O: 5, C: 1, E: 0, A: 3, N: 2 });
  });

  it("adds its own seed, at most 2 a trait, and stays within -10..10", () => {
    expect(forkNature(a, b, { O: 2, C: -2, E: 9, N: -1.6 })).toEqual({ O: 7, C: -1, E: 2, A: 3, N: 0 });
    expect(forkNature({ ...zero, O: 10 }, { ...zero, O: 10 }, { O: 2 }).O).toBe(10);
  });

  it("takes only what it is given: junk is nothing", () => {
    expect(forkNature({ O: NaN } as unknown as Nature, null as unknown as Nature, { A: Infinity })).toEqual(zero);
  });

  it("draws a seed evenly from -2 to 2, the same seed for the same draws", () => {
    const seen = new Set<number>();
    for (const r of [0, 0.19, 0.2, 0.39, 0.4, 0.59, 0.6, 0.79, 0.8, 0.999999]) seen.add(forkSeed(() => r).O);
    expect([...seen].sort()).toEqual([-1, -2, 0, 1, 2].sort());
    let i = 0; const rs = [0.1, 0.5, 0.9, 0.3, 0.7];
    expect(forkSeed(() => rs[i++ % 5])).toEqual({ O: -2, C: 0, E: 2, A: -1, N: 1 });
  });

  it("is a child's species row, so its fence is measured from where it was born", () => {
    const child = mindNew(forkNature(a, b), 0);
    expect(mindRead(child, 0, cfg).species).toEqual({ O: 5, C: 1, E: 0, A: 3, N: 2 });
  });
});

describe("the family PUSHES", () => {
  it("has every row the design's section 7 names", () => {
    for (const k of ["interest", "asked-yes", "asked-no", "said-no", "date", "partnered", "home", "missed-partner", "quarrel",
      "made-up", "child-forked", "child-grown", "breakup", "left"]) expect(PUSHES[k], k).toBeDefined();
  });

  it("makes a breakup and someone leaving traumas, unless the site says not", () => {
    expect(PUSHES.breakup.trauma).toBe(true);
    expect(PUSHES.left.trauma).toBe(true);
    const calm = { ...zero };
    const hurt = mindPush(mindNew(calm, 0), { kind: "breakup", at: 0 }, 0, cfg);
    const spared = mindPush(mindNew(calm, 0), { kind: "breakup", at: 0, trauma: false }, 0, cfg);
    expect(mindRead(hurt, 0, cfg).nature).not.toEqual(calm);
    expect(mindRead(spared, 0, cfg).nature).toEqual(calm);
  });

  it("lets a date reset RESTLESS, and making up end what it was stuck on", () => {
    let m = mindNew(zero, 0);
    m = mindPush(m, { kind: "chat", at: 0, shifts: { mad: 3 }, why: "a quarrel" }, 0, cfg);
    m = mindPush(m, { kind: "chat", at: 0, shifts: { mad: 3 }, why: "a quarrel" }, 0, cfg);
    expect(mindRead(m, 0, cfg).thought?.axis).toBe("mad");
    m = mindPush(m, { kind: "made-up", at: H }, H, cfg);
    expect(mindRead(m, H, cfg).thought).toBeNull();
    const d = mindPush(mindNew(zero, 0), { kind: "date", at: 3 * H }, 3 * H, cfg);
    expect(d.together).toBe(3 * H);
  });
});
