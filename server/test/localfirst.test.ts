// The user, 2026-12-16: local first, the local cloud next, OpenRouter only as a fallback (machine/localfirst.ts).
import { describe, expect, it } from "vitest";
import { ladder, localFirst, type Asker } from "../src/machine/localfirst.js";

const say = (rung: Asker["rung"], name: string, text: string | Error, log: string[] = []): Asker =>
  ({ rung, name, ask: async () => { log.push(name); if (text instanceof Error) throw text; return text; } });
const read = (t: string) => (t.startsWith("OK") ? t : null);

describe("local first", () => {
  it("orders the rungs: the Tiiny, the local cloud, the house, the world last", () => {
    const l = ladder([say("away", "or", ""), say("house", "board", ""), say("local-cloud", "seer", ""), say("tiiny", "tiiny", "")], true);
    expect(l.map((a) => a.name)).toEqual(["tiiny", "seer", "board", "or"]);
  });
  it("never asks the world while a mind at home answers in a way that reads", async () => {
    const log: string[] = [];
    const r = await localFirst([say("away", "or", "OK away", log), say("tiiny", "tiiny", "OK home", log)], read, true);
    expect(r).toMatchObject({ value: "OK home", rung: "tiiny" });
    expect(log).toEqual(["tiiny"]);
  });
  it("passes over a failure and an answer that does not read, then falls back to the world", async () => {
    const log: string[] = [];
    const r = await localFirst([say("tiiny", "tiiny", new Error("asleep"), log), say("house", "board", "muddle", log), say("away", "or", "OK away", log)], read, true);
    expect(r).toMatchObject({ value: "OK away", by: "or", rung: "away" });
    expect(log).toEqual(["tiiny", "board", "or"]);
  });
  it("leaves the world out when the fallback is off, and says why it has nothing", async () => {
    const log: string[] = [];
    const r = await localFirst([say("house", "board", "muddle", log), say("away", "or", "OK away", log)], read, false);
    expect(r).toMatchObject({ error: expect.stringMatching(/could not be read/), tried: ["board"] });
    expect(await localFirst([say("tiiny", "t", new Error("x"))], read, true)).toMatchObject({ error: expect.stringMatching(/No thinker/) });
  });
});
