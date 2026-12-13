// T-831 (ONE MIND part 3): every daemon with words of its own has a nature, its five OCEAN traits, from DAEMONS'
// docs/ocean.csv (the second pass, the user's choice 2026-12-13) by tools/companion_export.py
import { describe, expect, it } from "vitest";
import speciesJson from "../data/species.json" with { type: "json" };

type Row = { name: string; said?: string; nature?: Record<string, number> };
const species = speciesJson as unknown as Record<string, Row>;

describe("a species' nature", () => {
  it("is five whole numbers -10..10 for every daemon that speaks", () => {
    const speaking = Object.entries(species).filter(([, r]) => r.said);
    expect(speaking.length).toBe(399);
    for (const [id, r] of speaking) {
      expect(Object.keys(r.nature ?? {}).sort(), id).toEqual(["A", "C", "E", "N", "O"]);
      for (const v of Object.values(r.nature!)) expect(Number.isInteger(v) && v >= -10 && v <= 10, `${id} ${v}`).toBe(true);
    }
  });

  it("is the table's", () => {
    expect(species["1"].nature).toEqual({ O: 6, C: 0, E: 0, A: 3, N: 2 });
  });

  it("is not given to a placeholder", () => {
    for (const r of Object.values(species)) if (!r.said) expect(r.nature, r.name).toBeUndefined();
  });
});
