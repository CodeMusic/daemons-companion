// C-838: the app's own code (app/game/save.ts) as a device, against a companion: what is taken, and what is asked.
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
  class Directory { uri: string; constructor(...a: any[]) { this.uri = path(a); } }
  class File { uri: string; constructor(...a: any[]) { this.uri = path(a); }
    get exists() { return DISK.has(this.uri); } create() { DISK.set(this.uri, ""); } write(b: any) { DISK.set(this.uri, b); }
    bytesSync() { return DISK.get(this.uri) as Uint8Array; } textSync() { return DISK.get(this.uri) as string; } }
  return { Directory, File, Paths: { document: "doc" } };
});
vi.mock("../../app/platform/net", async () => {
  const { refusal } = await import(/* @vite-ignore */ new URL("../../app/platform/refused.ts", import.meta.url).pathname);
  return { ALONE: false, TOKEN: "t", api: async (p: string, b?: unknown) => {
    const r = await fetch(NET.base + p, b ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) } : {}), j = await r.json();
    if (!r.ok) throw refusal(r.status, j);
    return j;
  } };
});

function at(counter: number, minutes: number) {
  const u = buildSave({ player: "ROVER", trainerId: 7, slots: [{ counter, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5 }] }, { counter: counter - 1, party: [] }] });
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
});
