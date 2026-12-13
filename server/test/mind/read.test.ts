// T-831: State out -- valence, arousal and the one feeling several make
import { describe, expect, it } from "vitest";
import { mindDay, mindRead } from "../../src/psyche/mind/read.js";
import { mindNew, mindPush } from "../../src/psyche/mind/push.js";
import { HOUR } from "../../src/psyche/mind/curve.js";
import { AXES, DEFAULT_CONFIG as cfg, type Axis, type Mind, type Nature } from "../../src/psyche/mind/types.js";

const H = HOUR;
const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const set = (m: Mind, values: Partial<Record<Axis, number>>, at = 0): Mind =>
  ({ ...m, m: { ...m.m, ...Object.fromEntries(Object.entries(values).map(([a, v]) => [a, { v, at }])) } });

describe("mindRead (T-831)", () => {
  it("reads a calm mind as neither glad nor not, and still", () => {
    const s = mindRead(mindNew(zero, 0), 0, cfg);
    expect(s.valence).toBe(0);
    expect(s.arousal).toBeCloseTo(-10 / 30);
    expect(s.blend).toBeNull();
    expect(s.strongest).toBeNull();
    expect(s.mood).toEqual(s.base);
  });

  it("reads each mood half raw, half from its own base", () => {
    expect(mindRead(set(mindNew(zero, 0), { glad: 10 }), 0, cfg).valence).toBeCloseTo(10 / 30);
    const bonded = { ...mindNew(zero, 0), bond: 8 };
    expect(mindRead(set(bonded, { belonging: 10 }), 0, cfg).valence).toBeCloseTo(8 / 30);
  });

  it("finds the one feeling several make", () => {
    const m = mindNew(zero, 0);
    expect(mindRead(set(m, { sad: 5, mad: 5 }), 0, cfg).blend).toBe("hurt");
    expect(mindRead(set(m, { sad: 5, companionship: -5 }), 0, cfg).blend).toBe("homesick");
    expect(mindRead(set(m, { afraid: 5, engagement: 5 }), 0, cfg).blend).toBe("in awe");
    expect(mindRead(set(m, { sad: 3, mad: 5 }), 0, cfg).blend).toBeNull();
  });

  it("names the strongest cause and the thought", () => {
    let m = mindNew({ ...zero, N: 10 }, 0);
    m = mindPush(m, { kind: "chat", shifts: { sad: 3 }, why: "left", at: 0 }, 0, cfg);
    m = mindPush(m, { kind: "chat", shifts: { sad: 3 }, why: "left", at: 0 }, 0, cfg);
    const s = mindRead(m, H, cfg);
    expect(s.strongest).toMatchObject({ kind: "chat", axis: "sad", why: "left" });
    expect(s.thought).toEqual({ axis: "sad", why: "left" });
    expect(mindRead(m, 5 * H, cfg).causes).toEqual([]);
  });

  it("never reads anything out of range, whatever happens to it", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let m = mindNew({ O: 10, C: -10, E: 10, A: -10, N: 10 }, 0);
    for (let i = 0; i < 200; i++) {
      const now = i * 0.7 * H;
      const a = AXES[Math.floor(rnd() * 8)];
      m = mindPush(m, { kind: rnd() < 0.1 ? "traded" : "chat", shifts: { [a]: rnd() * 8 - 4 }, why: "w", at: now }, now, cfg);
      const s = mindRead(m, now, cfg);
      for (const x of AXES) { expect(Math.abs(s.mood[x])).toBeLessThanOrEqual(10); }
      expect(Math.abs(s.valence)).toBeLessThanOrEqual(1);
      expect(Math.abs(s.arousal)).toBeLessThanOrEqual(1);
      expect(s.restless).toBeGreaterThanOrEqual(0);
      expect(s.restless).toBeLessThanOrEqual(10);
    }
  });
});

describe("mindDay (T-831)", () => {
  it("samples the day hourly and keeps its causes", () => {
    const m = mindPush(mindNew(zero, 0), { kind: "chat", shifts: { glad: 2 }, why: "x", at: 0 }, 0, cfg);
    const d = mindDay(m, 0, 3 * H, cfg);
    expect(d.moods).toHaveLength(4);
    expect(d.moods[0][0].glad).toBeCloseTo(2);
    expect(d.moods[2][1]).toBe(2 * H);
    expect(d.causes).toHaveLength(1);
  });

  it("puts the past where it was: a push at 10 h is felt at 10 h, not at the span's start", () => {
    const m = mindPush(mindNew(zero, 0), { kind: "chat", shifts: { glad: 3 }, why: "x", at: 10 * H }, 10 * H, cfg);
    const d = mindDay(m, 0, 12 * H, cfg);
    expect(d.moods[0][0].glad).toBe(0);              // before it, its rest: nothing older is known
    expect(d.moods[10][1]).toBe(10 * H);
    expect(d.moods[10][0].glad).toBeCloseTo(3);
    expect(d.moods[12][0].glad).toBeCloseTo(1.5);
  });

  it("never throws on a damaged record", () => {
    expect(() => mindDay({ causes: [null] } as never, 0, H, cfg)).not.toThrow();
    expect(() => mindDay(null as never, 0, H, cfg)).not.toThrow();
  });
});
