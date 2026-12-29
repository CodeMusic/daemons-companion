// C-849: the ambient sets' calendar (the house's seasons, by edition) and their recipes (the season's sound, the month's key)
import { describe, expect, it } from "vitest";
import { ambientRecipe, AMBIENT_PARTS, colourMood, setFor, setsAhead } from "../src/psyche/ambient.js";
import { Synesthesia } from "../src/psyche/synesthesia.js";

const day = (m: number, d: number) => new Date(2026, m - 1, d, 12);

describe("ambient sets", () => {
  it("keep the house's seasons by edition, and the month", () => {
    expect(setFor("CONTENT", day(12, 20))).toEqual({ season: "autumn", month: 12 });
    expect(setFor("CONTENT", day(12, 21))).toEqual({ season: "winter", month: 12 });
    expect(setFor("CONTEXT", day(12, 21))).toEqual({ season: "summer", month: 12 });
    expect(setFor("CONTENT", day(2, 3))).toEqual({ season: "winter", month: 2 });
  });
  it("look ahead to every set the next days need, once each", () => {
    expect(setsAhead("CONTENT", day(12, 15))).toEqual([{ season: "autumn", month: 12 }, { season: "winter", month: 12 }]);
    expect(setsAhead("CONTENT", day(12, 27))).toEqual([{ season: "winter", month: 12 }, { season: "winter", month: 1 }]);
    expect(setsAhead("CONTENT", day(2, 5))).toEqual([{ season: "winter", month: 2 }]);
  });
  it("sound like their season, sit in their month's key, and differ by part", () => {
    const rs = AMBIENT_PARTS.map((p) => ambientRecipe("winter", 1, p));
    expect(new Set(rs.map((r) => r.key)).size).toBe(3);
    for (const r of rs) {
      expect(r.keyscale).toBe(Synesthesia.keyscale(Synesthesia.month(1)));
      expect(r.caption).not.toMatch(/[[\]]/);
      expect(r.caption.length).toBeLessThan(600);
      expect(r.bpm).toBeGreaterThanOrEqual(50);
      expect(r.bpm).toBeLessThanOrEqual(64);
      expect(r.under).toBe(true);
    }
    expect(ambientRecipe("summer", 1, "bed").caption).not.toBe(ambientRecipe("winter", 1, "bed").caption);
    expect(ambientRecipe("winter", 1, "bed").key).toBe("amb-winter-m1-bed");
    expect(ambientRecipe("winter", 1, "bed").seed).toBe(ambientRecipe("winter", 1, "bed").seed);
  });
  it("take the month's colour as their mood, a black-key month blending two", () => {
    expect(colourMood(1)).toMatch(/warm and glowing/);                       // January, C, red
    expect(colourMood(2)).toMatch(/warm and glowing.*turning toward amber/); // February, C#, red into orange
    expect(colourMood(12)).toMatch(/twilight/);                              // December, B, violet
    expect(new Set(Array.from({ length: 12 }, (_, i) => colourMood(i + 1))).size).toBe(12);
    const r = ambientRecipe("winter", 2, "bed");
    expect(r.caption).toContain(colourMood(2));
    expect(r.bands.colour).toBe("red into orange");
    expect(r.key).toBe("amb-winter-m2-bed");                                 // the key holds, so grown sets are kept
    expect(r.caption.length).toBeLessThan(600);
  });
});
