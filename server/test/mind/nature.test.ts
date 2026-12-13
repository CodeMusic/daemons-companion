// T-831: a daemon's nature, its base mood, and how it bends a push
import { describe, expect, it } from "vitest";
import { baseMood, bend, natureOf } from "../../src/psyche/mind/nature.js";
import { mindNormalize } from "../../src/psyche/mind/curve.js";
import { AXES, type Mood, type Nature } from "../../src/psyche/mind/types.js";

const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const zm = Object.fromEntries(AXES.map((a) => [a, 0])) as Mood;

describe("nature (T-831)", () => {
  it("is species plus drift, clamped", () => {
    const m = mindNormalize({ species: { ...zero, N: 9 }, drift: { ...zero, N: 3, O: -2 } }, 0, zm);
    expect(natureOf(m)).toEqual({ O: -2, C: 0, E: 0, A: 0, N: 10 });
  });

  it("works out the base mood as the Tiiny does, a third of a trait, rounded half away from zero", () => {
    expect(baseMood({ O: 6, C: 0, E: -3, A: 4, N: 5 })).toEqual(
      { glad: -2, mad: 0, sad: 0, afraid: 2, companionship: 1, belonging: 0, engagement: 2, excitement: -1 });
  });

  it("raises belonging's resting value by its bond, and only that", () => {
    expect(baseMood(zero, 10).belonging).toBe(5);
    expect(baseMood(zero, 3)).toEqual({ ...zm, belonging: 2 });
  });

  it("makes an unpleasant push harder for a neurotic daemon, and leaves a pleasant one alone", () => {
    expect(bend({ sad: 2 }, { ...zero, N: 10 }, false, 3).sad).toBe(3);
    expect(bend({ glad: 2 }, { ...zero, N: 10 }, false, 3).glad).toBe(2);
    expect(bend({ glad: -2 }, { ...zero, N: -10 }, false, 3).glad).toBe(-1);
  });

  it("multiplies the factors together: mad up is softened by agreeableness", () => {
    expect(bend({ mad: 2 }, { ...zero, N: 10, A: 10 }, false, 3).mad).toBeCloseTo(2 * 1.5 * 0.75);
  });

  it("bends companionship by extraversion either way, and novel engagement by openness", () => {
    expect(bend({ companionship: 2 }, { ...zero, E: 10 }, false, 3).companionship).toBe(2.5);
    expect(bend({ engagement: 2 }, { ...zero, O: 10 }, false, 3).engagement).toBe(2);
    expect(bend({ engagement: 2 }, { ...zero, O: 10 }, true, 3).engagement).toBe(2.5);
  });

  it("clamps before it bends, and drops junk and zeros", () => {
    expect(bend({ sad: 99, nope: 1, glad: NaN, mad: "3", afraid: 0 } as never, zero, false, 3)).toEqual({ sad: 3 });
    expect(bend(null as never, zero, false, 3)).toEqual({});
  });
});
