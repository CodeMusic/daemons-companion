// C-677 (the user, 2026-12-01): TIME CAPSULES. A share may carry the day it opens: until then whoever it is shared with
// sees its name and that day only, and cannot have it -- not its bytes, its words, its doors or its link's download; its
// owner always can. From that day it opens as any share does. Tried on the rules, the ledger with its own clock, and a
// real hub. Synthetic files only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Hoard } from "../src/hoard/hoard.js";
import { canKnow, canRead, endsShare, opensOf, sealed, type HoardFile, type Who } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "hoardcapsule-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const DAY = 86_400_000;
const ada: Who = { key: "kada000000001", name: "Ada" }, ben: Who = { key: "kben000000001", name: "Ben" };
const file = (o: Partial<HoardFile> = {}): HoardFile => ({
  id: "f1", sha: "a".repeat(64), size: 100, name: "a.txt", mime: "text/plain", owner: ada.key, ownerName: "Ada", added: 1000, share: "household", friend: null,
  until: null, once: false, taken: null, protected: false, how: "copy", kind: "file", of: null, meta: {}, ...o });

describe("TIME CAPSULES: the rules (C-677)", () => {
  it("shut to all but its owner until the day it opens; known of, never read", () => {
    const f = file({ opensAt: 5000 });
    expect(sealed(f, 4999)).toBe(true);
    expect(canRead(f, ada, 4999)).toBe(true);
    expect(canRead(f, ben, 4999)).toBe(false);
    expect(canKnow(f, ben, 4999)).toBe(true);
    expect(canRead(f, ben, 5000)).toBe(true);
    expect(canKnow(file({ share: "me", opensAt: 5000 }), ben, 1)).toBe(false);          // not shared with him at all
    expect(canRead(file({ place: "household", opensAt: 5000 }), ben, 1)).toBe(false);   // the household's hoard waits too
    expect(endsShare(file({ once: true, opensAt: 5000 }), ben, 1)).toBe(false);
  });
  it("opens on a day said, in the future, within fifty years", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    expect(opensOf("2027-06-01", now)).toBe(Date.parse("2027-06-01"));
    expect(opensOf(undefined, now)).toBeNull();
    expect(opensOf("", now)).toBeNull();
    expect(opensOf("2020-01-01", now)).toMatch(/still to come/);
    expect(opensOf("2099-01-01", now)).toMatch(/fifty years|50 years/);
    expect(opensOf("someday", now)).toMatch(/say the day/);
  });
});

describe("TIME CAPSULES on the ledger (C-677)", () => {
  it("lists its name and day to the one it is for, and nothing of what is in it; opens on its day", async () => {
    let now = Date.parse("2026-12-01T00:00:00Z");
    const H = new Hoard(new Store(":memory:"), join(mkdtempSync(join(tmp, "hub-")), "hoard"), { now: () => now });
    H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 2e6, kind: "extend" });
    const f = (await H.take(Readable.from([Buffer.from("happy birthday")]), { name: "for ben.txt", share: "household", opens: "2027-01-01", minutes: 60 }, ada)).file;
    expect(f).toMatchObject({ opensAt: Date.parse("2027-01-01"), sealed: true, until: Date.parse("2027-01-01") + 3_600_000 });   // a limited time counts from the day it opens
    const seen = H.list(ben);
    expect(seen).toEqual([expect.objectContaining({ id: f.id, name: "for ben.txt", ownerName: "Ada", opensAt: Date.parse("2027-01-01"), sealed: true, size: 0, sha: "", mime: "" })]);
    expect(H.peek(f.id, ben)).toMatchObject({ sealed: true, size: 0 });
    expect(() => H.file(f.id, ben)).toThrow(/time capsule: it opens 2027-01-01/);
    expect(() => H.sources(f.id, ben, "127.0.0.1")).toThrow(/time capsule/);
    expect(H.lately(ben)).toMatchObject([{ name: "for ben.txt", what: "added" }]);
    expect(H.list(ada)[0]).toMatchObject({ sealed: true, size: 14 });                    // its owner always has it
    now = Date.parse("2027-01-01");
    expect(H.list(ben)[0]).toMatchObject({ sealed: false, size: 14 });
    expect((await H.text(H.file(f.id, ben).sha, 14)).text).toBe("happy birthday");
    // its owner moves the day, or opens it now by sharing it again with none
    H.change(f.id, { share: "household", opens: "2027-06-01" }, ada);
    expect(H.list(ben)[0]).toMatchObject({ sealed: true });
    expect(() => H.change(f.id, { share: "household", opens: "2026-01-01" }, ada)).toThrow(/still to come/);
    H.change(f.id, { share: "household" }, ada);
    expect(H.list(ben)[0]).toMatchObject({ sealed: false });
  });
});

// ---------------------------------------------------------------- the requests, and a friend's link
const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const A = "capsule-a-key-0123456789abcdef", B = "capsule-b-key-0123456789abcdef";
let hub = "";
const as = (key: string | null): Record<string, string> => (key ? { authorization: `Bearer ${key}` } : {});
async function get(p: string, key: string | null = A) { const r = await fetch(hub + p, { headers: as(key) }); return { status: r.status, body: (await r.json().catch(() => ({}))) as any }; }
async function post(p: string, b: unknown, key: string | null = A) {
  const r = await fetch(hub + p, { method: "POST", headers: { ...as(key), "content-type": "application/json" }, body: JSON.stringify(b) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}
beforeAll(async () => {
  for (const [t, nm] of [[A, "Ada's phone"], [B, "Ben's phone"]]) store.addPhone(t, nm);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await post("/api/engine/hoard/offer", { dir: mkdtempSync(join(tmp, "srv-")), gb: 0.01, kind: "extend" });
});
afterAll(() => { server.close(); });
describe("TIME CAPSULES, asked of the hub (C-677)", () => {
  it("a capsule put in shows its name and day; its bytes, text and link's download wait for the day", async () => {
    const opens = new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10);
    const up = await fetch(`${hub}/api/hoard/upload?${new URLSearchParams({ name: "later.txt", share: "household", opens })}`, { method: "POST", headers: as(A), body: new TextEncoder().encode("not yet") });
    const f = ((await up.json()) as any).file;
    expect(f.sealed).toBe(true);
    expect((await get(`/api/hoard/files/${f.id}`, B)).body.file).toMatchObject({ name: "later.txt", sealed: true, size: 0 });
    expect((await get(`/api/hoard/files/${f.id}/text`, B)).status).toBe(403);
    expect((await get(`/api/hoard/files/${f.id}/sources`, B)).body.error).toMatch(/opens/);
    expect((await get(`/api/hoard/files/${f.id}/text`)).body.text).toBe("not yet");     // its owner
    expect((await get("/api/hoard/files?doors=1", B)).body.files).toMatchObject([{ id: f.id, sealed: true, door: null }]);
    // a friend's link: its page says when; its download waits
    const r = await post(`/api/hoard/files/${f.id}`, { share: "friend", friend: "Cy", opens });
    const link = r.body.link as string;
    const page = await fetch(hub + link);
    expect(await page.text()).toMatch(new RegExp(`opens on ${opens}`));
    expect((await fetch(`${hub}${link}/file`)).status).toBe(403);
    expect((await post(`/api/hoard/files/${f.id}`, { share: "friend", friend: "Cy", opens: "1999-01-01" })).status).toBe(400);
  });
});
