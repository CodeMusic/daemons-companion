import { describe, expect, it } from "vitest";
import { perspectiveOf, perspectiveWrite, setPerspective, twoWays } from "../src/machine/perspective.js";
import { Store } from "../src/shared/db.js";

// C-588: PERSPECTIVE THINKING -- a task told in order, all at once and whole when on; plainly when off
describe("PERSPECTIVE THINKING (C-588)", () => {
  it("keeps one household setting: the group and each task, all on to begin with", () => {
    const store = new Store(":memory:");
    expect(perspectiveOf(store)).toMatchObject({ tasks: true, dreaming: true, memory: true });
    setPerspective(store, { memory: false, nonsense: true, dreaming: "no" });
    const p = perspectiveOf(store);
    expect(p.memory).toBe(false);
    expect(p.dreaming).toBe(true);                               // not a boolean: ignored
    expect("nonsense" in p).toBe(false);
    expect(twoWays(p, "signs")).toBe(true);
    setPerspective(store, { tasks: false });
    expect(twoWays(perspectiveOf(store), "signs")).toBe(false);  // the group off: every task plainly
  });

  it("asks twice and then whole when on, once when off, and never comes back worse than plain", async () => {
    const asked: string[] = [];
    const write = async (system: string) => { asked.push(system); return system.includes("IN ORDER:") ? "whole" : system.endsWith("asked for.") ? "a telling" : "plain"; };
    expect(await perspectiveWrite(write, false)("S", "U")).toBe("plain");
    expect(asked).toHaveLength(1);
    asked.length = 0;
    expect(await perspectiveWrite(write, true)("S", "U")).toBe("whole");
    expect(asked).toHaveLength(3);
    expect(asked.join("\n")).not.toMatch(/left|right brain/i);
    const flaky = async (system: string) => (system.includes("IN ORDER:") ? null : "a telling");
    expect(await perspectiveWrite(flaky, true)("S", "U")).toBe("a telling");   // the whole did not come: the in-order one
    const parts: string[] = [];
    await perspectiveWrite(write, true, (t) => { parts.push(t); return write; })("S", "U");
    expect(parts).toEqual(["told in order", "told all at once", "the two made whole"]);
  });
});
