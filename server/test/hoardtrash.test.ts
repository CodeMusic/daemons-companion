// C-679 (the user, 2026-12-01): RECENTLY DELETED and EARLIER VERSIONS. A file removed from THE HOARD, or a daemon deleted
// from the household's hoard, is kept thirty days -- restored, or deleted now; a file put in again under the same name
// keeps the one before as an earlier version to restore. THE SWEEP lets go of what is older. Tried on the ledger with
// its own clock, and against a real hub for the requests. Synthetic files and saves only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import speciesJson from "../data/species.json" with { type: "json" };
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Hoard, KEEP_GONE_MS } from "../src/hoard/hoard.js";
import type { Who } from "../src/hoard/rules.js";
import * as X from "../src/commons/exchange.js";
import { expFor } from "../src/game/save/growth.js";
import { toB64, tradeRecord } from "../src/game/save/trade.js";
import { buildSave } from "./build_save.js";

const tmp = mkdtempSync(join(tmpdir(), "hoardtrash-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const DAY = 86_400_000;
const ada: Who = { key: "kada000000001", name: "Ada" }, ben: Who = { key: "kben000000001", name: "Ben" };
const bytes = (t: string) => Readable.from([Buffer.from(t)]);

function ledger() {
  let now = 1_800_000_000_000;
  const store = new Store(":memory:"), H = new Hoard(store, join(mkdtempSync(join(tmp, "hub-")), "hoard"), { now: () => now });
  H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 50e6, kind: "extend" });
  return { H, store, tick: (ms: number) => { now += ms; } };
}

describe("RECENTLY DELETED: a removed file is kept thirty days (C-679)", () => {
  it("leaves the lists but keeps its bytes; its owner restores it as it was", async () => {
    const { H } = ledger();
    const f = (await H.take(bytes("a letter"), { name: "letter.txt", share: "household" }, ada)).file;
    const used = H.used();
    H.remove(f.id, ada);
    expect(H.list(ada).map((x) => x.id)).toEqual([]);
    expect(H.list(ben).map((x) => x.id)).toEqual([]);
    expect(H.used()).toBe(used);                                         // the bytes are kept
    expect(() => H.file(f.id, ada)).toThrow(/no such file/);
    expect(H.deleted(ada)).toMatchObject([{ id: f.id, name: "letter.txt", purgeAt: expect.any(Number) }]);
    expect(H.deleted(ben)).toEqual([]);                                  // not his, and he did not remove it
    expect(() => H.restore(f.id, ben)).toThrow(/only its owner/);
    expect(H.restore(f.id, ada).file).toMatchObject({ id: f.id, shareNow: "household" });
    expect(H.list(ben).map((x) => x.id)).toEqual([f.id]);                // shared as before
    expect(H.deleted(ada)).toEqual([]);
  });
  it("is deleted now, or by THE SWEEP after thirty days -- bytes and all", async () => {
    const { H, tick } = ledger();
    const a = (await H.take(bytes("one"), { name: "one.txt" }, ada)).file, b = (await H.take(bytes("two"), { name: "two.txt" }, ada)).file;
    H.remove(a.id, ada); H.remove(b.id, ada);
    expect(H.purge(a.id, ada).ids).toEqual([a.id]);
    expect(H.used()).toBe(3);                                            // "two" is still kept
    tick(KEEP_GONE_MS - 1); expect(H.sweep()).toBe(0);
    expect(H.deleted(ada).map((x) => x.id)).toEqual([b.id]);
    tick(1); expect(H.sweep()).toBe(1);
    expect(H.deleted(ada)).toEqual([]);
    expect(H.used()).toBe(0);
    expect(() => H.restore(b.id, ada)).toThrow(/not in RECENTLY DELETED/);
  });
  it("what was removed is the first to go when THE HOARD is full and clears its oldest", async () => {
    const { H } = ledger();
    H.setPolicy("oldest");
    await H.take(bytes("x".repeat(10)), { name: "old.txt" }, ada);
    const gone = (await H.take(bytes("y".repeat(10)), { name: "gone.txt" }, ada)).file;
    H.remove(gone.id, ada);
    expect(H.makeRoom(50e6 - 15).go).toEqual([gone.id]);               // the removed one, before the oldest that is still there
    expect(H.cleanUp(5, { dry: true })!.ids).toEqual([gone.id]);                // freeing a little frees the removed one first
  });
});

describe("EARLIER VERSIONS: a file put in again under its name (C-679)", () => {
  it("keeps the one before; its owner restores it and the file keeps its id and share", async () => {
    const { H, tick } = ledger();
    const v1 = (await H.take(bytes("draft one"), { name: "story.txt", share: "household" }, ada)).file;
    tick(1000);
    const v2 = (await H.take(bytes("draft two"), { name: "story.txt", share: "household" }, ada)).file;
    expect(H.list(ada).map((x) => x.name)).toEqual(["story.txt"]);     // one file in the list
    expect(H.versions(v2.id, ben)).toMatchObject([{ id: v1.id, size: 9, mine: false }]);   // he may read it, so he sees its versions
    expect(() => H.restoreVersion(v2.id, v1.id, ben)).toThrow(/only its owner/);
    // the very same bytes again make no new version
    expect((await H.take(bytes("draft two"), { name: "story.txt" }, ada)).file.id).toBe(v2.id);
    expect(H.versions(v2.id, ada)).toHaveLength(1);
    const back = H.restoreVersion(v2.id, v1.id, ada).file;
    expect(back).toMatchObject({ id: v2.id, shareNow: "household", size: 9 });
    expect((await H.text(back.sha, back.size)).text).toBe("draft one");
    expect(H.versions(v2.id, ada).map((x) => x.id)).toEqual([v1.id]);  // what it was until now is the earlier version
    // a third upload: both earlier versions follow it; a version deleted now is gone at once
    tick(1000);
    const v3 = (await H.take(bytes("draft three"), { name: "story.txt" }, ada)).file;
    expect(H.versions(v3.id, ada).map((x) => x.id).sort()).toEqual([v1.id, v2.id].sort());
    H.purge(v1.id, ada);
    expect(H.versions(v3.id, ada).map((x) => x.id)).toEqual([v2.id]);
    // removing the file takes its versions with it into RECENTLY DELETED, and back
    H.remove(v3.id, ada);
    expect(H.deleted(ada)).toMatchObject([{ id: v3.id, versions: 1 }]);
    H.restore(v3.id, ada);
    expect(H.versions(v3.id, ada).map((x) => x.id)).toEqual([v2.id]);
  });
  it("only the same person's file, in the same hoard, is replaced", async () => {
    const { H } = ledger();
    await H.take(bytes("ada's"), { name: "notes.txt" }, ada);
    await H.take(bytes("ben's"), { name: "notes.txt" }, ben);
    await H.take(bytes("the house's"), { name: "notes.txt", place: "household" }, ada);
    expect(H.list(ada, "mine").length + H.list(ada, "household").length).toBe(2);
    expect(H.list(ben, "mine")).toHaveLength(1);
  });
  it("an earlier version is let go by THE SWEEP thirty days after it was replaced", async () => {
    const { H, tick } = ledger();
    await H.take(bytes("one"), { name: "a.txt" }, ada);
    const two = (await H.take(bytes("two!"), { name: "a.txt" }, ada)).file;
    tick(KEEP_GONE_MS);
    expect(H.sweep()).toBe(1);
    expect(H.versions(two.id, ada)).toEqual([]);
    expect(H.used()).toBe(4);
  });
});

// ---------------------------------------------------------------- a daemon deleted from the household's hoard
const SPECIES = speciesJson as unknown as Record<string, any>;
const A_ID = 0x00110007;
const save = () => buildSave({ player: "ROVER", trainerId: A_ID, slots: [{ counter: 4, party: [{ personality: 1002, otId: A_ID, species: 4, nickname: SPECIES["4"].name,
  level: 15, exp: expFor(SPECIES["4"].growth ?? 0, 15), hp: 20, maxHP: 20, away: true }] }, { counter: 3, party: [] }] });
let n = 0;
const KEYS: X.Keys = { token: () => `tok${++n}`, hash: (t) => `h:${t}`, password: (pw) => `pw:${pw}`, check: (pw, kept) => kept === `pw:${pw}`, code: () => `CODE${++n}` };
describe("RECENTLY DELETED: a daemon in the household's hoard (C-679)", () => {
  it("only HELD, only by the one who put it in; restored within thirty days, then let go", () => {
    const s = new Store(":memory:");
    const a = X.join(s, KEYS, { name: "ROVER" }, true), b = X.join(s, KEYS, { name: "KIT", code: X.invite(s, KEYS).code });
    if (X.failed(a) || X.failed(b)) throw new Error("join");
    const t = tradeRecord(save(), 1002);
    if (typeof t === "string") throw new Error(t);
    const h = X.toHoard(s, a.player.id, { game: { name: "ROVER", trainerId: A_ID, secretId: 0 }, edition: "CONTENT", record: toB64(t.record) });
    if (X.failed(h)) throw new Error(h.error);
    expect(X.hoardDelete(s, a.player.id, h.id)).toMatchObject({ error: /no one is taking/ });   // still LEAVING its game
    X.written(s, a.player.id, [`${h.id}:give`]);
    expect(X.hoardDelete(s, b.player.id, h.id)).toMatchObject({ error: /you put in/ });
    const t0 = new Date("2026-12-01T00:00:00Z");
    expect(X.hoardDelete(s, a.player.id, h.id, t0)).toMatchObject({ state: "deleted" });
    expect(X.hoardView(s, b.player.id, t0)).toMatchObject({ daemons: [], deleted: [] });
    expect(X.hoardView(s, a.player.id, t0).deleted).toMatchObject([{ id: h.id, personality: 1002 }]);
    expect(X.fromHoard(s, b.player.id, h.id, { game: { name: "KIT", trainerId: 9, secretId: 0 }, edition: "CONTENT" })).toMatchObject({ error: /taken already/ });
    expect(X.hoardRestore(s, a.player.id, h.id, t0)).toMatchObject({ state: "held" });
    expect(X.hoardView(s, b.player.id, t0).daemons.map((d) => d.id)).toEqual([h.id]);
    X.hoardDelete(s, a.player.id, h.id, t0);
    const later = new Date(t0.getTime() + 30 * DAY);
    expect(X.hoardSweep(s, new Date(later.getTime() - 1))).toBe(0);
    expect(X.hoardRestore(s, a.player.id, h.id, later)).toMatchObject({ error: /not in RECENTLY DELETED/ });
    expect(X.hoardSweep(s, later)).toBe(1);
    expect(X.hoardView(s, a.player.id, later)).toMatchObject({ daemons: [], deleted: [] });
    expect(X.hoardPurge(s, a.player.id, h.id)).toMatchObject({ error: /not in RECENTLY DELETED/ });
  });
});

// ---------------------------------------------------------------- the requests, on a real hub
const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const A = "trash-a-key-0123456789abcdef", B = "trash-b-key-0123456789abcdef";
let hub = "";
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
beforeAll(async () => {
  for (const [t, nm] of [[A, "Ada's phone"], [B, "Ben's phone"]]) store.addPhone(t, nm);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await post("/api/engine/hoard/offer", { dir: mkdtempSync(join(tmp, "srv-")), gb: 0.05, kind: "extend" });
});
afterAll(() => { server.close(); });
describe("RECENTLY DELETED and EARLIER VERSIONS, asked of the hub (C-679)", () => {
  it("removes to RECENTLY DELETED, restores, lists and restores a version, deletes now", async () => {
    const v1 = (await upload("first", { name: "song.txt" })).body.file, v2 = (await upload("second", { name: "song.txt" })).body.file;
    let r = await get(`/api/hoard/files/${v2.id}/versions`);
    expect(r.body).toMatchObject({ versions: [{ id: v1.id }], days: 30 });
    expect((await get(`/api/hoard/files/${v2.id}/versions`, B)).status).toBe(403);   // not shared with him
    r = await post(`/api/hoard/files/${v2.id}/versions/${v1.id}/restore`, {});
    expect(r.body.file).toMatchObject({ id: v2.id, size: 5 });
    r = await post(`/api/hoard/files/${v2.id}/remove`, {});
    expect(r.body).toMatchObject({ ok: true, kept: 30 });
    expect((await get("/api/hoard/deleted")).body.files).toMatchObject([{ id: v2.id, versions: 1 }]);
    expect((await post(`/api/hoard/deleted/${v2.id}/restore`, {}, B)).status).toBe(403);
    expect((await post(`/api/hoard/deleted/${v2.id}/restore`, {})).body.file.id).toBe(v2.id);
    await post(`/api/hoard/files/${v2.id}/remove`, {});
    expect((await post(`/api/hoard/deleted/${v2.id}/purge`, {})).body.ids.sort()).toEqual([v1.id, v2.id].sort());
    expect((await get("/api/hoard/deleted")).body.files).toEqual([]);
  });
});
