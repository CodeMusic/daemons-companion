// T-831: events in -- one PUSHES table for every platform, causes and the thought
import { describe, expect, it } from "vitest";
import { PUSHES } from "../../src/psyche/mind/pushes.js";
import { mindNew, mindPush } from "../../src/psyche/mind/push.js";
import { HOUR, valueAt } from "../../src/psyche/mind/curve.js";
import { baseOf } from "../../src/psyche/mind/nature.js";
import { DEFAULT_CONFIG as cfg, type Axis, type Mind, type MindEvent, type Nature } from "../../src/psyche/mind/types.js";

const H = HOUR, T = 4 * H;
const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const read = (m: Mind, a: Axis, now: number) => valueAt(m, a, baseOf(m), now, T);
const push = (m: Mind, e: Partial<MindEvent> & { kind: string }, now = e.at ?? 0) => mindPush(m, { at: now, ...e }, now, cfg);

describe("PUSHES (T-831)", () => {
  it("rescales the game's and the companion's pushes by a tenth, CALM turned to afraid; the game's moments re-mapped (T-849)", () => {
    expect(PUSHES.hof.shifts).toEqual({ glad: 2, belonging: 3 });
    expect(PUSHES.won.shifts).toEqual({ glad: 1, engagement: 1 });
    expect(PUSHES["new-map"].novel).toBe(true);
    expect(PUSHES.lost.shifts.afraid).toBe(1);
    expect(PUSHES["item:ITEM_FULL_RESTORE"].shifts).toEqual({ glad: 0.7, afraid: -0.4 });
    expect(PUSHES.step.shifts).toEqual({ glad: 1.5 });
    expect(PUSHES.sleep.shifts.afraid).toBe(-2);
  });

  it("marks the traumas, and what is done together", () => {
    for (const k of ["released", "remnant-unveiled", "traded", "whiteout-fainted", "abandoned"]) expect(PUSHES[k].trauma).toBe(true);
    expect(PUSHES.chat.shifts).toEqual({});
    expect(PUSHES.feed.together).toBe(true);
    expect(PUSHES.lost.together).toBeFalsy();
  });
});

describe("mindPush (T-831)", () => {
  it("starts a new mind at its base", () => {
    const m = mindNew({ ...zero, N: 6 }, 500);
    expect(m.m.afraid).toEqual({ v: 2, at: 500 });
    expect(m.together).toBe(500);
    expect(m.drift).toEqual(zero);
  });

  it("pushes a kind's row, which fades on the line", () => {
    const m = push(mindNew(zero, 0), { kind: "won", at: 0 });
    expect(read(m, "glad", 0)).toBeCloseTo(1);
    expect(read(m, "glad", 2 * H)).toBeCloseTo(0.5);
  });

  it("clamps a model's junk", () => {
    const m = push(mindNew(zero, 0), { kind: "chat", shifts: { sad: 99, glad: NaN, nope: 4 } as never });
    expect(read(m, "sad", 0)).toBe(3);
    expect(read(m, "glad", 0)).toBe(0);
  });

  it("applies a late event with the fade it would have had", () => {
    const m = mindPush(mindNew(zero, 0), { kind: "chat", shifts: { sad: 2 }, at: 0 }, 2 * H, cfg);
    expect(read(m, "sad", 2 * H)).toBeCloseTo(1);
  });

  it("a night eases the thought by its rounds, and ends it with none left (the dreams plan, call A)", () => {
    let m = mindNew({ ...zero, N: 10 }, 0);
    m = push(m, { kind: "chat", shifts: { sad: 3 }, why: "left" });
    m = push(m, { kind: "chat", shifts: { sad: 3 }, why: "left" });
    const eased = push(m, { kind: "dreamt", shifts: {}, eases: 1 }, H);
    expect(eased.thought).toMatchObject({ axis: "sad", why: "left", rounds: 2, since: m.thought!.since });
    const ended = push(m, { kind: "dreamt", shifts: {}, eases: 3 }, H);
    expect(ended.thought).toBeNull();
    expect(read(ended, "sad", H)).toBeGreaterThanOrEqual(9);
    const none = push(mindNew(zero, 0), { kind: "dreamt", shifts: {}, eases: 1 }, H);
    expect(none.thought).toBeNull();
  });

  it("ruminates on a strong mood with a cause, and lets go when it is talked through", () => {
    let m = mindNew({ ...zero, N: 10 }, 0);
    m = push(m, { kind: "chat", shifts: { sad: 3 }, why: "left" });
    m = push(m, { kind: "chat", shifts: { sad: 3 }, why: "left" });
    expect(read(m, "sad", 0)).toBeGreaterThanOrEqual(9);
    expect(m.thought).toMatchObject({ axis: "sad", why: "left", rounds: 3 });
    expect(read(m, "sad", 11 * H)).toBeGreaterThanOrEqual(9);
    m = push(m, { kind: "chat", shifts: {}, resolved: true }, H);
    expect(m.thought).toBeNull();
  });

  it("keeps the three strongest causes, the strongest now first", () => {
    let m = mindNew(zero, 0);
    m = push(m, { kind: "chat", shifts: { glad: 1 }, why: "a" }, 0);
    m = push(m, { kind: "chat", shifts: { sad: 3 }, why: "b" }, H);
    m = push(m, { kind: "chat", shifts: { mad: 2 }, why: "c" }, H);
    m = push(m, { kind: "chat", shifts: { afraid: 1.5 }, why: "d" }, H);
    m = push(m, { kind: "chat", shifts: { glad: 0.5 }, why: "e" }, H); // under 1: never a cause
    expect(m.causes.map((c) => c.why)).toEqual(["b", "c", "d"]);
  });

  it("sets together from what is done together, and an unknown kind moves nothing", () => {
    let m = push(mindNew(zero, 0), { kind: "feed" }, 3 * H);
    expect(m.together).toBe(3 * H);
    m = push(m, { kind: "nope" }, 4 * H);
    expect(read(m, "glad", 4 * H)).toBeCloseTo(read(push(mindNew(zero, 0), { kind: "feed" }, 3 * H), "glad", 4 * H));
  });

  it("does not change the mind it is given", () => {
    const m = mindNew(zero, 0), copy = JSON.stringify(m);
    push(m, { kind: "won" });
    expect(JSON.stringify(m)).toBe(copy);
  });
});
