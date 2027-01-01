// C-849: the hub's ambient sets -- asked ahead through twilight, once, and the set playing found
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AmbientSets } from "../src/machine/ambientsets.js";
import { Lanes } from "../src/machine/musicsets.js";
import { ambientRecipe } from "../src/psyche/ambient.js";

afterEach(() => vi.unstubAllGlobals());
const door = () => ({ base: "http://door.test", key: "k" });

describe("ambient sets", () => {
  it("are asked ahead through twilight, once each, softened, and the set playing is found", async () => {
    const asked: any[] = [];
    vi.stubGlobal("fetch", (async (u: string, o?: RequestInit) => {
      if (u.endsWith("/v1/sleep/make")) { asked.push(JSON.parse(String(o?.body))); return new Response(JSON.stringify({ job: `j${asked.length}` })); }
      return new Response(JSON.stringify({ state: "failed", error: "a test" }));
    }) as unknown as typeof fetch);
    const dir = mkdtempSync(join(tmpdir(), "amb-")), lanes = new Lanes();
    lanes.setLoaded("day");
    const sets = new AmbientSets(dir, door, lanes, async () => {}, 1);
    const mid = new Date(2026, 11, 15, 12);
    expect(sets.ensure("CONTENT", mid, 10)).toBe(6);          // December's autumn and winter sets
    expect(sets.ensure("CONTENT", mid, 10)).toBe(0);
    expect(lanes.state("night").waiting).toBe(6);
    expect(sets.making()).toBe(6);
    expect(sets.current("CONTENT", mid)).toBeNull();
    lanes.setLoaded("night");
    await vi.waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(asked[0]).toMatchObject({ under: true, tiiny: "tencent/SongGeneration-v2-large" });
  });
  it("plays today's set when ready, else the newest ready one", () => {
    const dir = mkdtempSync(join(tmpdir(), "amb-")), tracks: any[] = [];
    const add = (season: string, month: number, at: string) => {
      for (const part of ["bed", "soundscape", "hush"] as const) {
        const id = (season + month + part).padEnd(32, "0").replace(/[^0-9a-f]/g, "a").slice(0, 32);
        tracks.push({ id, key: ambientRecipe(season as any, month, part).key, species: 0, nickname: "", caption: "", bpm: 60, keyscale: "C major",
                      said: "", state: "ready", asked: at, seconds: 200 });
      }
    };
    add("autumn", 12, "2026-12-01T00:00:00Z");
    writeFileSync(join(dir, "tracks.json"), JSON.stringify(tracks));
    const sets = new AmbientSets(dir, door, new Lanes());
    expect(sets.current("CONTENT", new Date(2026, 11, 10, 12))).toMatchObject({ season: "autumn", month: 12, today: true });
    expect(sets.current("CONTENT", new Date(2026, 11, 22, 12))).toMatchObject({ season: "autumn", month: 12, today: false });
    expect(sets.current("CONTENT", new Date(2026, 11, 22, 12))!.pieces.map((p) => p.part)).toEqual(["bed", "soundscape", "hush"]);
  });
  it("regrow lets one month's pieces go, and only that month's", () => {
    const dir = mkdtempSync(join(tmpdir(), "amb-")), tracks: any[] = [];
    for (const [month, season] of [[1, "winter"], [12, "winter"], [11, "autumn"]] as const)
      for (const part of ["bed", "soundscape", "hush"] as const)
        tracks.push({ id: `${month}${part}`.padEnd(32, "0").replace(/[^0-9a-f]/g, "a"), key: ambientRecipe(season, month, part).key,
                      species: 0, nickname: "", caption: "", bpm: 60, keyscale: "C major", said: "", state: "ready", asked: "2026-12-01T00:00:00Z" });
    writeFileSync(join(dir, "tracks.json"), JSON.stringify(tracks));
    const sets = new AmbientSets(dir, door, new Lanes());
    expect(sets.regrow(1)).toBe(3);                            // m1 only, not m11 or m12
    expect(sets.shelf.list().map((t) => t.key).sort()).toEqual(
      ["amb-autumn-m11-bed", "amb-autumn-m11-hush", "amb-autumn-m11-soundscape", "amb-winter-m12-bed", "amb-winter-m12-hush", "amb-winter-m12-soundscape"]);
    expect(sets.regrow(1)).toBe(0);
    expect(sets.regrow(12, "soundscape")).toBe(1);             // one part only
    expect(sets.shelf.list().filter((t) => t.key.startsWith("amb-winter-m12-")).map((t) => t.key).sort())
      .toEqual(["amb-winter-m12-bed", "amb-winter-m12-hush"]);
  });
  it("regrow can name the season, for a month two seasons share", () => {
    const dir = mkdtempSync(join(tmpdir(), "amb-")), tracks: any[] = [];
    for (const season of ["winter", "autumn"] as const)
      for (const part of ["bed", "soundscape", "hush"] as const)
        tracks.push({ id: `${season}${part}`.padEnd(32, "0").replace(/[^0-9a-f]/g, "a"), key: ambientRecipe(season, 12, part).key,
                      species: 0, nickname: "", caption: "", bpm: 60, keyscale: "B major", said: "", state: "ready", asked: "2026-12-01T00:00:00Z" });
    writeFileSync(join(dir, "tracks.json"), JSON.stringify(tracks));
    const sets = new AmbientSets(dir, door, new Lanes());
    expect(sets.regrow(12, "soundscape", "winter")).toBe(1);   // not autumn's
    expect(sets.shelf.list().some((t) => t.key === "amb-autumn-m12-soundscape")).toBe(true);
    expect(sets.regrow(12, undefined, "autumn")).toBe(3);
    expect(sets.shelf.list().map((t) => t.key).sort()).toEqual(["amb-winter-m12-bed", "amb-winter-m12-hush"]);
  });
  it("grow a whole year ahead, and keep all of it", () => {
    vi.stubGlobal("fetch", (async () => new Response(JSON.stringify({ job: "j" }))) as unknown as typeof fetch);
    const lanes = new Lanes(); lanes.setLoaded("day");
    const sets = new AmbientSets(mkdtempSync(join(tmpdir(), "amb-")), door, lanes, async () => {}, 1);
    expect(sets.ensure("CONTENT", new Date(2026, 11, 31, 12))).toBe(48);   // sixteen sets: four months hold two seasons
    expect(new Set(sets.shelf.list().map((t) => t.key.replace(/-(bed|soundscape|hush)$/, ""))).size).toBe(16);
    expect(sets.ensure("CONTENT", new Date(2026, 11, 31, 12))).toBe(0);
    expect(sets.shelf.keep).toBe(Infinity);
  });
});
