// C-680 (the user, 2026-12-01): ROOM and LATELY. ROOM says how much each member's own hoard and the household's take,
// what is free in THE HOARD and on the hub's own disk (read by api.ts); LATELY is what was put in, made or shared where
// someone besides its owner may open it -- each item only to those who may read it, never who opened what. Tried on the
// ledger and against a real hub. Synthetic files only.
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
import type { Who } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "aetherroom-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const ada: Who = { key: "kada000000001", name: "Ada" }, ben: Who = { key: "kben000000001", name: "Ben" }, cy: Who = { key: "kcy0000000001", name: "Cy" };
const bytes = (t: string) => Readable.from([Buffer.from(t)]);
function ledger() {
  let now = 1_800_000_000_000;
  const H = new Hoard(new Store(":memory:"), join(mkdtempSync(join(tmp, "hub-")), "hoard"), { now: () => now });
  H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 2e6, kind: "extend" });
  return { H, tick: (ms = 1000) => { now += ms; } };
}

describe("ROOM (C-680)", () => {
  it("each member's own hoard and the household's, by name; a blob kept once is counted once; what RECENTLY DELETED keeps", async () => {
    const { H } = ledger();
    H.hubDisk = () => ({ free: 5e9, total: 8e9 });
    const a = (await H.take(bytes("aaaaaaaaaa"), { name: "a.txt" }, ada)).file;              // 10
    await H.take(bytes("aaaaaaaaaa"), { name: "a-again.txt" }, ada);                         // the same bytes: kept once
    await H.take(bytes("bbbbb"), { name: "b.txt" }, ben);                                    // 5
    await H.take(bytes("hhh"), { name: "h.txt", place: "household" }, ben);                  // 3, the household's
    const gone = (await H.take(bytes("gggg"), { name: "g.txt" }, ada)).file;                 // 4, then removed
    H.remove(gone.id, ada);
    const r = H.roomOf(ada);
    expect(r).toMatchObject({ capacity: 2e6, used: 22, free: 2e6 - 22, kept: 4, hub: { free: 5e9, total: 8e9 }, household: { bytes: 3, files: 1 } });
    expect(r.members).toEqual([{ name: "Ada", bytes: 10, files: 2, kept: 4, mine: true }, { name: "Ben", bytes: 5, files: 1, kept: 0, mine: false }]);
    expect(JSON.stringify(r)).not.toContain(ada.key);                                       // names, never keys
    void a;
  });
});

describe("LATELY (C-680)", () => {
  it("what reached someone besides its owner, the latest first, each only to those who may read it", async () => {
    const { H, tick } = ledger();
    await H.take(bytes("private"), { name: "mine-only.txt" }, ada); tick();                  // kept to herself: not news
    const house = (await H.take(bytes("for all"), { name: "house.txt", place: "household" }, ada)).file; tick();
    const later = (await H.take(bytes("later"), { name: "later.txt" }, ben)).file; tick();
    H.change(later.id, { share: "household" }, ben); tick();                                 // shared after it was put in
    await H.take(bytes("to ada"), { name: "secret.txt", share: "friends", friends: "f1" }, { ...ben, friends: [] }).catch(() => null);
    const toCy = (await H.take(bytes("cy only"), { name: "cy.txt", share: "friend", friend: "Cy" }, ben)).file; tick();
    void toCy;
    const seenByAda = H.lately(ada);
    expect(seenByAda.map((e) => [e.what, e.name, e.by])).toEqual([["shared", "later.txt", "Ben"], ["added", "later.txt", "Ben"], ["added", "house.txt", "Ada"]]);
    expect(seenByAda.find((e) => e.name === "house.txt")).toMatchObject({ mine: true, place: "household" });
    expect(H.lately(cy).map((e) => e.name)).toEqual(["later.txt", "later.txt", "house.txt"]);   // the household's; not a link's file
    expect(H.lately(ben).map((e) => e.name)).toContain("cy.txt");                            // its owner sees what they shared
    expect(H.lately(ben, 1)).toHaveLength(1);
    void house;
  });
  it("a file removed is no longer news", async () => {
    const { H } = ledger();
    const f = (await H.take(bytes("x"), { name: "x.txt", share: "household" }, ada)).file;
    expect(H.lately(ben)).toHaveLength(1);
    H.remove(f.id, ada);
    expect(H.lately(ben)).toEqual([]);
  });
});

// ---------------------------------------------------------------- the requests
const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const A = "room-a-key-0123456789abcdef", B = "room-b-key-0123456789abcdef";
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
describe("ROOM and LATELY, asked of the hub (C-680)", () => {
  it("answers a member, the hub's own disk read by api.ts", async () => {
    await fetch(`${hub}/api/hoard/upload?name=n.txt&place=household`, { method: "POST", headers: as(A), body: new TextEncoder().encode("hello") });
    const room = (await get("/api/hoard/room", B)).body;
    expect(room).toMatchObject({ used: 5, household: { bytes: 5, files: 1 }, members: [] });
    expect(room.hub.total).toBeGreaterThan(0);
    expect(room.hub.free).toBeGreaterThan(0);
    expect((await get("/api/hoard/lately", B)).body.lately).toMatchObject([{ what: "added", name: "n.txt", by: "Ada's phone", mine: false }]);
    expect((await get("/api/hoard/room", null)).status).toBe(200);                         // the hub's own machine
  });
});
