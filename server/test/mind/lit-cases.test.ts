// T-831: MEMORY-LIT FEELINGS' shared cases, the file every copy of lit/ must pass (the Tiiny runs it on its copy)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, litFold, litPush, litRead, memoryNew, mindNew, mindSettle, type LitEvent, type LitWho, type Memory, type Nature } from "../../src/psyche/mind/index.js";

type Step = { at: number; event?: LitEvent; fold?: true; expect?: Record<string, unknown> };
type Case = { name: string; species: Nature; who: LitWho; start: number; steps: Step[] };
const { cases } = JSON.parse(readFileSync(new URL("./lit-cases.json", import.meta.url), "utf8")) as { cases: Case[] };
const at = (o: unknown, path: string): unknown => path.split(".").reduce<any>((x, k) => (x == null ? undefined : x[k]), o);

describe("MEMORY-LIT FEELINGS' shared cases (T-831)", () => {
  it("has a case for each thing the plan names", () => expect(cases.length).toBeGreaterThanOrEqual(8));
  for (const c of cases) {
    it(c.name, () => {
      let mind = mindNew(c.species, c.start), memory: Memory = memoryNew();
      for (const [i, s] of c.steps.entries()) {
        mind = mindSettle(mind, s.at, DEFAULT_CONFIG);
        if (s.fold) memory = litFold(memory, s.at);
        if (s.event) ({ mind, memory } = litPush(mind, memory, s.event, s.at, c.who));
        const state = { ...litRead(mind, memory, s.at, DEFAULT_CONFIG), memory: { likenesses: memory.likenesses.length, pending: memory.pending.length, traces: memory.traces.length } };
        for (const [path, want] of Object.entries(s.expect ?? {})) {
          const got = at(state, path);
          if (typeof want === "number") expect(got, `${c.name}, step ${i}: ${path}`).toBeCloseTo(want, 2);
          else expect(got, `${c.name}, step ${i}: ${path}`).toEqual(want);
        }
      }
    });
  }
});
