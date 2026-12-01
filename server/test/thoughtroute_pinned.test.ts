// C-518 night 6: the house's router, pinned as it was before it moved behind THE BRAIN's relay (signal.ts), so the move
// changes nothing a write-up or THE MIND AT WORK can see. Written against the router as it stood, then kept.
import { beforeEach, describe, expect, it } from "vitest";
import { choose, forgetHistory, record, speedOf, think, type Mind } from "../src/machine/thoughtroute.js";

const mind = (name: string, power: number, answer: string | Error, ms = 0): Mind =>
  ({ name, power, ask: () => new Promise((ok, no) => setTimeout(() => (answer instanceof Error ? no(answer) : ok(answer)), ms)) });
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
beforeEach(() => forgetHistory());

describe("the router, pinned (C-518 night 6)", () => {
  it("hedged: a first that fails before the hedge leaves the second to be asked next, alone", async () => {
    const tried: string[] = [];
    const r = await think([mind("a", 9, new Error("down"), 5), mind("b", 5, "from b", 5), mind("c", 1, "from c")],
                          { hedgeMs: 50, tried: (n) => tried.push(n) });
    expect(r).toEqual({ text: "from b", by: "b" });
    expect(tried).toEqual(["a", "b"]);
  });

  it("hedged: a second that fails first does not end the race; the first still wins", async () => {
    const fell: string[] = [];
    const r = await think([mind("slow", 9, "late", 80), mind("bad", 5, new Error("no"), 30)],
                          { hedgeMs: 10, fell: (n) => fell.push(n) });
    expect(r.by).toBe("slow");
    expect(fell).toEqual(["bad"]);
  });

  it("hedged: a first that fails after the hedge waits for the second, already asked, and keeps its answer (C-647)", async () => {
    const tried: string[] = [];
    const r = await think([mind("a", 9, new Error("down"), 40), mind("b", 5, "from b", 120), mind("c", 1, "from c", 5)],
                          { hedgeMs: 10, tried: (n) => tried.push(n) });
    expect(r).toEqual({ text: "from b", by: "b" });   // b was working; c is never asked
    expect(tried).toEqual(["a", "b"]);
    expect(speedOf("b")).not.toBeNull();
    // with no third, the second's answer still comes
    expect(await think([mind("a", 9, new Error("down"), 40), mind("b", 5, "from b", 120)], { hedgeMs: 10 }))
      .toEqual({ text: "from b", by: "b" });
  });

  it("hedged: only when the second fails too, after the first, is the next asked (C-647)", async () => {
    const tried: string[] = [], fell: string[] = [];
    const r = await think([mind("a", 9, new Error("down"), 40), mind("b", 5, new Error("also down"), 80), mind("c", 1, "from c", 5)],
                          { hedgeMs: 10, tried: (n) => tried.push(n), fell: (n) => fell.push(n) });
    expect(r).toEqual({ text: "from c", by: "c" });
    expect(tried).toEqual(["a", "b", "c"]);
    expect(fell).toEqual(["a", "b"]);
    await expect(think([mind("a", 9, new Error("down"), 40), mind("b", 5, new Error("also down"), 80)], { hedgeMs: 10 }))
      .rejects.toThrow("also down");                  // the last failure is what is thrown
    await wait(10);
  });

  it("hands each failure's own error to fell, so THE MIND AT WORK can say why", async () => {
    const said: string[] = [];
    await think([mind("a", 9, new Error("the Tiiny is asleep")), mind("b", 5, "ok")],
                { fell: (_n, e) => said.push((e as Error).message) });
    expect(said).toEqual(["the Tiiny is asleep"]);
    await expect(think([mind("a", 9, "  ")])).rejects.toThrow("no words came");
  });

  it("stops before the next mind is asked", async () => {
    let n = 0;
    await expect(think([mind("a", 9, new Error("down")), mind("b", 5, "ok")], { stopped: () => n++ > 0 })).rejects.toThrow("stopped");
    await expect(think([])).rejects.toThrow("no mind answered");
  });

  it("choose breaks a tie in worth by the order the minds came in, not by their score", () => {
    record("fast-strong", true, 10_000); record("weak", true);
    const A = mind("fast-strong", 10, "a"), B = mind("weak", 5, "b");
    expect(choose([B, A], () => 0, { size: 100, quick: true }).map((m) => m.name)).toEqual(["weak", "fast-strong"]);
    expect(choose([A, B], () => 0, { size: 100, quick: true }).map((m) => m.name)).toEqual(["fast-strong", "weak"]);
  });
});
