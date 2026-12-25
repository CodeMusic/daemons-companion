// C-838, C-837: the app's own code (app/game/save.ts) as a device, against a companion: what is taken, and what is asked.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { savePoint } from "../src/game/mirror.js";
import { sectionChecksum, sectionSize } from "../src/game/save/reader.js";
import { buildSave } from "./build_save.js";

const DISK = vi.hoisted(() => new Map<string, Uint8Array | string>());
const NET = vi.hoisted(() => ({ base: "" }));
vi.mock("../../app/node_modules/expo-file-system", () => {
  const path = (a: any[]) => a.map((x) => (typeof x === "string" ? x : x.uri)).join("/");
  class Directory { uri: string; exists = true; constructor(...a: any[]) { this.uri = path(a); } create() {} }
  class File { uri: string; constructor(...a: any[]) { this.uri = path(a); }
    get exists() { return DISK.has(this.uri); } create() { DISK.set(this.uri, ""); } write(b: any) { DISK.set(this.uri, b); }
    bytesSync() { return DISK.get(this.uri) as Uint8Array; } textSync() { return DISK.get(this.uri) as string; } delete() { DISK.delete(this.uri); } }
  return { Directory, File, Paths: { document: "doc" } };
});
vi.mock("../../app/node_modules/expo-document-picker", () => ({}));
vi.mock("../../app/platform/net", async () => {
  const { refusal } = await import(/* @vite-ignore */ new URL("../../app/platform/refused.ts", import.meta.url).pathname);
  return { ALONE: false, TOKEN: "t", api: async (p: string, b?: unknown) => {
    const r = await fetch(NET.base + p, b ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) } : {}), j = await r.json();
    if (!r.ok) throw refusal(r.status, j);
    return j;
  } };
});

function at(counter: number, minutes: number, player = "ROVER") {
  const u = buildSave({ player, trainerId: 7, slots: [{ counter, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5 }] }, { counter: counter - 1, party: [] }] });
  for (let s = 0; s < 28; s++) {
    const o = s * 0x1000, v = new DataView(u.buffer, u.byteOffset + o, 0x1000);
    if (v.getUint16(0xff4, true) !== 0) continue;
    v.setUint16(0x0e, Math.floor(minutes / 60), true); v.setUint8(0x10, minutes % 60);
    v.setUint16(0xff6, sectionChecksum(u.subarray(o, o + 0x1000), sectionSize(0)), true);
  }
  return u;
}
const sha = (u: Uint8Array) => createHash("sha1").update(u).digest("hex");
const load = () => import(/* @vite-ignore */ new URL("../../app/game/save.ts", import.meta.url).pathname) as Promise<any>;

describe("a device and the companion, one save behind the other (C-838)", () => {
  let server: ReturnType<typeof makeServer>;
  beforeEach(async () => {
    vi.resetModules(); DISK.clear();
    const dir = mkdtempSync(join(tmpdir(), "two-"));
    server?.close();
    server = makeServer({ ...DEFAULTS, database: join(dir, "c.sqlite"), savePath: null as any, edition: "CONTENT" as const });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    NET.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  const hub = async () => (await (await fetch(`${NET.base}/api/save/mirror`)).json()).sha1;
  const send = (u: Uint8Array, more = {}) => fetch(`${NET.base}/api/save/mirror`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ b64: Buffer.from(u).toString("base64"), ...more }) });
  const kept = async (u: Uint8Array) => (await (await fetch(`${NET.base}/api/saves/history`)).json()).trail.some((e: any) => e.sha1 === sha(u));
  const put = (u: Uint8Array) => { DISK.set("doc/daemons.sav", u); };
  const mine = () => sha(DISK.get("doc/daemons.sav") as Uint8Array);

  it("a device with no save takes the companion's, unasked", async () => {
    await send(at(25, 66));
    const s = await load(); await s.mirrorIn();
    expect(mine()).toBe(sha(at(25, 66))); expect(s.twoSaves()).toBeNull();
  });
  it("a device's older save is not taken by the companion; the player is shown both, and takes the companion's", async () => {
    await send(at(25, 66)); put(at(23, 49));
    const s = await load();
    expect(await s.mirrorOut(s.b64Of(at(23, 49)))).toBe(false);
    expect(s.twoSaves()).toMatchObject({ mine: { playTime: "0:49" }, theirs: { playTime: "1:06" } });
    await s.mirrorIn(); expect(mine()).toBe(sha(at(23, 49)));   // nothing moves while the question is open
    await s.takeTheirs();
    expect(mine()).toBe(sha(at(25, 66))); expect(s.twoSaves()).toBeNull(); expect(await kept(at(23, 49))).toBe(true);
  });
  it("or keeps the device's, and every device goes on from it", async () => {
    await send(at(25, 66)); put(at(23, 49));
    const s = await load();
    await s.mirrorOut(s.b64Of(at(23, 49))); await s.sendMine();
    expect(await hub()).toBe(sha(at(23, 49))); expect(await kept(at(25, 66))).toBe(true);
    expect(await s.mirrorOut(s.b64Of(at(24, 52)))).toBe(true);
  });
  it("a device played further on while away is asked about, never replaced by the companion's older one", async () => {
    await send(at(25, 66));
    const s = await load(); await s.mirrorIn();
    put(at(28, 190));                                          // played on, away
    await send(at(26, 70));                                    // and the companion's moved a little
    await s.mirrorIn();
    expect(mine()).toBe(sha(at(28, 190)));
    expect(s.twoSaves()).toMatchObject({ mine: { playTime: "3:10" }, theirs: { playTime: "1:10" } });
    await s.sendMine(); expect(await hub()).toBe(sha(at(28, 190)));
  });
  it("a companion gone back on purpose is followed, unasked", async () => {
    await send(at(25, 66));
    const s = await load(); await s.mirrorIn();
    await send(at(23, 49), { chosen: true });
    await s.mirrorIn(); expect(mine()).toBe(sha(at(23, 49)));
    expect(savePoint(at(23, 49))?.count).toBe(23);
  });

  // ---- C-837: several games on one device --------------------------------------------------------------------------
  const slots = () => import(/* @vite-ignore */ new URL("../../app/game/slots.ts", import.meta.url).pathname) as Promise<any>;
  const hold = (...games: string[]) => { for (const g of games) { DISK.set(`doc/game/${g}.gba`, new Uint8Array(4)); DISK.set(`doc/game/${g}.json`, JSON.stringify({ edition: g.startsWith("content") ? "CONTENT" : "CONTEXT", testing: g.endsWith("testing") })); } };
  const own = (g: string) => { const b = DISK.get(`doc/saves/${g}.sav`); return b ? sha(b as Uint8Array) : null; };
  // the devices share the test's one mocked net; each has its own disk, swapped in for its turn
  const disks: Record<string, Map<string, Uint8Array | string>> = {};
  const as = async (name: string) => { for (const d of Object.values(disks)) if (d.size === 0) d.clear(); const cur = (as as any).now as string | undefined;
    if (cur) disks[cur] = new Map(DISK); DISK.clear(); for (const [k, v] of disks[name] ?? []) DISK.set(k, v); (as as any).now = name; vi.resetModules(); return { s: await load(), k: await slots() }; };
  beforeEach(() => { for (const k of Object.keys(disks)) delete disks[k]; (as as any).now = undefined; });

  it("asks which game the one save is of, copies it there, and leaves the old file", async () => {
    await send(at(6, 20)); hold("context"); put(at(6, 20));
    const s = await load(), k = await slots();
    expect(await s.moving()).toMatchObject({ state: "ask", save: { playTime: "0:20" } });
    expect(k.saveFile("context").uri).toBe("doc/daemons.sav");       // until it is said, the one save
    expect(await s.place("context")).toBe("");
    expect(own("context")).toBe(sha(at(6, 20))); expect(mine()).toBe(sha(at(6, 20)));
    expect(await s.moving()).toEqual({ state: "ready" });
  });
  it("stopped after the copy and before the answer is written, it is asked again and nothing is lost", async () => {
    hold("context"); DISK.set("doc/saves/content.sav", at(6, 20)); DISK.set("doc/saves/context.sav", at(6, 20));
    put(at(7, 30)); await send(at(7, 30));                     // played on since the try that was stopped
    const s = await load();
    expect((await s.moving()).state).toBe("ask"); await s.place("context");
    expect(own("context")).toBe(sha(at(7, 30))); expect(own("content")).toBeNull();
  });
  it("two devices, two games, played in turn and away: each save ends where it was last played", async () => {
    await send(at(6, 20));
    let d = await as("one"); hold("content", "context"); put(at(6, 20)); await d.s.place("context");
    d.k.choosePlaying("context"); d.k.putSave(at(7, 30)); expect(await d.s.mirrorOut(d.s.b64Of(at(7, 30)))).toBe(true);
    d = await as("two"); hold("content", "context"); expect((await d.s.moving()).state).toBe("ready");
    d.k.choosePlaying("content"); await d.s.mirrorIn(); expect(own("content")).toBeNull();
    d.k.putSave(at(1, 2)); expect(await d.s.mirrorOut(d.s.b64Of(at(1, 2)))).toBe(true); expect(d.s.followed()).toBe(false);
    d.k.choosePlaying("context"); await d.s.mirrorIn(); expect(own("context")).toBe(sha(at(7, 30)));
    d.k.putSave(at(8, 45));                                    // away: saved, never sent
    d = await as("one"); d.k.choosePlaying("content"); await d.s.mirrorIn();
    expect(own("content")).toBe(sha(at(1, 2))); expect(own("context")).toBe(sha(at(7, 30)));
    d = await as("two"); await d.s.mirrorIn(); expect(own("context")).toBe(sha(at(8, 45)));
    expect(await d.s.mirrorOut(d.s.b64Of(at(8, 45)))).toBe(true);
    d = await as("one"); d.k.choosePlaying("context"); await d.s.mirrorIn(); expect(own("context")).toBe(sha(at(8, 45)));
  });
  it("the second device to answer is told which answer stands", async () => {
    await send(at(6, 20));
    let d = await as("one"); hold("context"); await d.s.place("context");
    d = await as("two"); hold("content"); put(at(6, 20));
    expect(await d.s.place("content")).toMatch(/CONTEXT/); expect(own("context")).toBe(sha(at(6, 20))); expect(own("content")).toBeNull();
  });
  it("away from the companion, or with an older one, the one save goes on as before", async () => {
    hold("context"); put(at(6, 20));
    const s = await load(), base = NET.base; NET.base = "http://127.0.0.1:1";
    expect((await s.moving()).state).toBe("one"); NET.base = base; expect(mine()).toBe(sha(at(6, 20)));
  });
  it("a testing game starts from a copy only where it has no save, and never the other way", async () => {
    await send(at(6, 20)); hold("context", "context-testing"); put(at(6, 20));
    const s = await load(), k = await slots(); await s.place("context");
    expect(k.copyToTesting("context")).toBe(false);
    expect(k.copyToTesting("context-testing")).toBe(true); expect(own("context-testing")).toBe(sha(at(6, 20)));
    k.choosePlaying("context-testing"); k.putSave(at(9, 99));
    expect(k.copyToTesting("context-testing")).toBe(false); expect(own("context")).toBe(sha(at(6, 20)));
  });
  it("an app from before keeps its game and its ROM: both moved to their own places, the save untouched", async () => {
    const rom = new Uint8Array([1, 2, 3]); put(at(6, 20));
    DISK.set("doc/game/daemons.gba", rom); DISK.set("doc/game/original.gba", new Uint8Array([9]));
    DISK.set("doc/game/game.json", JSON.stringify({ edition: "CONTEXT", release: "1", sha1: "x", from: "LeafGreen.gba", at: "" }));
    const r = await import(/* @vite-ignore */ new URL("../../app/game/rom.ts", import.meta.url).pathname) as any;
    expect(r.heldGame()).toMatchObject({ edition: "CONTEXT", from: "LeafGreen.gba" });
    expect(DISK.get("doc/game/context.gba")).toBe(rom); expect(DISK.has("doc/game/daemons.gba")).toBe(false);
    expect(r.hasOriginal("CONTEXT")).toBe(true); expect(r.hasOriginal("CONTENT")).toBe(false);
    hold("content"); expect(r.heldGames()).toHaveLength(2); expect(r.heldGame().edition).toBe("CONTEXT");
    expect(mine()).toBe(sha(at(6, 20)));
  });

  // ---- found by a review: a save never lands in another game's place, whatever happens meanwhile -------------------
  const own2 = async (g: string) => { const r = await fetch(`${NET.base}/api/save/games/${g}`); return r.ok ? (await r.json()).sha1 : r.status; };
  const give = (g: string, u: Uint8Array, more = {}) => fetch(`${NET.base}/api/save/games/${g}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ b64: Buffer.from(u).toString("base64"), ...more }) });
  const placedIn = async (g: string, u: Uint8Array) => { await send(u); hold("content", "content-testing", "context"); put(u); const s = await load(), k = await slots(); await s.place(g); k.choosePlaying(g); await s.mirrorIn(); return { s, k }; };

  it("the question about one game is answered for that game, though another is played by then", async () => {
    const { s, k } = await placedIn("content", at(6, 20));
    await give("context", at(50, 900));
    k.putSave(at(5, 15), "content"); await s.mirrorOut(s.b64Of(at(5, 15)));
    expect(s.twoSaves("content")).not.toBeNull();
    k.choosePlaying("context"); expect(s.twoSaves()).toBeNull();
    await s.mirrorIn(); expect(own("context")).toBe(sha(at(50, 900)));   // and does not hold the other game up
    await s.sendMine("content");
    expect(await own2("content")).toBe(sha(at(5, 15))); expect(await own2("context")).toBe(sha(at(50, 900)));
  });
  it("an answer from the companion that comes after the game was changed stays in its own game", async () => {
    const { s, k } = await placedIn("content", at(6, 20));
    await give("content-testing", at(9, 90));
    k.choosePlaying("content-testing"); const late = s.mirrorIn(); k.choosePlaying("content"); await late;
    expect(own("content")).toBe(sha(at(6, 20))); expect(own("content-testing")).toBe(sha(at(9, 90)));
    k.putSave(at(7, 30)); const out = s.mirrorOut(s.b64Of(at(7, 30))); k.choosePlaying("context"); await out;
    expect(s.agreed("content")).toBe(sha(at(7, 30))); expect(s.agreed("context")).toBe("");
  });
  it("an answer file cut short costs no save", async () => {
    const { s, k } = await placedIn("content", at(6, 20));
    k.putSave(at(9, 90)); DISK.set("doc/game/placed.json", '{"plac');
    expect(k.placed()).toEqual({ placed: "content", follow: "content" });
    expect((await s.moving()).state).toBe("ready"); expect(own("content")).toBe(sha(at(9, 90)));
    DISK.set("doc/game/placed.json", ""); DISK.set("doc/game/placed-spare.json", "");
    await s.moving(); expect(own("content")).toBe(sha(at(9, 90)));
  });
  it("two adventures: the companion's answer is not this device's, which is asked about by itself", async () => {
    await send(at(6, 20)); await fetch(`${NET.base}/api/save/games/place`, { method: "POST", body: JSON.stringify({ game: "content" }) });
    hold("context"); put(at(8, 40, "OTHER"));
    const s = await load();
    expect(await s.moving()).toMatchObject({ state: "ask", of: "device", save: { playTime: "0:40" } });
    await s.place("context", "device");
    expect(await s.moving()).toEqual({ state: "ready" });
    expect(own("context")).toBe(sha(at(8, 40, "OTHER"))); expect(own("content")).toBeNull(); expect(s.followed("content")).toBe(true);
    expect(await s.mirrorOut(s.b64Of(at(8, 40, "OTHER")))).toBe(true);
    expect(await own2("content")).toBe(sha(at(6, 20))); expect(await own2("context")).toBe(sha(at(8, 40, "OTHER")));
  });
  it("one trainer's release here and testing save there: asked, unless they are the same save", async () => {
    await send(at(6, 20)); await fetch(`${NET.base}/api/save/games/place`, { method: "POST", body: JSON.stringify({ game: "content-testing", follow: "content" }) });
    hold("content"); put(at(30, 900));
    let s = await load(); expect(await s.moving()).toMatchObject({ state: "ask", of: "device" });
    await s.place("content", "device"); expect(own("content")).toBe(sha(at(30, 900))); expect(own("content-testing")).toBeNull();
    DISK.clear(); hold("content"); put(at(6, 20)); s = await load();
    expect((await s.moving()).state).toBe("ready"); expect(own("content-testing")).toBe(sha(at(6, 20)));
  });
  it("a copy is begun only when the companion says it has no save there", async () => {
    const { s } = await placedIn("content", at(6, 20)), base = NET.base;
    await s.noneThere("content-testing"); expect(own("content-testing")).toBeNull();
    NET.base = "http://127.0.0.1:1"; await expect(s.noneThere("content-testing")).rejects.toThrow(/away/); NET.base = base;
    await give("content-testing", at(9, 90)); await s.noneThere("content-testing");
    expect(own("content-testing")).toBe(sha(at(9, 90)));      // its own, taken in: there is nothing to copy
  });
  it("neither placed yet: the companion's is asked about first, then this device's", async () => {
    await send(at(6, 20)); hold("context"); put(at(8, 40, "OTHER"));
    const s = await load();
    expect(await s.moving()).toMatchObject({ state: "ask", of: "companion", save: { playTime: "0:20" } });
    await s.place("content", "companion");
    expect(await s.moving()).toMatchObject({ state: "ask", of: "device" });
    expect(own("context")).toBeNull(); expect(await own2("content")).toBe(sha(at(6, 20)));
  });
  it("answered while alone, then paired with a companion of another adventure: neither is filed as the other", async () => {
    hold("context"); put(at(8, 40, "OTHER"));
    const k = await slots(), s = await load(); k.settlePlace({ placed: "context", follow: "context" });
    await send(at(6, 20));
    expect(await s.moving()).toMatchObject({ state: "ask", of: "companion" });
    await s.place("content", "companion"); await s.moving(); await s.mirrorIn();
    expect(own("context")).toBe(sha(at(8, 40, "OTHER"))); expect(await own2("content")).toBe(sha(at(6, 20)));
    expect(k.placed()).toEqual({ placed: "context", follow: "content" });
  });
  it("another adventure begun on one device is asked about on the others, never taken", async () => {
    const { s, k } = await placedIn("content", at(6, 20));
    await give("context", at(4, 30)); k.choosePlaying("context"); await s.mirrorIn(); expect(own("context")).toBe(sha(at(4, 30)));
    expect((await give("context", at(1, 1, "OTHER"), { startOver: true })).status).toBe(200);
    await s.mirrorIn(); expect(own("context")).toBe(sha(at(4, 30))); expect(s.twoSaves()).toMatchObject({ apart: true });
    await s.sendMine(); expect(await own2("context")).toBe(sha(at(4, 30)));
  });
  it("the followed game's adventure is never replaced from a device: both saves stay", async () => {
    const { s, k } = await placedIn("content", at(6, 20)); k.putSave(at(3, 9, "OTHER")); await send(at(7, 25));
    await s.mirrorIn(); expect(s.twoSaves()).toMatchObject({ apart: true });
    await expect(s.sendMine()).rejects.toThrow(/stays/);
    expect(await own2("content")).toBe(sha(at(7, 25))); expect(own("content")).toBe(sha(at(3, 9, "OTHER")));
  });
  it("answered alone, then a companion with one trainer's testing save: asked, not filed as the release", async () => {
    hold("content"); put(at(10, 300)); const k = await slots(), s = await load(); k.settlePlace({ placed: "content", follow: "content" });
    await send(at(20, 999));
    expect(await s.moving()).toMatchObject({ state: "ask", of: "companion" }); expect(own("content")).toBe(sha(at(10, 300)));
  });
  it("two adventures in one place: neither replaces the other unasked", async () => {
    const { s, k } = await placedIn("content", at(6, 20));
    k.choosePlaying("context"); k.putSave(at(3, 9, "OTHER")); await give("context", at(4, 30));
    await s.mirrorIn();
    expect(s.twoSaves()).toMatchObject({ apart: true }); expect(own("context")).toBe(sha(at(3, 9, "OTHER")));
    await s.sendMine(); expect(await own2("context")).toBe(sha(at(3, 9, "OTHER")));
  });
  it("a game begun while the place was being settled plays on: nothing is moved under it", async () => {
    await send(at(6, 20)); await fetch(`${NET.base}/api/save/games/place`, { method: "POST", body: JSON.stringify({ game: "content" }) });
    hold("content"); put(at(6, 20));
    const s = await load(), k = await slots(); let playing = false;
    const m = s.moving(() => !playing); playing = true;
    expect(await m).toEqual({ state: "one" }); expect(k.placed()).toBeNull();
  });
  it("a companion older than this is never sent a named game's save", async () => {
    const { s, k } = await placedIn("content", at(6, 20)), base = NET.base;
    const { createServer } = await import("node:http"), heard: string[] = [];
    const old = createServer((q, r) => { heard.push(q.url!); r.writeHead(q.url === "/api/save/mirror" ? 200 : 404); r.end(JSON.stringify(q.url === "/api/save/mirror" ? { sha1: "0".repeat(40), b64: "" } : { error: "not found" })); });
    await new Promise<void>((r) => old.listen(0, "127.0.0.1", () => r()));
    NET.base = `http://127.0.0.1:${(old.address() as AddressInfo).port}`;
    k.choosePlaying("content-testing"); k.putSave(at(7, 30));
    expect((await s.moving()).state).toBe("ready");
    expect(await s.mirrorOut(s.b64Of(at(7, 30)))).toBe(false); await s.mirrorIn();
    expect(own("content-testing")).toBe(sha(at(7, 30))); expect(heard).not.toContain("/api/save/mirror");
    NET.base = base; old.close();
  });
});
