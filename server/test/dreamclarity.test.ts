// C-486: a dream as clear as its song is known, skewing past that to its daemon's side; named by the player's view
import { describe, expect, it } from "vitest";
import { clarityAsk, clearPart, crypticName, dreamTwice, mergeAsk, signUnclear } from "../src/damagotchi/dreams.js";

const night = { from: "2026-11-30T22:00:00Z", to: "2026-12-01T06:00:00Z", hours: 8, stirs: 1, tucked: true };

describe("a dream's clarity (C-486)", () => {
  it("asks nothing more when the song is whole or not known", () => {
    expect(clarityAsk(null)).toBe("");
    expect(clarityAsk({ known: 1, side: "REASON", view: "HARMONIA" })).toBe("");
    expect(mergeAsk("a", "b")).not.toMatch(/remember/);
  });
  it("keeps the known part whole, then lets the daemon's own side lead", () => {
    expect(clarityAsk({ known: 0.5, side: "REASON", view: "TECHNE" })).toMatch(/keep the first half of it whole.*let the in-order telling lead/);
    expect(clarityAsk({ known: 0.25, side: "INSTINCT", view: "SOPHROSYNE" })).toMatch(/the first quarter of it.*the all-at-once telling lead/);
    expect(clarityAsk({ known: 0.05, side: "INSTINCT", view: "HARMONIA" })).toMatch(/little of it clearly: from the start, let the all-at-once/);
    expect(clarityAsk({ known: 0.5, side: null, view: "HARMONIA" })).toMatch(/let it blur/);
    expect(mergeAsk("a", "b", null, { known: 0.5, side: "REASON", view: "TECHNE" })).toMatch(/correct the other\.\nYou remember only part/);
  });
  it("splits a telling at the sentence nearest what is known", () => {
    const t = "I dreamt of a door. It opened onto snow. The snow sang. Then it was morning.";
    expect(clearPart(t, undefined)).toEqual([t, ""]);
    expect(clearPart(t, 1)).toEqual([t, ""]);
    expect(clearPart(t, 0.05)).toEqual(["", t]);
    const [a, b] = clearPart(t, 0.5);
    expect(a).toBe("I dreamt of a door. It opened onto snow.");
    expect(b).toBe("The snow sang. Then it was morning.");
    expect(clearPart("no ending at all", 0.5)).toEqual(["no ending at all", ""]);
  });
  it("keeps the clarity on the dream it made", async () => {
    const asked: string[] = [];
    const write = async (_s: string, u: string) => { asked.push(u); return asked.length < 3 ? "I dreamt a thing." : '{"title":"SNOW","dream":"I dreamt of snow."}'; };
    const made = await dreamTwice(night as any, null, { nickname: "ROVER" }, write, { known: 0.5, side: "REASON", view: "TECHNE" });
    expect(made).toMatchObject({ known: 0.5, side: "REASON", view: "TECHNE", title: "SNOW" });
    expect(asked[2]).toMatch(/first half of it whole/);
  });
});

describe("a dream's unclear signs (C-486)", () => {
  const t = "I dreamt of a door. It opened onto snow. The snow sang. Then a bell rang.";
  it("is cryptic only when read from past the clear part", () => {
    expect(signUnclear(t, 0.5, "a door")).toBe(false);
    expect(signUnclear(t, 0.5, "a bell rang")).toBe(true);
    expect(signUnclear(t, 1, "a bell rang")).toBe(false);
    expect(signUnclear(t, undefined, "a bell rang")).toBe(false);
    expect(signUnclear(t, 0.5, "not in it")).toBe(false);
  });
  it("scrambles a name the same way every time, keeping its letters", () => {
    expect(crypticName("THE DOOR")).toBe(crypticName("THE DOOR"));
    expect([...crypticName("THE DOOR")].sort().join("")).toBe([..."THE DOOR"].sort().join(""));
    expect(crypticName("THE DOOR")).not.toBe("THE DOOR");
  });
});
