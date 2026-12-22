// T-831 (DAEMONS docs/superpowers/specs/2026-12-22-shared-nature-words-design.md): one set of personality words.
import { describe, expect, it } from "vitest";
import { NATURE_WORDS, natureSaid, TRAITS, type Nature } from "../../src/psyche/mind/index.js";
import { maskWords } from "../../src/psyche/mask.js";

const N = (o: Partial<Nature>): Nature => ({ O: 0, C: 0, E: 0, A: 0, N: 0, ...o });
const said = (o: Partial<Nature>) => natureSaid(N(o)).map((x) => `${x.very ? "very " : ""}${x.word}`);

describe("nature in words", () => {
  it("has a word and a phrase for both ends of every trait", () => {
    for (const t of TRAITS) for (const end of ["high", "low"] as const) {
      expect(NATURE_WORDS[t][end].word).toMatch(/^[a-z]+$/);
      expect(NATURE_WORDS[t][end].phrase).toMatch(/^[a-z]/);
    }
  });
  it("never uses one end's word for another", () => {
    const ends = TRAITS.flatMap((t) => (["high", "low"] as const).map((e) => ({ at: `${t} ${e}`, ...NATURE_WORDS[t][e] })));
    for (const a of ends) for (const b of ends) if (a.at !== b.at)
      expect(`${b.word} ${b.phrase}`.split(/[^a-z]+/), `${a.word} (${a.at}) in ${b.at}`).not.toContain(a.word);
  });
  it("says a trait from 3, and very from 7, unrounded", () => {
    expect(said({ O: 2, C: 2.5, E: -2.9 })).toEqual([]);
    expect(said({ O: 3, C: -3, E: 6.9 })).toEqual(["curious", "impulsive", "outgoing"]);
    expect(said({ A: 7, N: -7 })).toEqual(["very warm", "very steady"]);
  });
  it("says nothing of junk", () => {
    expect(natureSaid(null)).toEqual([]);
    expect(natureSaid({ O: NaN })).toEqual([]);
  });
  it("is what THE MASK is worn in: an outgoing daemon is not called warm for it", () => {
    const w = maskWords(N({ E: 5, A: -8 }));   // A is worn at 1: silent
    expect(w).toContain("outgoing and talkative");
    expect(w).not.toMatch(/\bwarm\b/);
  });
});
