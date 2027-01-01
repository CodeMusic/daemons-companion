// C-843: a sleep piece grown through twilight waits for the night set, holds it while made, and is made by SongGeneration
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SleepTracks } from "../src/machine/sleeptracks.js";
import { Lanes, SONGGEN } from "../src/machine/musicsets.js";
import { sleepRecipe } from "../src/psyche/sleepsound.js";

const care = { rest: 60, hunger: 20, thirst: 20, companionship: 60 };
const who = { species: 7, nickname: "MOSS", said: "x" };

describe("a twilight sleep piece", () => {
  it("waits for the night set, holds the night lane while made, keeps waiting over a restart, and sunlight does not wait", async () => {
    const asked: any[] = [];
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", (async (u: string, o?: RequestInit) => {
      if (u.endsWith("/v1/sleep/make")) { asked.push(JSON.parse(String(o?.body))); return new Response(JSON.stringify({ job: `j${asked.length}` })); }
      return asked.length === 2 ? new Promise<Response>((ok) => { answer = ok; }) : new Response(JSON.stringify({ state: "failed", error: "a test" }));
    }) as unknown as typeof fetch);
    try {
      const dir = mkdtempSync(join(tmpdir(), "sleep-tw-")), door = () => ({ base: "http://door.test", key: "k" });
      const lanes = new Lanes();
      lanes.setLoaded("day");
      const shelf = new SleepTracks(dir, door, async () => {}, 1, lanes);
      const sun = shelf.ask(sleepRecipe({ species: 7, types: ["FLOW"], care, month: 8 }), who);
      const tw = shelf.ask(sleepRecipe({ species: 8, types: ["FLOW"], care, month: 8 }), who, false, "twilight");
      await vi.waitFor(() => expect(shelf.byId(sun.id)?.state).toBe("failed"));
      expect(asked[0].tiiny).toBeUndefined();
      expect(shelf.byId(tw.id)).toMatchObject({ state: "waiting", method: "twilight" });
      expect(lanes.state("night").waiting).toBe(1);
      expect(shelf.forget(tw.id)).toBe(false);
      expect(new SleepTracks(dir, door, async () => {}, 1, new Lanes()).byId(tw.id)).toMatchObject({ state: "waiting", method: "twilight" });
      lanes.setLoaded("night");
      await vi.waitFor(() => expect(asked.length).toBe(2));
      expect(asked[1]).toMatchObject({ tiiny: SONGGEN, here: false });
      expect(lanes.state("night").busy).toBe(true);           // the hub keeps the night set while it is made
      answer(new Response(JSON.stringify({ state: "failed", error: "a test" })));
      await vi.waitFor(() => expect(shelf.byId(tw.id)?.state).toBe("failed"));
      expect(lanes.state("night").busy).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
  it("an ambient piece waits for the next night; a song made by day says so, and where", async () => {
    const asked: any[] = [];
    vi.stubGlobal("fetch", (async (u: string, o?: RequestInit) => {
      if (u.endsWith("/v1/sleep/make")) { asked.push(JSON.parse(String(o?.body))); return new Response(JSON.stringify({ job: `j${asked.length}` })); }
      if (u.includes("/v1/sleep/job/")) return new Response(JSON.stringify({ state: "done", seconds: 60, where: "the Tiiny" }));
      return new Response("no", { status: 500 });   // the file: the piece stops there, its record already written
    }) as unknown as typeof fetch);
    try {
      const dir = mkdtempSync(join(tmpdir(), "sleep-tw-")), door = () => ({ base: "http://door.test", key: "k" });
      const lanes = new Lanes();
      lanes.setLoaded("day");
      const shelf = new SleepTracks(dir, door, async () => {}, 1, lanes);
      const amb = shelf.ask({ ...sleepRecipe({ species: 7, types: ["FLOW"], care, month: 8 }), under: true }, who, false, "twilight");
      const song = shelf.ask(sleepRecipe({ species: 8, types: ["FLOW"], care, month: 8 }), who, false, "twilight");
      expect(lanes.demote(Date.now() + 1000)).toBe(1);           // the song, not the ambient piece
      await vi.waitFor(() => expect(asked.length).toBe(1));
      expect(asked[0].tiiny).toBeUndefined();
      await vi.waitFor(() => expect(shelf.byId(song.id)).toMatchObject({ method: "sunlight", where: "the Tiiny" }));
      expect(shelf.byId(amb.id)).toMatchObject({ state: "waiting", method: "twilight" });
      expect(lanes.state("night").waiting).toBe(1);
    } finally { vi.unstubAllGlobals(); }
  });
});
