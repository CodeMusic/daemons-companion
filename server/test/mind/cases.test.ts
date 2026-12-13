// T-831: ONE MIND's shared cases, the file every port must pass (the game's C port reads cases.json too, in part 4)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, TICK, mindNew, mindPack, mindPush, mindRead, mindSettle, mindUnpack, type MindConfig, type MindEvent, type Nature } from "../../src/psyche/mind/index.js";

type Step = { at: number; event?: MindEvent; expect?: Record<string, unknown>; roundTrip?: boolean };
type Case = { name: string; species: Nature; start?: number; config?: Partial<MindConfig>; full?: boolean; steps: Step[] };
type Pack = { name: string; species: Nature; steps: Step[]; at: number; tick: number; keep: { beautyTop: 0 | 1; fillerBit0: 0 | 1 }; packed: unknown };
const { cases, packs } = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as { cases: Case[]; packs: Pack[] };
const at = (o: unknown, path: string): unknown => path.split(".").reduce<any>((x, k) => (x == null ? undefined : x[k]), o);

describe("ONE MIND's shared cases (T-831)", () => {
  it("has a case for each thing the plan names", () => expect(cases.length).toBeGreaterThanOrEqual(12));
  for (const c of cases) {
    it(c.name, () => {
      const cfg = { ...DEFAULT_CONFIG, ...c.config };
      let mind = mindNew(c.species, c.start ?? 0);
      for (const [i, s] of c.steps.entries()) {
        mind = mindSettle(mind, s.at, cfg);
        if (s.event) mind = mindPush(mind, s.event, s.at, cfg);
        if (s.roundTrip) mind = mindUnpack(mindPack(mind, s.at, Math.floor(s.at / TICK), cfg, { beautyTop: 0, fillerBit0: 0 }), c.species, Math.floor(s.at / TICK), s.at, cfg);
        const state = mindRead(mind, s.at, cfg);
        for (const [path, want] of Object.entries(s.expect ?? {})) {
          const got = at(state, path);
          if (typeof want === "number") expect(got, `${c.name}, step ${i}: ${path}`).toBeCloseTo(want, 2);
          else expect(got, `${c.name}, step ${i}: ${path}`).toEqual(want);
        }
      }
    });
  }

  // T-849: the record's bytes, the same in every port (the game's C port matches these byte for byte)
  for (const v of packs) {
    it(`packs: ${v.name}`, () => {
      let mind = mindNew(v.species, v.steps[0]?.at ?? 0);
      for (const s of v.steps) { mind = mindSettle(mind, s.at, DEFAULT_CONFIG); if (s.event) mind = mindPush(mind, s.event, s.at, DEFAULT_CONFIG); }
      expect(mindPack(mind, v.at, v.tick, DEFAULT_CONFIG, v.keep)).toEqual(v.packed);
    });
  }
});
