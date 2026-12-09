// C-360, voices and hearing: a voice and an ear asked through the same router as a write -- the strongest first, the
// next when it has nothing, and one whose last three failed resting behind the others for COOL_MS
import { beforeEach, describe, expect, it } from "vitest";
import { COOL_MS, forgetHistory, MIND_POWER, NOTHING, record, sense, senseOrder, type Organ } from "../src/machine/thoughtroute.js";

const organ = (name: string, power: number, answer: string | null, asked: string[]): Organ<string> =>
  ({ name, power, ask: async () => { asked.push(name); return answer; } });
beforeEach(() => forgetHistory());

describe("a voice and an ear, through the router", () => {
  it("asks the Tiiny first and the house's module only when it has nothing", async () => {
    const asked: string[] = [];
    const tiiny = organ("the Tiiny's ear", MIND_POWER.tiiny, null, asked), module = organ("the house's ear", MIND_POWER.module, "heard", asked);
    expect(await sense("hear", [module, tiiny])).toEqual({ value: "heard", by: "the house's ear" });
    expect(asked).toEqual(["the Tiiny's ear", "the house's ear"]);
  });
  it("rests an organ whose last three failed behind the others, then lets it lead again after COOL_MS", async () => {
    const asked: string[] = [], t0 = 1_000_000;
    let at = t0;
    const tiiny = organ("the Tiiny's voice", MIND_POWER.tiiny, null, asked), module = organ("the house's voice", MIND_POWER.module, "said", asked);
    for (let i = 0; i < 3; i++) await sense("voice", [tiiny, module], { now: () => at });
    expect(asked.filter((n) => n === "the Tiiny's voice")).toHaveLength(3);
    expect(senseOrder("voice", [tiiny, module], () => 0, at).map((o) => o.name)).toEqual(["the house's voice", "the Tiiny's voice"]);
    asked.length = 0;
    expect((await sense("voice", [tiiny, module], { now: () => at }))!.by).toBe("the house's voice");
    expect(asked).toEqual(["the house's voice"]);                    // never waited on
    at = t0 + COOL_MS + 1;
    expect(senseOrder("voice", [tiiny, module], () => 0, at)[0].name).toBe("the Tiiny's voice");
  });
  it("still asks a resting organ when nothing else answers", async () => {
    const asked: string[] = [];
    for (let i = 0; i < 3; i++) record("x", false);                // a write's history is its own: no effect here
    let moduleHears: string | null = "heard";
    const tiiny = organ("the Tiiny's ear", MIND_POWER.tiiny, null, asked);
    const module: Organ<string> = { name: "the house's ear", power: MIND_POWER.module, ask: async () => { asked.push("the house's ear"); return moduleHears; } };
    for (let i = 0; i < 3; i++) await sense("hear", [tiiny, module]);
    asked.length = 0; moduleHears = null;
    expect(await sense("hear", [tiiny, module])).toBeNull();
    expect(asked).toEqual(["the house's ear", "the Tiiny's ear"]);
  });
  it("keeps a voice's history apart from an ear's and from a write's", async () => {
    const asked: string[] = [];
    for (let i = 0; i < 3; i++) await sense("voice", [organ("the Tiiny", MIND_POWER.tiiny, null, asked), organ("m", MIND_POWER.module, "ok", asked)]);
    expect(senseOrder("hear", [organ("m", MIND_POWER.module, "", asked), organ("the Tiiny", MIND_POWER.tiiny, "", asked)]).map((o) => o.name))
      .toEqual(["the Tiiny", "m"]);
  });
  it("counts silence as an answer: three quiet recordings never rest the Tiiny's ear (C-360's review)", async () => {
    const asked: string[] = [];
    const quiet: Organ<string> = { name: "the Tiiny's ear", power: MIND_POWER.tiiny, ask: async () => { asked.push("the Tiiny's ear"); return NOTHING; } };
    const module = organ("the house's ear", MIND_POWER.module, "heard", asked);
    for (let i = 0; i < 3; i++) expect((await sense("hear", [quiet, module]))!.by).toBe("the house's ear");   // nothing heard: the next ear
    expect(senseOrder("hear", [quiet, module]).map((o) => o.name)).toEqual(["the Tiiny's ear", "the house's ear"]);
    asked.length = 0;
    const silentToo: Organ<string> = { name: "the house's ear", power: MIND_POWER.module, ask: async () => NOTHING };
    expect(await sense("hear", [quiet, silentToo])).toBeNull();
    expect(asked).toEqual(["the Tiiny's ear"]);
  });
  it("stops at once when the caller stops it, and does not count it against the organ", async () => {
    let stopped = false;
    const slow: Organ<string> = { name: "the Tiiny's ear", power: MIND_POWER.tiiny, ask: async () => { stopped = true; return null; } };
    const asked: string[] = [];
    expect(await sense("hear", [slow, organ("the house's ear", MIND_POWER.module, "heard", asked)], { stopped: () => stopped })).toBeNull();
    expect(asked).toEqual([]);
    stopped = false;
    for (let i = 0; i < 2; i++) await sense("hear", [slow], { stopped: () => false });
    expect(senseOrder("hear", [slow, organ("the house's ear", MIND_POWER.module, "x", asked)])[0].name).toBe("the Tiiny's ear");   // two failures, not three
  });
});
