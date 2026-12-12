// T-831: ONE MIND's core -- its orders and its config (DAEMONS docs/superpowers/specs/2026-12-09-one-mind-design.md)
import { describe, expect, it } from "vitest";
import { AXES, DEFAULT_CONFIG, TRAITS } from "../../src/psyche/mind/index.js";

describe("ONE MIND's types (T-831)", () => {
  it("keeps the axes and traits in the one order every platform packs them in", () => {
    expect(AXES).toEqual(["glad", "mad", "sad", "afraid", "companionship", "belonging", "engagement", "excitement"]);
    expect(TRAITS).toEqual(["O", "C", "E", "A", "N"]);
  });

  it("has the spec's numbers as its defaults", () => {
    expect(DEFAULT_CONFIG).toEqual({
      returnHours: 4, eventMost: 3, ruminate: true, maxRounds: 3, thoughtAt: 6, thoughtEndWithin: 2, drift: true,
      driftAt: 8, driftHours: 6, driftDays: 3, driftEvery: 1, driftMost: 4, healDays: 14, restlessAfterH: 2,
      restlessPerH: 1.2, restlessDragAt: 6, restlessDragPerH: 1, causesKept: 3, blendAt: 4,
    });
  });
});
