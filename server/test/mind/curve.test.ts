// T-831: the curve, the straight line back to base (ported from the Tiiny's, C-794)
import { describe, expect, it } from "vitest";
import { HOUR, clamp, extremeSpans, mindNormalize, track, valueAt } from "../../src/psyche/mind/curve.js";
import { AXES, type Axis, type Mind, type Mood } from "../../src/psyche/mind/types.js";

const H = HOUR, T = 4 * H;
const zero = Object.fromEntries(AXES.map((a) => [a, 0])) as Mood;
const calm = (): Mind => mindNormalize({}, 0, zero);
const at = (axis: Axis, v: number, when = 0, mind = calm()): Mind => ({ ...mind, m: { ...mind.m, [axis]: { v, at: when } } });

describe("the curve (T-831)", () => {
  it("fades in a straight line to base over four hours", () => {
    const m = at("sad", 8);
    expect(valueAt(m, "sad", zero, 0, T)).toBe(8);
    expect(valueAt(m, "sad", zero, 2 * H, T)).toBeCloseTo(4);
    expect(valueAt(m, "sad", zero, 4 * H, T)).toBeCloseTo(0);
    expect(valueAt(m, "sad", zero, 40 * H, T)).toBe(0);
  });

  it("fades toward a base that is not zero, from either side", () => {
    const base = { ...zero, afraid: 2 };
    expect(valueAt(at("afraid", 8), "afraid", base, 2 * H, T)).toBeCloseTo(5);
    expect(valueAt(at("afraid", -4), "afraid", base, 2 * H, T)).toBeCloseTo(-1);
  });

  it("before its stamp, or with no clock, gives the value stored", () => {
    const m = at("glad", 6, 10 * H);
    expect(valueAt(m, "glad", zero, 5 * H, T)).toBe(6);
    expect(valueAt(m, "glad", zero, NaN, T)).toBe(6);
  });

  it("holds a thought for rounds times the return time, then fades", () => {
    const m = { ...at("sad", 8), thought: { axis: "sad" as Axis, why: "left", rounds: 2, since: 0 } };
    expect(valueAt(m, "sad", zero, 7 * H, T)).toBe(8);
    expect(valueAt(m, "sad", zero, 10 * H, T)).toBeCloseTo(4);
    expect(track(m, "sad", zero, T)[0]).toEqual({ t0: 0, t1: 8 * H, y0: 8, y1: 8 });
  });

  it("finds the stretches at an extreme", () => {
    const segs = track(at("afraid", 10), "afraid", zero, T);
    expect(extremeSpans(segs, 1, 8, 0, 10 * H)).toEqual([[0, 0.8 * H]]);
  });

  it("clamps, and turns what is not a number into the fallback", () => {
    expect(clamp(99)).toBe(10);
    expect(clamp(-99)).toBe(-10);
    expect(clamp("3", 1)).toBe(1);
    expect(clamp(NaN)).toBe(0);
  });

  it("makes an empty record a calm mind, stamped now", () => {
    const m = mindNormalize({}, 1000, zero);
    expect(m.m.glad).toEqual({ v: 0, at: 1000 });
    expect(m.causes).toEqual([]);
    expect(m.together).toBe(1000);
    expect(m.seen).toBe(1000);
    expect(m.drift).toEqual({ O: 0, C: 0, E: 0, A: 0, N: 0 });
    expect(m.bond).toBe(0);
  });

  it("puts a damaged record right and never throws", () => {
    const m = mindNormalize({ m: { glad: { v: NaN, at: "x" } }, drift: { O: 99 }, species: { N: -50 }, bond: 40,
      causes: [{ kind: "won", why: "", at: 1, axis: "glad", size: 1 }, { kind: 3 }, null] }, 5, zero);
    expect(m.m.glad).toEqual({ v: 0, at: 5 });
    expect(m.drift.O).toBe(4);
    expect(m.species.N).toBe(-10);
    expect(m.bond).toBe(10);
    expect(m.causes).toHaveLength(1);
    expect(() => mindNormalize(null, 0, zero)).not.toThrow();
    expect(() => mindNormalize("junk", 0, zero)).not.toThrow();
  });

  it("falls back to the base it is given for a missing mood, worked out from the record when asked", () => {
    const m = mindNormalize({ species: { N: 9 } }, 0, (n) => ({ ...zero, afraid: n.species.N / 3 }));
    expect(m.m.afraid.v).toBe(3);
  });
});
