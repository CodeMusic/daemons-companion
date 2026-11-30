// C-569: THE WIRE's checker on the hub -- the same rules as DAEMONS tools/wire_bridge.py
import { describe, expect, it } from "vitest";
import { BOX_PX, check, clean, encode, keepWireSettings, lineAsk, lineFor, setupFor, wireSettings, wrap } from "../src/game/wire.js";

describe("THE WIRE's checker", () => {
  it("cleans a model's line into the game's characters", () => {
    expect(clean('"Hello there -- it\'s late."\nsecond line')).toBe("Hello there -- it’s late.");
    expect(clean("Well… that’s it—really")).toBe("Well... that’s it-really");
  });
  it("refuses a word the game never says", () => {
    expect(check("The demons are out tonight.").ok).toBe(false);
    expect(check("Is this a game?").why).toBe("banned");
    expect(check("The daemons are out tonight.").ok).toBe(true);
  });
  it("wraps to the message box and refuses what does not fit", () => {
    const boxes = wrap("The road is quiet tonight, and the PORT hums to itself as it always does when it rains.")!;
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.flat().length).toBeLessThanOrEqual(4);
    expect(wrap("word ".repeat(80).trim())).toBeNull();            // too long for two boxes
    expect(wrap("A snowman ☃ here")).toBeNull();                   // a character with no glyph
    expect(BOX_PX).toBe(208);
  });
  it("encodes with \\n between lines, \\p between boxes and EOS at the end", () => {
    const b = encode([["AB", "C"], ["D"]]);
    expect(b[b.length - 1]).toBe(0xff);
    expect([...b]).toContain(0xfe);
    expect([...b]).toContain(0xfb);
    expect(b.length).toBe(2 + 1 + 1 + 1 + 1 + 1);
  });
  it("asks once more on a miss, then gives up", async () => {
    let n = 0;
    const r = await lineFor({ map: "PalletTown", localId: 2 }, async () => ({ text: ++n === 1 ? "Ever played a game?" : "Fine evening.", by: "test" }));
    expect("bytes" in r && r.text).toBe("Fine evening.");
    const f = await lineFor({ map: "PalletTown", localId: 2 }, async () => ({ text: "demons", by: "test" }));
    expect("fail" in f && f.tries.length).toBe(2);
    const down = await lineFor({ map: "PalletTown", localId: 2 }, async () => { throw new Error("no mind"); });
    expect("fail" in down && down.tries[0].error).toBe("no mind");
  });
  it("gives a wired person their own voice, anyone else the default", () => {
    expect(setupFor({ map: "PalletTown", localId: 2, hour: 22 })).toMatch(/PORT.*Pallet Town.*night/);
    expect(setupFor({ map: "ViridianCity", localId: 5, hour: 12, name: "RED" })).toMatch(/glad of a passer-by.*Viridian City.*RED/);
  });
  it("checks the request", () => {
    expect(lineAsk({ map: "../etc", localId: 1 })).toMatch(/map/);
    expect(lineAsk({ map: "PalletTown", localId: 300 })).toMatch(/localId/);
    expect(lineAsk({ map: "PalletTown", localId: "2", name: "RED" })).toEqual({ map: "PalletTown", localId: 2, name: "RED", town: undefined, edition: "CONTENT" });
  });
  it("keeps every kind off until chosen", () => {
    const kept = new Map<string, string | null>(), get = (k: string) => kept.get(k) ?? null, set = (k: string, v: string | null) => void kept.set(k, v);
    expect(Object.values(wireSettings(get)).some(Boolean)).toBe(false);
    expect(keepWireSettings(get, set, { dreams: true, goals: "yes" })).toMatchObject({ dreams: true, goals: false });
    expect(wireSettings(get).dreams).toBe(true);
    keepWireSettings(get, set, { dreams: false });
    expect(kept.get("wire.kinds")).toBeNull();
  });
});
