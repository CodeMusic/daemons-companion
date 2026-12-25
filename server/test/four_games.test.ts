// C-837: the hub keeps a save per game. Synthetic saves; never the user's own.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { KEEP, recordSave, trail } from "../src/game/savehistory.js";
import { sectionChecksum, sectionSize } from "../src/game/save/reader.js";
import { buildSave } from "./build_save.js";

function at(counter: number, minutes: number, player = "ROVER", away = false) {
  const u = buildSave({ player, trainerId: 7, slots: [{ counter, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, away }] }, { counter: counter - 1, party: [] }] });
  for (let s = 0; s < 28; s++) {
    const o = s * 0x1000, v = new DataView(u.buffer, u.byteOffset + o, 0x1000);
    if (v.getUint16(0xff4, true) !== 0) continue;
    v.setUint16(0x0e, Math.floor(minutes / 60), true); v.setUint8(0x10, minutes % 60);
    v.setUint16(0xff6, sectionChecksum(u.subarray(o, o + 0x1000), sectionSize(0)), true);
  }
  return u;
}
const sha = (u: Uint8Array) => createHash("sha1").update(u).digest("hex");

describe("a save per game (C-837)", () => {
  let dir = "", base = "", server: ReturnType<typeof makeServer>, cfg: any;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "four-"));
    writeFileSync(join(dir, "own.sav"), at(5, 10));
    cfg = { ...DEFAULTS, database: join(dir, "c.sqlite"), savePath: join(dir, "own.sav"), edition: "CONTENT" as const };
    server = makeServer(cfg);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => { server.close(); });
  const post = async (p: string, b: object) => { const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) as any }; };
  const send = (u: Uint8Array, { game, ...more }: any = {}) => post(game ? `/api/save/games/${game}` : "/api/save/mirror", { b64: Buffer.from(u).toString("base64"), ...more });
  const get = async (g = "") => { const r = await fetch(base + (g ? `/api/save/games/${g}` : "/api/save/mirror")); return r.ok ? (await r.json() as any).sha1 : r.status; };
  const games = async () => (await fetch(`${base}/api/save/games`)).json() as any;
  const place = (game: string, more: object = {}) => post("/api/save/games/place", { game, ...more });

  it("before it is said which game the one save is, only the one save is there", async () => {
    await send(at(6, 20));
    expect(await games()).toMatchObject({ placed: null, followed: null, games: [] });
    expect((await send(at(7, 30), { game: "context" })).code).toBe("unplaced");
    expect(await get()).toBe(sha(at(6, 20)));
  });
  it("places the one save, copying it: the old file stays as it was", async () => {
    await send(at(6, 20));
    const before = readFileSync(join(dir, "mirror.sav"));
    expect((await place("context")).status).toBe(200);
    expect(readFileSync(join(dir, "mirror.sav")).equals(before)).toBe(true);
    expect(sha(new Uint8Array(readFileSync(join(dir, "games", "context.sav"))))).toBe(sha(at(6, 20)));
    expect(await games()).toMatchObject({ placed: "context", followed: "context", games: [{ game: "context", name: "ROVER", playTime: "0:20" }] });
    expect((await (await fetch(`${base}/api/today`)).json() as any).edition).toBe("CONTEXT");   // the edition is the followed game's
  });
  it("the first answer stands", async () => {
    await place("context");
    expect((await place("context")).status).toBe(200);
    expect(await place("content")).toMatchObject({ status: 409, code: "placed", placed: "context" });
  });
  it("keeps each game's save apart, and an older app's goes to the followed one", async () => {
    await send(at(6, 20)); await place("context");
    expect((await send(at(2, 3, "NEWBIE"), { game: "content" })).status).toBe(200);
    expect(await get("context")).toBe(sha(at(6, 20))); expect(await get("content")).toBe(sha(at(2, 3, "NEWBIE")));
    expect((await send(at(7, 25))).status).toBe(200);
    expect(await get("context")).toBe(sha(at(7, 25))); expect(await get("content")).toBe(sha(at(2, 3, "NEWBIE")));
    expect(await get("content-testing")).toBe(404);
    expect((await send(at(8, 30), { game: "emerald" })).status).toBe(404);
  });
  it("refuses another trainer's save in a filled place, until told to start over", async () => {
    await place("context"); await send(at(9, 90, "FIRST"), { game: "content" });
    expect(await send(at(1, 1, "SECOND"), { game: "content" })).toMatchObject({ status: 409, code: "other" });
    expect((await send(at(1, 1, "SECOND"), { game: "content", startOver: true })).status).toBe(200);
    expect(await get("content")).toBe(sha(at(1, 1, "SECOND")));
    expect(trail(cfg).some((e) => e.sha1 === sha(at(9, 90, "FIRST")))).toBe(true);
  });
  it("a testing save needs a release to follow, and its daemons home", async () => {
    await send(at(6, 20, "ROVER", true));
    expect((await place("content-testing")).status).toBe(400);
    expect(await place("content-testing", { follow: "content" })).toMatchObject({ status: 409, code: "out" });
    await send(at(7, 21));
    expect((await place("content-testing", { follow: "content" })).status).toBe(200);
    expect(await games()).toMatchObject({ placed: "content-testing", followed: "content" });
    expect(await get("content-testing")).toBe(sha(at(7, 21))); expect(await get("content")).toBe(404);
    // an older app still has that one save, and knows no names: it goes on in the testing game, never into CONTENT
    expect((await send(at(8, 22))).status).toBe(200);
    expect(await get("content-testing")).toBe(sha(at(8, 22))); expect(await get()).toBe(sha(at(8, 22))); expect(await get("content")).toBe(404);
    expect((await send(at(1, 1, "FRESH"), { game: "content" })).status).toBe(200);   // a new adventure begun in the release
  });
  it("another trainer's save never takes the followed game's place, SYNCed yet or not", async () => {
    await send(at(6, 20)); await place("content");
    expect(await send(at(9, 90, "OTHER"), { game: "content" })).toMatchObject({ status: 409, code: "other" });
    expect(await send(at(9, 90, "OTHER"), { game: "content", chosen: true })).toMatchObject({ status: 409, code: "other" });
    expect(await get("content")).toBe(sha(at(6, 20)));
  });
  it("a save kept by name never goes back over another trainer's, and choosing it gives the devices nothing", async () => {
    await send(at(6, 20)); await place("content");
    await send(at(2, 3, "SECOND"), { game: "context" });
    const { id } = await post("/api/saves/keep", { b64: Buffer.from(at(9, 90, "KEPT")).toString("base64"), label: "kept" });
    const e = trail(cfg).find((x) => x.sha1 === sha(at(9, 90, "KEPT")))!;
    expect(await post("/api/saves/history/back", { id: e.id })).toMatchObject({ status: 409, code: "other" });
    expect((await post("/api/save/games/follow", { game: "context" })).status).toBe(200);
    const content = await get("content");                      // as its last SYNC left it
    expect((await post("/api/saves/history/back", { id: e.id })).status).toBe(409);
    expect((await post("/api/saves/choose", { id })).status).toBe(200);
    expect(await get("content")).toBe(content); expect(await get("context")).toBe(sha(at(2, 3, "SECOND")));
  });
  it("a save that was refused a place never goes back over the one that has it", async () => {
    await send(at(6, 20)); await place("content"); await send(at(2, 3, "SECOND"), { game: "context" });
    await send(at(9, 90, "THIRD"), { game: "context" });
    const e = trail(cfg).find((x) => x.sha1 === sha(at(9, 90, "THIRD")))!;
    expect(await post("/api/saves/history/back", { id: e.id })).toMatchObject({ status: 409, code: "other" });
    expect(await get("context")).toBe(sha(at(2, 3, "SECOND")));
  });
  it("a copy in a testing game is behind only its own game's saves", async () => {
    await send(at(30, 300)); await place("content");
    expect((await send(at(3, 5), { game: "content-testing" })).status).toBe(200);
    expect((await send(at(2, 4), { game: "content-testing" })).code).toBe("older");
    expect((await send(at(3, 5))).code).toBe("older");
  });
  it("goes back within the game the save was of", async () => {
    await send(at(30, 300)); await place("content");
    await send(at(3, 5), { game: "content-testing" }); await send(at(4, 9), { game: "content-testing" });
    const e = trail(cfg).find((x) => x.sha1 === sha(at(3, 5)))!;
    expect((await post("/api/saves/history/back", { id: e.id })).status).toBe(200);
    expect(await get("content-testing")).toBe(sha(at(3, 5))); expect(await get("content")).toBe(sha(at(30, 300)));
    expect((await send(at(4, 6), { game: "content-testing" })).status).toBe(200);
  });
  it("a long testing session leaves a release's trail whole", () => {
    const c = { ...cfg, database: ":memory:" };
    for (let i = 1; i <= 5; i++) recordSave(c, at(i, i), "game", "x", "", "content");
    for (let i = 1; i <= KEEP + 20; i++) recordSave(c, at(i % 2 + 1, i % 50), "game", String(i), "", "content-testing");
    expect(trail(c).filter((e) => e.slot === "content")).toHaveLength(5);
    expect(trail(c).filter((e) => e.slot === "content-testing")).toHaveLength(KEEP);
  });
  it("never writes the save it was given", () => { expect(sha(new Uint8Array(readFileSync(join(dir, "own.sav"))))).toBe(sha(at(5, 10))); expect(existsSync(join(dir, "games"))).toBe(false); });

  // ---- the game the companion follows --------------------------------------------------------------------------------
  const follow = (game: string) => post("/api/save/games/follow", { game });
  it("follows only a release that has a save, and only once the one save has its place", async () => {
    expect((await follow("context")).code).toBe("unplaced");
    await place("content");
    expect((await follow("context-testing")).status).toBe(400);
    expect((await follow("context")).code).toBe("empty");
    expect((await follow("content")).status).toBe(200);
  });
  it("does not change while a daemon is out, and names it", async () => {
    await send(at(6, 20, "ROVER", true)); await post("/api/sync", {}); await place("content");
    await send(at(2, 3, "OTHER"), { game: "context" });
    expect(await follow("context")).toMatchObject({ status: 409, code: "out", out: ["PIP"] });
    expect(await games()).toMatchObject({ followed: "content" });
  });
  it("changes with everyone home: the edition, the save read and the game SYNCed all follow, and back again", async () => {
    await send(at(6, 20)); await post("/api/sync", {}); await place("content");
    await send(at(2, 3, "OTHER"), { game: "context" });
    expect(await follow("context")).toMatchObject({ status: 200, followed: "context" });
    const p = await (await fetch(`${base}/api/profile`)).json() as any;
    expect(p).toMatchObject({ name: "OTHER", edition: "CONTEXT", thisGame: true });
    expect((await post("/api/sync", {})).sameGame).toBe(true);
    expect((await follow("content")).status).toBe(200);
    expect((await (await fetch(`${base}/api/profile`)).json() as any)).toMatchObject({ name: "ROVER", edition: "CONTENT", thisGame: true });
  });
  it("coins won are written into the game followed when they were won, once", async () => {
    await send(at(6, 20)); await post("/api/sync", {}); await place("content");
    await send(at(2, 3, "OTHER"), { game: "context" });
    const money = async () => (await (await fetch(`${base}/api/profile`)).json() as any).money;
    const was = await money();
    await post("/api/device/interact", { kind: "casino", detail: "100 a1b2.1 testreel 3" });
    const pending = (await (await fetch(`${base}/api/profile`)).json() as any).casino.pending;
    expect(pending).toBeGreaterThan(0);
    await follow("context"); const other = await money(); await post("/api/sync", {});
    expect(await money()).toBe(other);
    await follow("content"); await post("/api/sync", {});
    expect(await money()).toBe(was + pending);
  });
  it("a game never SYNCed is SYNCed once before the change, so its coins never reach the next game", async () => {
    await send(at(6, 20)); await place("content"); await send(at(2, 3, "OTHER"), { game: "context" });
    await post("/api/device/interact", { kind: "casino", detail: "100 a1b2.1 testreel 3" });
    const money = async () => (await (await fetch(`${base}/api/profile`)).json() as any).money, was = await money();
    expect((await follow("context")).status).toBe(200);
    const other = await money(); await post("/api/sync", {}); expect(await money()).toBe(other);
    await follow("content"); expect(await money()).toBe(was + 100);
  });
  it("with no save in the game it follows, the first release saved is followed; a testing game never is", async () => {
    await place("content-testing", { follow: "content" });
    await send(at(2, 3), { game: "context-testing" }); expect(await games()).toMatchObject({ followed: "content" });
    await send(at(6, 20), { game: "context" }); expect(await games()).toMatchObject({ followed: "context" });
    await send(at(1, 1, "SECOND"), { game: "content" }); expect(await games()).toMatchObject({ followed: "context" });
  });
  it("another adventure takes the followed game's place only when asked plainly, with everyone home, and is SYNCed from then on", async () => {
    await send(at(6, 20, "ROVER", true)); await post("/api/sync", {}); await place("content");
    expect(await send(at(1, 1, "SECOND"), { game: "content", chosen: true })).toMatchObject({ status: 409, code: "other" });
    expect(await send(at(1, 1, "SECOND"), { game: "content", chosen: true, startOver: true })).toMatchObject({ status: 409, code: "out", out: ["PIP"] });
    expect((await (await fetch(`${base}/api/profile`)).json() as any).name).toBe("ROVER");
  });
  it("and once it has it, the old one is kept in the trail", async () => {
    await send(at(6, 20)); await post("/api/sync", {}); await place("content"); const was = await get("content");
    expect((await send(at(1, 1, "SECOND"), { game: "content", chosen: true, startOver: true })).status).toBe(200);
    expect(await (await fetch(`${base}/api/profile`)).json()).toMatchObject({ name: "SECOND", thisGame: true });
    expect(trail(cfg).some((e) => e.sha1 === was)).toBe(true);
    expect((await send(at(9, 90), { game: "content" })).code).toBe("other");
  });
  it("a testing copy of the followed game is never SYNCed", async () => {
    await send(at(6, 20)); await post("/api/sync", {}); await place("content");
    await send(at(6, 20), { game: "content-testing" });
    const was = await get("content-testing");
    await post("/api/sync", {});
    expect(await get("content-testing")).toBe(was);
  });
});

