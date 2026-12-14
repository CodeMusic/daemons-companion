// T-831: the dreams plan, Task 5 -- what a dream leaves behind: its signature, and over many nights a motif
import { describe, expect, it } from "vitest";
import { motifOf, signatureOf } from "../src/psyche/dreamprint.js";
import { factsFrom, personaOf, type PersonaFacts } from "../src/psyche/personaof.js";
import type { Dream } from "../src/damagotchi/dreams.js";

const dream = (id: number, signs: string[], more: Partial<Dream> = {}): Dream => ({
  id, from: `2026-12-0${id}T23:00:00Z`, to: `2026-12-${String(id + 1).padStart(2, "0")}T07:00:00Z`, hours: 8, stirs: 0, tucked: false,
  at: `2026-12-${String(id + 1).padStart(2, "0")}T07:00:00Z`, quality: "vivid", text: "I dreamt.", by: "words", nickname: "PING", species: 1,
  personality: 7, device: "x",
  ...(signs.length ? { signs: { signs: signs.map((s) => ({ sign: s, seen: "", reading: "", books: [], glyph: "*" })), thread: "", books: [], by: "lexicon", at: "" } } : {}),
  ...more,
} as Dream);

describe("T-831: the signature and the motif (the dreams plan, Task 5)", () => {
  it("signs a dream with its image, night, tone, centre, strongest sign and title", () => {
    const s = signatureOf(dream(1, ["DOOR", "WATER"], { tone: "bright", centre: 3, title: "THE OPEN DOOR", image: 4 }));
    expect(s).toEqual({ image: 4, quality: "vivid", tone: "bright", centre: 3, sign: "DOOR", title: "THE OPEN DOOR", at: "2026-12-02T07:00:00Z" });
    const plain = signatureOf(dream(2, []));
    expect(plain).not.toHaveProperty("sign");
    expect(plain.tone).toBe("still");
    expect(plain.image).toBeGreaterThanOrEqual(0);
  });
  it("finds a sign in 3 of the last 7 dreams, and none with fewer", () => {
    expect(motifOf([dream(1, ["DOOR"]), dream(2, ["water"]), dream(3, ["Door"]), dream(4, [])])).toBeNull();
    expect(motifOf([dream(1, ["DOOR"]), dream(2, ["WATER"]), dream(3, ["DOOR"]), dream(4, ["DOOR", "DOOR"])])).toBe("DOOR");
    expect(motifOf([])).toBeNull();
  });
  it("forgets a sign once it falls out of the last seven", () => {
    const old = [1, 2, 3].map((i) => dream(i, ["DOOR"])), late = [4, 5, 6, 7, 8, 9, 10].map((i) => dream(i, []));
    expect(motifOf([...old, ...late])).toBeNull();
  });
  it("of two, keeps the one seen most lately", () => {
    const ds = [dream(1, ["DOOR"]), dream(2, ["DOOR"]), dream(3, ["DOOR", "WATER"]), dream(4, ["WATER"]), dream(5, ["WATER"])];
    expect(motifOf(ds)).toBe("WATER");
  });
  it("lets a persona allude to its motif, never explain it", () => {
    const f = { nickname: "PING", species: 1, name: "PING", gender: "none", types: [], category: "", motif: "DOOR" } as unknown as PersonaFacts;
    expect(personaOf(f)).toMatch(/Something keeps coming back in your dreams: door\. You do not know why\./);
    expect(factsFrom({ species: 1, nickname: "PING", motif: "DOOR" })?.motif).toBe("DOOR");
  });
});
