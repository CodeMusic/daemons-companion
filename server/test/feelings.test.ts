// T-831: the bridge -- ONE MIND's State read back as the old five (GLAD, MAD, SAD, CALM, RESTLESS), for every reader of
// Feelings not yet moved onto State (voices, the easel, intuition, sleep sounds)
import { describe, expect, it } from "vitest";
import { feelingsOf, derived } from "../src/psyche/feelings.js";
import { DEFAULT_CONFIG, mindNew, mindRead, type Nature, type State } from "../src/psyche/mind/index.js";
import { Store } from "../src/shared/db.js";
import { daemonFeelings, daemonState } from "../src/core.js";

const ZERO: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const T = Date.parse("2026-10-12T12:00:00Z");
const atRest = (n: Partial<Nature> = {}): State => mindRead(mindNew({ ...ZERO, ...n }, T), T, DEFAULT_CONFIG);

describe("the bridge to the old five feelings (T-831)", () => {
  it("reads a mind at rest as nothing felt, answering nothing", () => {
    const f = feelingsOf(atRest(), T);
    expect([f.glad, f.mad, f.sad, f.calm, f.restless]).toEqual([0, 0, 0, 0, 0]);
    expect(f.strongest).toBeNull();
  });

  it("reads AFRAID as CALM's far side: afraid 6 above its base is calm -60", () => {
    const s = atRest();
    expect(feelingsOf({ ...s, mood: { ...s.mood, afraid: 6 } }, T).calm).toBe(-60);
  });

  it("shows only half a gloomy nature's base: at rest it is neither glad nor sad", () => {
    const s = atRest({ N: 9 });
    expect(s.base.glad).toBeLessThan(0);
    const f = feelingsOf(s, T);
    expect(f.glad).toBe(0);
    expect(f.sad).toBe(0);
  });

  it("maps a cause on a new mood to the old feeling it leans on, and afraid to calm, negated", () => {
    const s = atRest();
    const lonely = feelingsOf({ ...s, strongest: { kind: "alone", why: "", at: T, axis: "companionship", size: -2 } }, T);
    expect(lonely.strongest).toMatchObject({ kind: "alone", axis: "sad", now: 20, at: new Date(T).toISOString() });
    const scared = feelingsOf({ ...s, strongest: { kind: "lost", why: "", at: T - 2 * 3600000, axis: "afraid", size: 1 } }, T);
    expect(scared.strongest).toMatchObject({ axis: "calm", now: -5 });   // half its push left, after half the return
  });

  it("is glad on the hub an hour after a meal, and knows the meal is why", () => {
    const store = new Store(":memory:"), now = new Date("2026-10-12T12:00:00Z");
    store.logInteraction("feed", null, new Date(now.getTime() - 3600000));
    const f = daemonFeelings(store, now);
    expect(f.glad).toBeGreaterThan(0);
    expect(f.strongest?.kind).toBe("feed");
    expect(daemonState(store, now).strongest?.kind).toBe("feed");
  });

  it("reads a species' nature when it is given one", () => {
    const store = new Store(":memory:"), now = new Date("2026-10-12T12:00:00Z");
    expect(daemonState(store, now, null, 1).nature).toMatchObject({ O: 6, A: 3 });
    expect(daemonState(store, now).nature).toEqual(ZERO);
  });

  it("still tells the clock's own events (the feed's, re-exported)", () => {
    const at = (h: number, kind: string) => ({ at: new Date(2026, 9, 12, h).toISOString(), kind });
    expect(derived([at(8, "water")], new Date(2026, 9, 12, 15)).some((e) => e.kind === "missed-meal")).toBe(true);
  });
});
