// C-710: the verses sung in a daemon's own voice -- the parts a song is sung in, and the shelf that keeps them
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SungVerses, singDoor, singerOf, sungId, sungParts } from "../src/machine/sungverses.js";
import { PLANS } from "../src/machine/schedule.js";
import { SONGS, type SongPart } from "../src/damagotchi/ownsong.js";

describe("sungParts", () => {
  it("is a line's verses with its chorus runs between them, each with its words on its notes", () => {
    const final = Object.keys(SONGS.chorus ?? {}).find((f) => (SONGS.songs[f] ?? []).length === 3)!;
    const parts = sungParts(final);
    expect(parts.map((p) => p.name[0]).join("")).toBe("fcfcf");
    expect(parts[1].name).toBe(`c${final}.0`);
    for (const p of parts) {
      expect(p.sung.length).toBeGreaterThan(0);
      for (const [, at] of p.sung) expect(at).toBeLessThan(p.notes.length);
      expect(p.ring).toBe(SONGS.ring);
    }
  });
  it("is a single form's verse alone when its line has one form", () => {
    const lone = Object.keys(SONGS.songs).find((s) => SONGS.songs[s].length === 1 && SONGS.parts[SONGS.songs[s][0]]?.sung?.length)!;
    expect(sungParts(lone).map((p) => p.name)).toEqual([`f${SONGS.songs[lone][0]}`]);
  });
  it("sung as a line, each verse is its own form's and the chorus the last form's (C-491)", () => {
    const final = Object.keys(SONGS.chorus ?? {}).find((f) => (SONGS.songs[f] ?? []).length === 3)!;
    const [a, b, c] = SONGS.songs[final].map(Number);
    expect(sungParts(final).map((p) => singerOf(p, Number(final)))).toEqual([a, Number(final), b, Number(final), c]);
    const shiny = Object.keys(SONGS.shiny ?? {}).find((f) => SONGS.shiny![f]?.length && SONGS.parts[f]?.sung?.length)!;
    expect(sungParts(shiny, true).at(-1)!.name).toBe(`f${shiny}s`);
    expect(singerOf(sungParts(shiny, true).at(-1)!, 0)).toBe(Number(shiny));
  });
  it("names a part by all it is sung from: a new recipe or new words is a new part", () => {
    const [p] = sungParts(1);
    expect(sungId(p, "a voice")).toBe(sungId({ ...p }, "a voice"));
    expect(sungId(p, "a voice")).not.toBe(sungId(p, "another voice"));
    expect(sungId(p, "a voice")).not.toBe(sungId({ ...p, sung: [["Other", 0]] }, "a voice"));
  });
});

describe("singDoor", () => {
  it("is the setting, else the Tiiny's LiteLLM host on :4003", () => {
    const get = (m: Record<string, string>) => (k: string) => m[k] ?? null;
    expect(singDoor(get({ "sing.url": "http://seer:9000/" }))?.base).toBe("http://seer:9000");
    expect(singDoor(get({ "tiiny.url": "http://roverbyteseer:4000/v1", "tiiny.key": "k" }))).toEqual({ base: "http://roverbyteseer:4003", key: "k" });
    expect(singDoor(get({}))).toBeNull();
  });
});

describe("the night's plan", () => {
  it("sings the verses ahead every night", () => {
    expect(PLANS.find((p) => p.id === "songs.sung")).toMatchObject({ every: "day", kind: "song", on: true });
  });
});

describe("SungVerses", () => {
  let server: Server, base = "", made = 0, deleted = 0, lastBody: any = null;
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.headers.authorization !== "Bearer the-key") { res.writeHead(401).end(); return; }
      if (req.method === "POST" && req.url === "/v1/sing/make") {
        let b = "";
        req.on("data", (c) => (b += c)).on("end", () => { lastBody = JSON.parse(b); made++; res.writeHead(202).end(JSON.stringify({ job: "a".repeat(32) })); });
        return;
      }
      if (req.url === `/v1/sing/job/${"a".repeat(32)}`) { res.writeHead(200).end(JSON.stringify({ state: "done", seconds: 9.3 })); return; }
      if (req.method === "GET" && req.url === `/v1/sing/file/${"a".repeat(32)}.m4a`) { res.writeHead(200).end("the voice"); return; }
      if (req.method === "DELETE") { deleted++; res.writeHead(200).end("{}"); return; }
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("asks once, keeps the voice by all it was sung from, and lets roverbyteseer forget it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sung-"));
    const kept = new SungVerses(dir, () => ({ base, key: "the-key" }), undefined, async () => {}, 0);
    const [p] = sungParts(1);
    const s = kept.ask(p, "a voice", 1);
    expect(s.state).toBe("making");
    expect(kept.ask(p, "a voice", 1)).toBe(s);                    // asked twice, made once
    await kept.idle();
    expect(made).toBe(1);
    expect(lastBody).toMatchObject({ recipe: "a voice", bpm: p.bpm, notes: p.notes, sung: p.sung });
    expect(kept.have(p, "a voice")).toMatchObject({ state: "ready", seconds: 9.3, played: null });
    expect(readFileSync(kept.file(s.id)!, "utf8")).toBe("the voice");
    expect(kept.byId(s.id)?.played).toBeTruthy();
    expect(deleted).toBe(1);
    expect(new SungVerses(dir, () => null).byId(s.id)?.state).toBe("ready");   // kept across a restart
    expect(kept.have(p, "another voice")).toBeUndefined();
  });
  it("lets the oldest unplayed go past its limit", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sung-"));
    const kept = new SungVerses(dir, () => ({ base, key: "the-key" }), 9, async () => {}, 0);   // "the voice" is 9 bytes
    const [a, b] = sungParts(3);
    const first = kept.ask(a, "a voice", 3);
    await kept.idle();
    kept.ask(b, "a voice", 3);
    await kept.idle();
    expect(kept.byId(first.id)).toBeUndefined();
    expect(existsSync(join(dir, `${first.id}.m4a`))).toBe(false);
  });
  it("says so when no singer is set up", () => {
    const kept = new SungVerses(mkdtempSync(join(tmpdir(), "sung-")), () => null);
    expect(() => kept.ask(sungParts(1)[0], "a voice", 1)).toThrow(/singer/);
  });
});

describe("the app's sung parts (app/sound/sung.ts)", async () => {
  const { sungFiles, sungMissing } = (await import(/* @vite-ignore */ new URL("../../app/sound/sung.ts", import.meta.url).pathname)) as {
    sungFiles(parts: SongPart[], shares: number[], list: { part: string; words: string; sung: { state: string; file: string | null } | null }[]): (string | null)[];
    sungMissing(parts: SongPart[], shares: number[], list: { part: string; words: string; sung: { state: string; file: string | null } | null }[]): number };
  const { withChorus, songOf } = await import("../src/damagotchi/ownsong.js");
  const final = Object.keys(SONGS.chorus ?? {}).find((f) => (SONGS.songs[f] ?? []).length === 3)!;
  const listed = sungParts(final).map((p, i) => ({ part: p.name, words: p.sung.map(([w]) => w).join(" "),
                                                   sung: { state: "ready", file: `/api/sung/${String(i).repeat(32)}.m4a` } }));
  it("sings each whole part over its own, the chorus between the verses", () => {
    const { parts, shares } = withChorus(songOf(final), [1, 1, 1]);
    expect(sungFiles(parts, shares, listed)).toEqual(listed.map((l) => l.sung.file));
  });
  it("leaves a verse still being learned unsung, and a chorus not yet earned out", () => {
    const { parts, shares } = withChorus(songOf(final), [1, 1, 0.5]);
    expect(parts.length).toBe(3);                                    // no chorus until the last verse is whole
    expect(sungFiles(parts, shares, listed)).toEqual([listed[0].sung.file, listed[2].sung.file, null]);
  });
  it("leaves out a part the hub has not sung yet", () => {
    const { parts, shares } = withChorus(songOf(final), [1, 1, 1]);
    const some = listed.map((l, i) => (i === 1 ? { ...l, sung: { state: "making", file: null } } : l));
    expect(sungFiles(parts, shares, some)[1]).toBeNull();
    expect(sungMissing(parts, shares, some)).toBe(1);
  });
  it("counts only the whole parts still to be sung (C-491)", () => {
    const whole = withChorus(songOf(final), [1, 1, 1]), part = withChorus(songOf(final), [1, 1, 0.5]);
    expect(sungMissing(whole.parts, whole.shares, listed)).toBe(0);
    expect(sungMissing(whole.parts, whole.shares, [])).toBe(5);
    expect(sungMissing(part.parts, part.shares, listed.map((l) => ({ ...l, sung: null })))).toBe(2);   // its last verse is still being learned
  });
});
