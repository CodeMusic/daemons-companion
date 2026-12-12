// T-831: the compact mind -- 47 bits in the contest bytes, 30 beside them (the spec's "Full and compact")
import { describe, expect, it } from "vitest";
import { fromFeelings, mindPack, mindUnpack, TICK } from "../../src/psyche/mind/pack.js";
import { mindNew, mindPush } from "../../src/psyche/mind/push.js";
import { mindRead } from "../../src/psyche/mind/read.js";
import { AXES, DEFAULT_CONFIG as cfg, type Mind, type Nature } from "../../src/psyche/mind/types.js";

const H = 3_600_000;
const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const species: Nature = { O: 3, C: -2, E: 1, A: 0, N: 5 };
const NOW = 1000 * TICK; // the game's tick 1000
const full = (): Mind => {
  const m = mindNew(species, 0);
  const values = [7, -3, 10, -10, 4, -6, 1, 9];
  return {
    ...m, drift: { O: 4, C: -4, E: 0, A: 2, N: -1 },
    m: Object.fromEntries(AXES.map((a, i) => [a, { v: values[i], at: NOW }])) as Mind["m"],
    thought: { axis: "sad", why: "lost", rounds: 2, since: NOW }, together: NOW - 30 * 60_000,
  };
};
const keep = { beautyTop: 0 as 0 | 1, fillerBit0: 0 as 0 | 1 };

describe("the compact mind (T-831)", () => {
  it("keeps every whole value through a pack and an unpack", () => {
    const p = mindPack(full(), NOW, 1000, cfg, keep);
    const m = mindUnpack(p, species, 1000, NOW, cfg);
    for (const [i, a] of AXES.entries()) expect(m.m[a].v).toBe([7, -3, 10, -10, 4, -6, 1, 9][i]);
    expect(m.drift).toEqual({ O: 4, C: -4, E: 0, A: 2, N: -1 });
    expect(m.thought).toMatchObject({ axis: "sad", why: "", rounds: 2 });
    expect(m.together).toBe(NOW - 3 * TICK);
  });

  it("leaves the game's own bits alone: BEAUTY's top bit and the filler's first", () => {
    const p = mindPack(full(), NOW, 1000, cfg, { beautyTop: 1, fillerBit0: 1 });
    expect(p.contest[1] & 0x80).toBe(0x80);
    expect(p.filler & 1).toBe(1);
    expect(mindUnpack(p, species, 1000, NOW, cfg).m.sad.v).toBe(10);
  });

  it("fits every field it writes", () => {
    const p = mindPack(full(), NOW, 1000, cfg, keep);
    expect(p.contest).toHaveLength(6);
    for (const b of p.contest) { expect(b).toBeGreaterThanOrEqual(0); expect(b).toBeLessThanOrEqual(255); }
    expect(p.filler).toBeLessThan(65536);
    expect(p.ribbons).toBeLessThan(32768);
  });

  it("fades from its stamp: unpacked two hours later, a mood is halfway home", () => {
    const m = mindPush(mindNew(zero, 0), { kind: "chat", shifts: { glad: 3 }, at: NOW }, NOW, cfg);
    const back = mindUnpack(mindPack(m, NOW, 1000, cfg, keep), zero, 1012, NOW + 2 * H, cfg);
    expect(mindRead(back, NOW + 2 * H, cfg).mood.glad).toBeCloseTo(1.5);
  });

  it("reads at base when the caller knows the stamp has wrapped (14 days and an hour, Review Focus 4)", () => {
    const p = mindPack(full(), NOW, 1000, cfg, keep);
    const later = NOW + 2048 * TICK + H;
    const m = mindUnpack(p, species, 1000 + 2048 + 6, later, cfg, { atLeastTicks: 2048 });
    const s = mindRead(m, later, cfg);
    expect({ ...s.mood, engagement: 0 }).toEqual({ ...s.base, engagement: 0 });
    expect(s.restless).toBe(10); // a fortnight with nothing done together: RESTLESS has dragged engagement down
  });

  it("reads a daemon from before ONE MIND by its old four values, faded by their own stamp", () => {
    // GLAD 55, MAD 0 (BEAUTY kept), SAD 15, CALM -100, stamped at the game's tick 1000
    const legacy = { contest: [55, 0x80, 15, 0x9c, 1000 & 0xff, 1000 >> 8], filler: 0, ribbons: 0, flags: 1 };
    const m = mindUnpack(legacy, zero, 1000, NOW, cfg);
    expect(m.m.glad.v).toBe(6);
    expect(m.m.sad.v).toBe(2);
    expect(m.m.afraid.v).toBe(10);
    const later = mindUnpack(legacy, zero, 1018, NOW, cfg); // three hours on: half
    expect(later.m.glad.v).toBe(3);
  });

  it("stamps with the caller's tick, not the epoch's: a pack at tick 77 is fresh at tick 77", () => {
    const m = mindPush(mindNew(zero, 0), { kind: "chat", shifts: { glad: 3 }, at: NOW }, NOW, cfg);
    const back = mindUnpack(mindPack(m, NOW, 77, cfg, keep), zero, 77, NOW, cfg);
    expect(back.m.glad.v).toBe(3);
  });

  it("keeps its format bit out of the ribbons: a daemon traded in with a TOUGH rank is not read as ONE MIND's", () => {
    const m = mindUnpack({ contest: [200, 100, 50, 30, 0, 0], filler: 0, ribbons: 1 << 12 }, zero, 0, 0, cfg);
    expect(m.drift).toEqual(zero);
    expect(m.m.mad.v).toBe(0);
    const p = mindPack(full(), NOW, 1000, cfg, keep);
    expect(p.filler & 2).toBe(2); // the format bit: filler bit 1
  });

  it("reads old values only when the game marked them its own (INIT), and not from the other clock", () => {
    const feebas = mindUnpack({ contest: [0, 170, 0, 0, 0, 0], filler: 0, ribbons: 0 }, zero, 0, 0, cfg);
    expect(feebas.m.mad.v).toBe(0);
    const legacy = { contest: [55, 0, 0, 0, 1000 & 0xff, 1000 >> 8], filler: 0, ribbons: 0, flags: 1 | 2 };
    expect(mindUnpack(legacy, zero, 1000, NOW, cfg, { clock: 0 }).m.glad.v).toBe(0);
    expect(mindUnpack(legacy, zero, 1000, NOW, cfg, { clock: 1 }).m.glad.v).toBe(6);
  });

  it("turns the old four values into the new moods", () => {
    expect(fromFeelings({ glad: 55, mad: 0, sad: 15, calm: -100 })).toEqual({ glad: 6, mad: 0, sad: 2, afraid: 10 });
  });
});
