// C-673 (the user, 2026-11-30): THE AETHER -- the household's own cloud, holding THE HOARD (its files), FIND MY DAEMON
// and FRIENDS. Tried against a real hub with three paired phones (two of the household's members and one more), on a
// synthetic store: no one's real save and no real daemon.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { canCarry, canRead, type HoardFile, type Who } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "aether-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const MB = 1024 * 1024;

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const A = "aether-a-key-0123456789abcdef", B = "aether-b-key-0123456789abcdef";
let hub = "";
beforeAll(async () => {
  for (const [t, n] of [[A, "Ada's phone"], [B, "Ben's phone"]]) store.addPhone(t, n);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });
const as = (key: string | null): Record<string, string> => (key ? { authorization: `Bearer ${key}` } : {});
async function get(p: string, key: string | null = A) { const r = await fetch(hub + p, { headers: as(key) }); return { status: r.status, body: (await r.json().catch(() => ({}))) as any }; }
async function post(p: string, b: unknown, key: string | null = A) {
  const r = await fetch(hub + p, { method: "POST", headers: { ...as(key), "content-type": "application/json" }, body: JSON.stringify(b) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}
async function upload(text: string, q: Record<string, string>, key: string | null = A) {
  const r = await fetch(`${hub}/api/hoard/upload?${new URLSearchParams(q)}`, { method: "POST", headers: { ...as(key), "content-type": "application/octet-stream" }, body: new TextEncoder().encode(text) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}

// ---------------------------------------------------------------- C-639: your own hoard and the household's
const file = (o: Partial<HoardFile> = {}): HoardFile => ({
  id: "f1", sha: "a".repeat(64), size: 100, name: "a.txt", mime: "text/plain", owner: "kada", ownerName: "Ada", added: 1000, share: "me", friend: null,
  until: null, once: false, taken: null, protected: false, how: "copy", kind: "file", of: null, meta: {}, ...o });
const ada: Who = { key: "kada", name: "Ada" }, ben: Who = { key: "kben", name: "Ben" }, link: Who = { key: "", name: "a friend", link: "x" };

describe("THE HOARD: your own and the household's (C-639)", () => {
  it("the household's hoard is every member's to read; a friend's link is not a member", () => {
    const f = file({ place: "household" });
    expect(canRead(f, ben, 2000)).toBe(true);
    expect(canRead(f, link, 2000)).toBe(false);
    expect(canRead(file(), ben, 2000)).toBe(false);                    // your own, kept to yourself
  });
  it("its owner sends a file to the household's; any member takes one into their own; a file shared with you stays its owner's", () => {
    expect(canCarry(file(), ada, "household")).toBe(true);
    expect(canCarry(file(), ben, "household")).toBe(false);
    expect(canCarry(file({ share: "household" }), ben, "own")).toBe(false);
    expect(canCarry(file({ place: "household" }), ben, "own")).toBe(true);
    expect(canCarry(file({ place: "household" }), ada, "household")).toBe(false);    // it is there already
    expect(canCarry(file({ place: "household" }), link, "own")).toBe(false);
  });
  it("copies and moves either way on the hub, back and forth, the bytes kept once", async () => {
    expect((await post("/api/engine/hoard/offer", { dir: tmp, gb: (4 * MB) / 1e9, kind: "extend" })).status).toBe(200);
    const mine = await upload("Ada's list of birds", { name: "birds.txt" });
    expect(mine.status).toBe(200);
    expect(mine.body.file.place).toBe("own");
    const id = mine.body.file.id as string;
    expect((await get(`/api/hoard/files/${id}`, B)).status).toBe(403);                // her own, to herself
    expect((await post(`/api/hoard/files/${id}/carry`, { to: "household", how: "copy" }, B)).status).toBe(403);
    const copy = await post(`/api/hoard/files/${id}/carry`, { to: "household", how: "copy" });
    expect(copy.status).toBe(200);
    expect(copy.body.file).toMatchObject({ place: "household", shareNow: "household", sha: mine.body.file.sha });
    expect((await get(`/api/hoard/files/${copy.body.file.id}`, B)).body.file.name).toBe("birds.txt");
    const used = (await get("/api/hoard")).body.used;
    expect(used).toBe(mine.body.file.size);                                          // a copy is a second row over the same bytes
    // Ben takes the household's copy into his own, as the file itself: it leaves the household's
    const took = await post(`/api/hoard/files/${copy.body.file.id}/carry`, { to: "own", how: "move" }, B);
    expect(took.body.file).toMatchObject({ place: "own", mine: true, ownerName: "Ben's phone", shareNow: "me" });
    expect((await get("/api/hoard/files?scope=household")).body.files).toEqual([]);
    expect((await get(`/api/hoard/files/${copy.body.file.id}`)).status).toBe(403);    // Ben's now, kept to himself
    // and back again: Ben moves it to the household's, Ada copies it into her own
    expect((await post(`/api/hoard/files/${copy.body.file.id}/carry`, { to: "household", how: "move" }, B)).body.file.place).toBe("household");
    const back = await post(`/api/hoard/files/${copy.body.file.id}/carry`, { to: "own", how: "copy" });
    expect(back.body.file).toMatchObject({ place: "own", mine: true });
    expect((await get("/api/hoard/files?scope=household", B)).body.files.map((f: any) => f.id)).toEqual([copy.body.file.id]);
    expect((await get("/api/hoard/files?scope=mine")).body.files.length).toBe(2);
    // a file in the household's hoard is shared as the household's, not otherwise
    expect((await post(`/api/hoard/files/${copy.body.file.id}`, { share: "me" }, B)).status).toBe(409);
  });
  it("a file can be put straight into the household's hoard", async () => {
    const r = await upload("the household's shopping", { name: "shop.txt", place: "household", share: "me" }, B);
    expect(r.body.file).toMatchObject({ place: "household", shareNow: "household" });
    expect((await get(`/api/hoard/files/${r.body.file.id}`)).status).toBe(200);
  });
});
