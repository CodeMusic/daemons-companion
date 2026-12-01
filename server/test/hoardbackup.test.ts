// C-678 (the user, 2026-12-01): BACK UP THIS PHONE, the hub's half. A phone sends its photos into its owner's own hoard,
// kept to themselves; the same bytes already there are never kept twice (said beforehand by the hash, or found when they
// arrive); and the phone backs up only while it is home and charging (rules.ts mayBackUp, which the app runs). Synthetic
// bytes only -- no one's photos.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { mayBackUp } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "hoardbackup-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const shaOf = (t: string) => createHash("sha256").update(t).digest("hex");

describe("when a phone backs itself up (C-678)", () => {
  it("only on, home and charging", () => {
    expect(mayBackUp({ on: false, home: true, charging: true })).toEqual({ ok: false, why: "it is off" });
    expect(mayBackUp({ on: true, home: false, charging: true }).why).toMatch(/home/);
    expect(mayBackUp({ on: true, home: true, charging: false }).why).toMatch(/charging/);
    expect(mayBackUp({ on: true, home: true, charging: true })).toEqual({ ok: true, why: "" });
  });
});

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const A = "backup-a-key-0123456789abcdef", B = "backup-b-key-0123456789abcdef";
let hub = "";
const as = (key: string | null): Record<string, string> => (key ? { authorization: `Bearer ${key}` } : {});
async function get(p: string, key: string | null = A) { const r = await fetch(hub + p, { headers: as(key) }); return { status: r.status, body: (await r.json().catch(() => ({}))) as any }; }
async function post(p: string, b: unknown, key: string | null = A) {
  const r = await fetch(hub + p, { method: "POST", headers: { ...as(key), "content-type": "application/json" }, body: JSON.stringify(b) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}
async function backup(text: string, q: Record<string, string>, key: string | null = A) {
  const r = await fetch(`${hub}/api/hoard/backup?${new URLSearchParams(q)}`, { method: "POST", headers: { ...as(key), "content-type": "image/jpeg" }, body: new TextEncoder().encode(text) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}
beforeAll(async () => {
  for (const [t, nm] of [[A, "Ada's phone"], [B, "Ben's phone"]]) store.addPhone(t, nm);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await post("/api/engine/hoard/offer", { dir: mkdtempSync(join(tmp, "srv-")), gb: 0.01, kind: "extend" });
});
afterAll(() => { server.close(); });

describe("BACK UP THIS PHONE, on the hub (C-678)", () => {
  it("puts a photo in its owner's own hoard, kept to them, a copy", async () => {
    const r = await backup("pixels one", { name: "IMG_0001.JPG", taken: "1764547200000" });
    expect(r.body).toMatchObject({ same: false, file: { name: "IMG_0001.JPG", place: "own", shareNow: "me", how: "copy", mine: true, meta: { backup: true, taken: 1764547200000 } } });
    expect((await get("/api/hoard/files?scope=shared", B)).body.files).toEqual([]);
    expect((await get("/api/hoard/lately", B)).body.lately).toEqual([]);                    // a backup is no one else's news
  });
  it("never keeps the same bytes twice: asked by hash first, or found when they arrive; another name is not a new version", async () => {
    expect((await post("/api/hoard/backup/have", { shas: [shaOf("pixels one"), shaOf("pixels two"), "nonsense"] })).body).toEqual({ have: [shaOf("pixels one")] });
    expect((await post("/api/hoard/backup/have", { shas: [shaOf("pixels one")] }, B)).body).toEqual({ have: [] });   // his own hoard, not hers
    const before = (await get("/api/hoard/files?scope=mine")).body.files.length;
    const again = await backup("pixels one", { name: "IMG_0001 copy.JPG" });                 // the same bytes, sent without a hash
    expect(again.body).toMatchObject({ same: true, file: { name: "IMG_0001.JPG" } });
    const told = await backup("pixels one", { name: "x.jpg", sha: shaOf("pixels one") });   // said by its hash: not even read
    expect(told.body.same).toBe(true);
    expect((await get("/api/hoard/files?scope=mine")).body.files.length).toBe(before);
    // a second photo that happens to share a name is its own file, not an earlier version of the first
    const other = await backup("pixels two", { name: "IMG_0001.JPG" });
    expect(other.body.same).toBe(false);
    expect((await get("/api/hoard/files?scope=mine")).body.files.length).toBe(before + 1);
    // Ben's copy of the same bytes is his own
    expect((await backup("pixels one", { name: "mine.jpg" }, B)).body.same).toBe(false);
  });
  it("a photo removed on purpose is not sent back while it waits in RECENTLY DELETED", async () => {
    const f = (await backup("pixels three", { name: "c.jpg" })).body.file;
    await post(`/api/hoard/files/${f.id}/remove`, {});
    expect((await post("/api/hoard/backup/have", { shas: [shaOf("pixels three")] })).body.have).toEqual([shaOf("pixels three")]);
  });
  it("is the household's members' only", async () => {
    expect((await backup("pixels", { name: "a.jpg" }, null)).status).toBe(403);             // the hub's own machine is no one's phone
  });
});
