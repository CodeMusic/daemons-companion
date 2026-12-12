// T-831: RESTLESS, the drive, and the engagement it drags down
import { describe, expect, it } from "vitest";
import { engagementDrag, moodValue, restlessAt } from "../../src/psyche/mind/restless.js";
import { mindNew, mindPush } from "../../src/psyche/mind/push.js";
import { HOUR } from "../../src/psyche/mind/curve.js";
import { DEFAULT_CONFIG as cfg, type Nature } from "../../src/psyche/mind/types.js";

const H = HOUR;
const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };

describe("RESTLESS (T-831)", () => {
  it("builds after two hours with nothing done together, 1.2 an hour, to 10", () => {
    const m = mindNew(zero, 0);
    expect(restlessAt(m, 2 * H, cfg)).toBe(0);
    expect(restlessAt(m, 3 * H, cfg)).toBeCloseTo(1.2);
    expect(restlessAt(m, 12 * H, cfg)).toBe(10);
  });

  it("builds faster in an outgoing, loose daemon", () => {
    expect(restlessAt(mindNew({ ...zero, E: 10, C: -10 }, 0), 3 * H, cfg)).toBeCloseTo(1.8);
  });

  it("drags engagement down an hour at a time once it has passed 6", () => {
    const m = mindNew(zero, 0);
    expect(restlessAt(m, 9 * H, cfg)).toBeCloseTo(8.4);
    expect(engagementDrag(m, 7 * H, cfg)).toBeCloseTo(0);
    expect(engagementDrag(m, 9 * H, cfg)).toBeCloseTo(2);
    expect(moodValue(m, "engagement", 9 * H, cfg)).toBeCloseTo(-2);
    expect(moodValue(m, "glad", 9 * H, cfg)).toBe(0);
  });

  it("goes back to nothing the moment something is done together", () => {
    const m = mindPush(mindNew(zero, 0), { kind: "feed", at: 9 * H }, 9 * H, cfg);
    expect(restlessAt(m, 9 * H, cfg)).toBe(0);
    expect(engagementDrag(m, 9 * H, cfg)).toBe(0);
  });
});
