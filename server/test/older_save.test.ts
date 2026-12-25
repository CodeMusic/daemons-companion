// C-838: a save never goes backwards without the player being asked. Synthetic saves; never the user's own.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { behind, savePoint } from "../src/game/mirror.js";
import { sectionChecksum, sectionSize } from "../src/game/save/reader.js";
import { buildSave } from "./build_save.js";

// one game at its `counter`th save, `minutes` played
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
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");

describe("which save is further on", () => {
  it("reads a save's own count and its play time", () => expect(savePoint(at(25, 66))).toMatchObject({ count: 25, seconds: 66 * 60 }));
  it("fewer saves is behind, and so is less play time at the same count (a fork)", () => {
    const p = (count: number, seconds: number) => ({ count, seconds });
    expect(behind(p(23, 48), p(25, 66))).toBe(true);
    expect(behind(p(25, 64), p(25, 66))).toBe(true);
    expect(behind(p(27, 60), p(25, 66))).toBe(true);
    expect(behind(p(25, 66), p(25, 66))).toBe(false);
    expect(behind(p(26, 70), p(25, 66))).toBe(false);
  });
});

describe("the companion's copy never goes backwards unasked", () => {
  const dir = mkdtempSync(join(tmpdir(), "older-")), own = join(dir, "own.sav");
  writeFileSync(own, at(23, 48));
  const server = makeServer({ ...DEFAULTS, database: join(dir, "c.sqlite"), savePath: own, edition: "CONTENT" as const });
  let base = "";
  beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r())); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
  afterAll(() => server.close());
  const post = (p: string, b: object) => fetch(`${base}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const mirror = async () => (await (await fetch(`${base}/api/save/mirror`)).json()).sha1;
  const mirrorOff = () => post("/api/settings", { savePath: own });

  it("gives a new device the newest save, not SETTINGS' older one, once the mirror is off (what happened on 2026-12-25)", async () => {
    expect((await post("/api/save/mirror", { b64: b64(at(25, 66)) })).status).toBe(200);
    await mirrorOff();
    expect(await mirror()).toBe(sha(at(25, 66)));
  });
  it("refuses an older save, says which is which, and keeps it in the trail", async () => {
    const r = await post("/api/save/mirror", { b64: b64(at(23, 49)) }), j = await r.json();
    expect(r.status).toBe(409);
    expect(j).toMatchObject({ code: "older", yours: { playTime: "0:49" }, newest: { playTime: "1:06" } });
    expect(j.error).not.toMatch(/another game/);            // an older app reads those words as a different game
    expect((await (await fetch(`${base}/api/saves/history`)).json()).trail[0]).toMatchObject({ kind: "set-aside", playTime: "0:49" });
    expect(await mirror()).toBe(sha(at(25, 66)));
  });
  it("refuses a fork at the same count with less play", async () => {
    expect((await post("/api/save/mirror", { b64: b64(at(25, 64)) })).status).toBe(409);
  });
  it("takes the next save on from the newest", async () => {
    expect((await post("/api/save/mirror", { b64: b64(at(26, 70)), base: sha(at(25, 66)) })).status).toBe(200);
  });
  it("takes an older one the player chose, and goes on from there", async () => {
    expect((await post("/api/save/mirror", { b64: b64(at(23, 49)), base: "0".repeat(40), chosen: true })).status).toBe(200);
    expect(await mirror()).toBe(sha(at(23, 49)));
    expect((await post("/api/save/mirror", { b64: b64(at(24, 52)), base: sha(at(23, 49)) })).status).toBe(200);
  });
  it("goes on from an earlier save gone back to on purpose", async () => {
    const t = (await (await fetch(`${base}/api/saves/history`)).json()).trail, first = t.find((e: any) => e.playTime === "0:49");
    expect((await post("/api/saves/history/back", { id: first.id })).status).toBe(200);
    expect((await post("/api/save/mirror", { b64: b64(at(24, 50)), base: first.sha1 })).status).toBe(200);
  });
  it("never lets a choice bring in another game, and never writes the user's own file", async () => {
    expect((await post("/api/sync", {})).status).toBe(200);  // the companion follows this game from its first SYNC (C-22)
    expect((await post("/api/save/mirror", { b64: b64(at(90, 600, "IPAD")), chosen: true })).status).toBe(409);
    expect(readFileSync(own).equals(Buffer.from(at(23, 48)))).toBe(true);
  });
});
