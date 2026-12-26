// C-362: THE DAEMON SINGS -- what the daemon is asked, and how its answer becomes a song
import { describe, expect, it } from "vitest";
import { captionOf, lyricWords, musicWords, readSong, singAsk } from "../src/psyche/sing.js";   // C-387
import { songCreation } from "../src/commons/creations.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { vi } from "vitest";
import { Songs } from "../src/machine/songs.js";
import { ACE, Lanes, SONGGEN } from "../src/machine/musicsets.js";

describe("the song's words", () => {
  it("reads the daemon's JSON, and keeps your own lyrics as they are", () => {
    const said = '{"title":"Moss at Dawn","style":"gentle folk, guitar, warm voice","lyrics":"[verse]\\nI woke in moss\\n[chorus]\\nStay","about":"For you."}';
    expect(readSong(said, "prompt", "dawn", "")).toEqual({ title: "Moss at Dawn", style: "gentle folk, guitar, warm voice",
                                                         lyrics: "[verse]\nI woke in moss\n[chorus]\nStay", about: "For you." });
    const mine = readSong("not json at all", "lyrics", "Hold the light\nhold it near", "slow piano");
    expect(mine.lyrics).toBe("[verse]\nHold the light\nhold it near");
    expect(mine.style).toBe("slow piano");
    expect(mine.title).toBe("HOLD THE LIGHT");
  });
  it("asks for each way in, and keeps the words and style to what a music model takes", () => {
    expect(singAsk("own", "I am MOSS.", "a soft voice", "", "")).toMatch(/of your own/);
    expect(singAsk("lyrics", "I am MOSS.", "a soft voice", "my words", "folk")).toMatch(/exactly as they are[\s\S]*my words[\s\S]*folk/);
    expect(musicWords("folk <script> & {x}")).toBe("folk script & x");
    expect(lyricWords("[verse]\nhi <b>there</b>\n\n\n\nyes")).toBe("[verse]\nhi bthere/b\n\nyes".replace("/", ""));
    expect(captionOf("folk", "a soft voice")).toMatch(/vocals: a soft voice/);
    expect(lyricWords("I\u2019ll hum")).toBe("I'll hum");
  });
  it("shows as a creation, its files once sung", () => {
    const c = songCreation({ id: "d".repeat(32), mode: "own", title: "Moss", style: "folk", lyrics: "[verse]\nhi", about: "", request: "",
                             species: 3, nickname: "MOSS", state: "singing", asked: "2026-11-14T00:00:00Z" }, "HOME");
    expect(c).toMatchObject({ kind: "song", state: "making", files: {} });
    expect(songCreation({ ...(c as any), id: c.id, state: "ready", mode: "own", style: "", lyrics: "", request: "", species: 3, nickname: "MOSS", asked: c.made, title: "Moss", about: "" }, "HOME").files["phone.m4a"]).toMatch(/\/api\/song\//);
  });
});


// C-843: a song waits in its set's lane, and is asked of the model of that set
describe("C-843: songs in their set's lane", () => {
  it("a twilight song waits for the night set, a sunlight song does not wait for it, and a restart keeps it waiting", async () => {
    const asked: any[] = [];
    vi.stubGlobal("fetch", (async (u: string, o?: RequestInit) => {
      if (u.endsWith("/v1/sleep/make")) { asked.push(JSON.parse(String(o?.body))); return new Response(JSON.stringify({ job: `j${asked.length}` })); }
      return new Response(JSON.stringify({ state: "failed", error: "a test" }));
    }) as unknown as typeof fetch);
    try {
      const dir = mkdtempSync(joinPath(tmpdir(), "songs-")), door = () => ({ base: "http://door.test", key: "k" });
      const lanes = new Lanes();
      lanes.setLoaded("day");
      const shelf = new Songs(dir, door, async () => {}, 1, lanes);
      const row = { mode: "prompt" as const, request: "x", species: 3, nickname: "MOSS" };
      const night = shelf.open(row), day = shelf.open(row);
      shelf.update(night.id, { lyrics: "[verse]\nhi" }); shelf.update(day.id, { lyrics: "[verse]\nhi" });
      shelf.sing(night.id, "folk", undefined, 60, "twilight");
      shelf.sing(day.id, "folk", undefined, 60, "sunlight");
      await vi.waitFor(() => expect(shelf.byId(day.id)?.state).toBe("failed"));
      expect(asked).toEqual([expect.objectContaining({ tiiny: ACE })]);
      expect(asked[0].here).toBeUndefined();
      expect(shelf.byId(night.id)?.state).toBe("waiting");
      expect(new Songs(dir, door, async () => {}, 1, new Lanes()).byId(night.id)).toMatchObject({ state: "waiting", method: "twilight", caption: "folk" });
      lanes.setLoaded("night");
      await vi.waitFor(() => expect(shelf.byId(night.id)?.state).toBe("failed"));
      expect(asked[1]).toMatchObject({ tiiny: SONGGEN, here: false });
    } finally { vi.unstubAllGlobals(); }
  });
});
