// C-569: THE WIRE's checker on the hub -- the same rules as DAEMONS tools/wire_bridge.py
import { describe, expect, it } from "vitest";
import { BOX_PX, check, keepQueue, MERGED, QUEUE_MOST, denyOf, runNight, shapesSaid, wireQueue, clean, encode, keepWireSettings, lineAsk, lineFor, setupFor, wireSettings, wrap } from "../src/game/wire.js";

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
  it("keeps the household's deny-list out of every line", () => {
    const deny = denyOf(() => "# a comment\nsecretname\n(bad");
    expect(deny.length).toBe(1);
    expect(check("Secretname walked by.", deny).ok).toBe(false);
  });
});

describe("THE WIRE's night", () => {
  const box = () => { const kept = new Map<string, string | null>();
    return { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string | null) => void kept.set(k, v) }; };
  it("says the day in shapes, never words", () => {
    const said = shapesSaid({ dream: { quality: "broken", hours: 5.6, stirs: 4 }, goals: 3, walkedMetres: 7000 });
    expect(said).toEqual(["a broken night of about 6 hours, restless", "3 things they set out to do, done", "a long way travelled"]);
  });
  it("does nothing while every kind is off", async () => {
    const b = box();
    const r = await runNight(b.get, b.set, {}, async () => { throw new Error("never asked"); }, "2026-11-29");
    expect(r.ran).toBe(false);
  });
  it("queues the good lines, once a night", async () => {
    const b = box();
    const think = async () => ({ text: "1. The wind kept turning all night.\n2. Some say it was a game.\n- The road was busy for once.", by: "test" });
    const r = await runNight(b.get, b.set, { goals: 2 }, think, "2026-11-29");
    expect(r).toMatchObject({ ran: true, added: 2 });
    expect(wireQueue(b.get).map((d) => d.text)).toEqual(["The wind kept turning all night.", "The road was busy for once."]);
    expect(wireQueue(b.get)[0].bytes?.endsWith("ff")).toBe(true);
    expect((await runNight(b.get, b.set, { goals: 2 }, think, "2026-11-29")).ran).toBe(false);
  });
  it("merges the oldest nights into one rumour past the queue's most, never drops them", () => {
    const q = Array.from({ length: QUEUE_MOST + 3 }, (_, i) => ({ kind: "line" as const, night: `2026-11-${String(i + 1).padStart(2, "0")}`, text: `line ${i}` }));
    const kept = keepQueue(q);
    expect(kept.length).toBe(QUEUE_MOST);
    expect(kept[0]).toMatchObject({ kind: "rumour", night: "2026-11-01..2026-11-04", text: MERGED.replace("'", "’") });
    expect(kept[0].bytes).toBeTruthy();
    expect(kept[1].text).toBe("line 4");
    const again = keepQueue([...kept, { kind: "line", night: "2026-12-01", text: "new" }]);
    expect(again[0].night).toBe("2026-11-01..2026-11-05");
  });
});
