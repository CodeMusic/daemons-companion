// C-762: `speak {a prompt}` -- the pieces of a line, the answer as it is spoken, and where a daemon was met.
import { describe, expect, it } from "vitest";
import { metOf, pieces, placeOf, sayLine, spoken } from "../src/damagotchi/hermessay.js";
import { cardOf, personaOf, speciesFacts } from "../src/psyche/personaof.js";
import { buildSave } from "./build_save.js";

const save = (party: any[]) => buildSave({ player: "ROVER", trainerId: 7, slots: [{ counter: 1, party }, { counter: 0, party: [] }] });
const d = (o: any) => ({ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, ...o });

describe("hermessay", () => {
  it("parts the words from the asks", () => {
    expect(pieces("{who are you}")).toEqual([{ ask: "who are you" }]);
    expect(pieces("Hi Mom! {tell a joke} Bye")).toEqual([{ say: "Hi Mom!" }, { ask: "tell a joke" }, { say: "Bye" }]);
    expect(pieces("{who are you")).toEqual([{ ask: "who are you" }]);
    expect(pieces("{ }")).toEqual([]);
    expect(pieces("{a}{b}{c}").length).toBe(2);
  });
  it("speaks plain words, cut at a sentence", () => {
    expect(spoken('"*I am* RoverByte 🐾"')).toBe("I am RoverByte");
    expect(spoken("One two. Three four five", 14)).toBe("One two.");
  });
  it("says nothing when a mind gives no answer", async () => {
    expect(await sayLine("hi {x}", async () => "")).toBeNull();
    expect(await sayLine("hi {x}", async () => "there")).toBe("hi there");
  });
  it("knows the mainland from the islands, and a place from a mark", () => {
    expect(placeOf(88)).toEqual({ place: "Blanche Town", region: "the mainland" });
    expect(placeOf(142)?.region).toBe("the mainland");
    expect(placeOf(143)?.region).toBe("the islands");
    expect(placeOf(96)?.place).toBe("Quicksilver Island");
    for (const n of [0, 253, 254, 255]) expect(placeOf(n)).toBeNull();
  });
  it("finds who met it and where; RoverByte by what it grew from; not another trainer's", () => {
    expect(metOf(save([d({ metPlace: 101 })]), 1)).toEqual({ by: "ROVER", place: "Route 1", region: "the mainland" });
    expect(metOf(save([d({ metPlace: 88 })]), 3)?.place).toBe("Blanche Town");
    expect(metOf(save([d({ metPlace: 88, otId: 8 })]), 1)).toBeNull();
    expect(metOf(null, 1)).toBeNull();
  });
  it("is in the persona, and never in a card that travels", () => {
    const f = { ...speciesFacts(3, ""), met: { by: "ROVER", place: "Route 1", region: "the mainland" } };
    expect(personaOf(f)).toContain("ROVER found you at Route 1");
    expect(cardOf(f)).not.toHaveProperty("met");
  });
});
