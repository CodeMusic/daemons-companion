// THE DIALECT: how daemons talk, lightly (psyche/dialect.ts; DAEMONS spec 2026-12-14-daemon-dialect-design.md).
import { describe, expect, it } from "vitest";
import { AXES, type Mood, type Nature } from "../src/psyche/mind/types.js";
import { ACCENTS, SHARED_WORDS, dialectCount, dialectWords, overdone } from "../src/psyche/dialect.js";
import { TYPE_VOICE } from "../src/psyche/voices.js";

const N = (p: Partial<Nature>): Nature => ({ O: 0, C: 0, E: 0, A: 0, N: 0, ...p });
const mood = (p: Partial<Mood> = {}): Mood => Object.fromEntries(AXES.map((a) => [a, p[a] ?? 0])) as Mood;

describe("the dialect", () => {
  it("has the twelve shared words Chris chose to start from, and an accent for every type a daemon's voice knows", () => {
    expect(SHARED_WORDS).toHaveLength(12);
    expect(Object.keys(ACCENTS).sort()).toEqual(Object.keys(TYPE_VOICE).sort());
  });

  it("off the clock: the shared words, the accent from its first type with a touch of its second, and its cadence", () => {
    const w = dialectWords({ nature: N({ E: 7, O: 5 }), types: ["FLOW", "FROZEN"], mood: mood({ glad: 8 }) });
    expect(w).toMatch(/at most one/);
    expect(w).toContain("a fold");
    expect(w).toContain("currents and water, with a touch of stillness");
    expect(w).toMatch(/run on a little/);
    expect(w).toMatch(/quick and bright/);
  });

  it("on the clock: quieter, no word list, exact, and no mood in the cadence", () => {
    const w = dialectWords({ nature: N({ N: 8 }), types: ["LOGIC"], mood: mood({ sad: 9 }), side: "work" });
    expect(w).toMatch(/At work it is quieter/);
    expect(w).not.toContain("a fold");
    expect(w).toMatch(/exactly/);
    expect(w).not.toMatch(/hedge|slow and quiet/);
  });

  it("a type it does not know, or none, leaves out the accent; it never writes the word it is mistaken for", () => {
    const w = dialectWords({ nature: N({}), types: ["NOPE"] });
    expect(w).not.toMatch(/comes from/);
    expect(w.toLowerCase()).not.toContain("demon");
  });

  it("counts the shared words, never everyday English: one is light, two in a short line is overdone", () => {
    expect(dialectCount("Good fold last night. We're warm now.")).toBe(2);
    expect(dialectCount("I woke early and hummed, a human at heart.")).toBe(0);
    expect(overdone("Long current today. Folded early.")).toBe(false);
    expect(overdone("Good fold. We're warm now.")).toBe(true);
    expect(overdone(`Good fold. We're warm now. ${"x".repeat(300)}`)).toBe(false);
    expect(overdone(`Good fold. We're warm now. ${"x".repeat(300)}`, "work")).toBe(true);
  });
});
