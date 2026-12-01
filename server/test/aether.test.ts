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

// ---------------------------------------------------------------- C-644: friends by invite code
describe("FRIENDS by invite code (C-644)", () => {
  it("a code entered once makes a lasting friend; a file shared with named friends opens for them and nobody else", async () => {
    const C = "aether-c-key-0123456789abcdef";
    store.addPhone(C, "Cy's phone");
    const inv = await post("/api/aether/friends/invite", {});
    expect(inv.body.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect((await post("/api/aether/friends/enter", { code: inv.body.code })).status).toBe(400);      // your own code
    const met = await post("/api/aether/friends/enter", { code: `${inv.body.code.slice(0, 4)} ${inv.body.code.slice(4).toLowerCase()}` }, B);
    expect(met.body.friend).toMatchObject({ name: "Ada's phone", household: true, mine: false });
    expect((await post("/api/aether/friends/enter", { code: inv.body.code }, C)).status).toBe(404);     // entered once
    const mine = (await get("/api/aether/friends")).body.friends;
    expect(mine).toEqual([expect.objectContaining({ name: "Ben's phone", mine: true })]);
    // a file of Ada's shared with Ben by name: Ben opens it, Cy (household, not named) does not
    expect((await upload("for no one", { name: "x.txt", share: "friends", friends: "fnotreal" })).status).toBe(400);
    const f = await upload("the secret of the good soup", { name: "soup.txt", share: "friends", friends: mine[0].id });
    expect(f.body.file).toMatchObject({ share: "friends", friends: [mine[0].id] });
    expect((await get(`/api/hoard/files/${f.body.file.id}`, B)).body.file).toMatchObject({ name: "soup.txt", friends: [] });   // not who else
    expect((await get(`/api/hoard/files/${f.body.file.id}`, C)).status).toBe(403);
    // revoked by either side: it opens for neither friendship any more
    expect((await post("/api/aether/friends/revoke", { id: mine[0].id }, B)).body.friends).toEqual([]);
    expect((await get(`/api/hoard/files/${f.body.file.id}`, B)).status).toBe(403);
    expect((await get(`/api/hoard/files/${f.body.file.id}`)).status).toBe(200);                       // still its owner's
  });
  it("someone from outside enters a code with a name and is handed a lasting key of their own", async () => {
    const { Friends } = await import("../src/aether/friends.js");
    const s = new Store(":memory:"), F = new Friends(s);
    const { code } = F.invite({ key: "kada", name: "Ada" });
    const r = F.enter(code, null, "Dee");
    expect(r.friend).toMatchObject({ name: "Ada", household: true, mine: false });
    expect(r.key).toMatch(/^[A-Za-z0-9_-]{30,}$/);
    expect(F.byKey(r.key!)).toEqual({ name: "Dee", friends: [r.friend.id] });
    expect(F.of({ key: "kada", name: "Ada" })).toEqual([expect.objectContaining({ name: "Dee", household: false, mine: true })]);
    expect(canRead(file({ share: "friends", friends: [r.friend.id] }), { key: "", name: "Dee", friends: F.byKey(r.key!)!.friends }, 2000)).toBe(true);
    F.revoke(r.friend.id, { key: "kada", name: "Ada" });
    expect(F.byKey(r.key!)).toBeNull();
  });
});

// ---------------------------------------------------------------- C-642: FIND MY DAEMON
// THE AETHER's requests asked directly, with a synthetic household: two daemons away, a watch with a fix and a phone without
import { aetherApi, type FindIn } from "../src/aether/http.js";
import { findMy } from "../src/aether/findmy.js";
const fakeIn = (): FindIn => ({
  away: [{ personality: 11, species: 4, nickname: "EMBER", name: "EMBER", level: 9 }, { personality: 22, species: 7, nickname: "TIDE", name: "TIDE", level: 5 },
         { personality: 33, species: 1, nickname: "MOSS", name: "MOSS", level: 3 }],
  byDevice: { "t-watch-ultra-aaaaaa": { personality: 11, species: 4, nickname: "EMBER", name: "EMBER", level: 9 },
              "iphone-widget-bbbbbb": { personality: 22, species: 7, nickname: "TIDE", name: "TIDE", level: 5 } },
  devices: [{ id: "t-watch-ultra-aaaaaa", kind: "t-watch-ultra", name: "the watch", lastSeen: "2026-11-30T10:00:00.000Z", battery: { percent: 80, charging: false } },
            { id: "iphone-widget-bbbbbb", kind: "iphone-widget", name: "the phone", lastSeen: "2026-11-30T10:05:00.000Z", battery: null }],
  fixes: [{ at: "2026-11-30T09:00:00.000Z", lat: 10.5, lon: 20.5, metres: 30, device: "t-watch-ultra-aaaaaa" },
          { at: "2026-11-30T09:30:00.000Z", lat: 10.6, lon: 20.6, metres: 12, device: "t-watch-ultra-aaaaaa" }],
});
async function ask(A: Parameters<typeof aetherApi>[0], method: string, path: string, who: Who | null, body: unknown = {}) {
  let status = 0, out: any = null;
  await aetherApi(A, {} as never, {} as never, { method, path, url: new URL(`http://x${path}`), relayed: false, asker: "127.0.0.1", key: null, who,
    send: (_r, s, d) => { status = s; out = d; }, body: async () => body });
  return { status, body: out };
}
describe("FIND MY DAEMON (C-642)", () => {
  const s = new Store(":memory:");
  const A = { friends: null as never, store: s, find: fakeIn, keeper: (w: Who) => w.key === "kada" };
  it("lists a daemon no one owns with no place, to be claimed; once claimed, only its owner sees where it is", async () => {
    let r = await ask(A, "GET", "/api/aether/find", ada);
    expect(r.body.daemons.map((d: any) => [d.nickname, d.claimable, d.place])).toEqual([["EMBER", true, null], ["MOSS", true, null], ["TIDE", true, null]]);
    r = await ask(A, "POST", "/api/aether/find/claim", ada, { personality: 11 });
    const ember = r.body.daemons.find((d: any) => d.personality === 11);
    expect(ember).toMatchObject({ mine: true, claimable: false, place: { lat: 10.6, lon: 20.6, metres: 12, by: "the watch" }, canAct: true });
    expect(ember.on[0]).toMatchObject({ name: "the watch", battery: { percent: 80 } });
    expect((await ask(A, "POST", "/api/aether/find/claim", ben, { personality: 11 })).status).toBe(409);       // not taken from her
    expect((await ask(A, "GET", "/api/aether/find", ben)).body.daemons.map((d: any) => d.nickname)).toEqual(["MOSS", "TIDE"]);   // not even listed
  });
  it("shown to the household, a member sees it too -- never a friend, never a link", async () => {
    await ask(A, "POST", "/api/aether/find/show", ada, { personality: 11, household: true });
    const seen = (await ask(A, "GET", "/api/aether/find", ben)).body.daemons.find((d: any) => d.personality === 11);
    expect(seen).toMatchObject({ mine: false, owner: "Ada", shown: true, place: { lat: 10.6 } });
    expect((await ask(A, "GET", "/api/aether/find", { key: "", name: "Dee", friends: ["f1"] })).body.daemons).toEqual([]);
    expect((await ask(A, "GET", "/api/aether/find", link)).body.daemons).toEqual([]);
    expect((await ask(A, "POST", "/api/aether/find/show", ben, { personality: 11, household: false })).status).toBe(403);
  });
  it("a daemon on no device is at the hub, on the map only once a keeper says where home is", async () => {
    await ask(A, "POST", "/api/aether/find/claim", ben, { personality: 33 });
    let moss = (await ask(A, "GET", "/api/aether/find", ben)).body.daemons.find((d: any) => d.personality === 33);
    expect(moss).toMatchObject({ atHub: true, place: null, canAct: false });
    expect((await ask(A, "POST", "/api/aether/find/home", ben, { lat: 1, lon: 2 })).status).toBe(403);
    expect((await ask(A, "POST", "/api/aether/find/home", ada, { lat: 0, lon: 0 })).status).toBe(400);
    await ask(A, "POST", "/api/aether/find/home", ada, { lat: 10.55, lon: 20.55 });
    moss = (await ask(A, "GET", "/api/aether/find", ben)).body.daemons.find((d: any) => d.personality === 33);
    expect(moss.place).toMatchObject({ lat: 10.55, lon: 20.55, by: "the hub" });
    // its owner lets it go: no one's again
    await ask(A, "POST", "/api/aether/find/letgo", ben, { personality: 33 });
    expect((await ask(A, "GET", "/api/aether/find", ada)).body.daemons.find((d: any) => d.personality === 33)).toMatchObject({ claimable: true, place: null });
  });
  it("is the same answer as the plain rule, and a phone's own widget with no GNSS is listed by when it was heard", () => {
    const i = fakeIn();
    const l = findMy({ ...i, owning: { owners: { "22": "kben" }, shown: {}, names: { "22": "Ben" } }, who: ben, home: null, lost: {}, sounding: {}, now: new Date() });
    const tide = l.find((d) => d.personality === 22)!;
    expect(tide).toMatchObject({ mine: true, place: null, atHub: false, canAct: true });
    expect(tide.on[0]).toMatchObject({ name: "the phone", lastSeen: "2026-11-30T10:05:00.000Z" });
  });
});

// ---------------------------------------------------------------- C-675: PLAY A SOUND and LOST
import { deviceState } from "../src/api.js";
import { findAsked, lostOf } from "../src/where.js";
describe("FIND MY DAEMON: PLAY A SOUND and LOST (C-675)", () => {
  const s = new Store(":memory:");
  const A = { friends: null as never, store: s, find: fakeIn, keeper: () => false };
  it("a sound rides FIND to every device that carries it; LOST rides the device's own state until it is found", async () => {
    await ask(A, "POST", "/api/aether/find/claim", ada, { personality: 11 });
    expect((await ask(A, "POST", "/api/aether/find/sound", ben, { personality: 11 })).status).toBe(404);          // not his to see
    let r = await ask(A, "POST", "/api/aether/find/sound", ada, { personality: 11 });
    expect(findAsked(s, "t-watch-ultra-aaaaaa")).toBeTruthy();
    expect(r.body.daemons.find((d: any) => d.personality === 11).on[0].sounding).toBe(true);
    await ask(A, "POST", "/api/aether/find/sound", ada, { personality: 11, stop: true });
    expect(findAsked(s, "t-watch-ultra-aaaaaa")).toBeNull();
    // LOST: its owner's alone, even when shown to the household
    await ask(A, "POST", "/api/aether/find/show", ada, { personality: 11, household: true });
    expect((await ask(A, "POST", "/api/aether/find/lost", ben, { personality: 11 })).status).toBe(403);
    r = await ask(A, "POST", "/api/aether/find/lost", ada, { personality: 11, message: "Lost on the hill path.", home: "Ring the bell at the blue gate." });
    const on = r.body.daemons.find((d: any) => d.personality === 11).on[0];
    expect(on.lost).toMatchObject({ message: "Lost on the hill path.", home: "Ring the bell at the blue gate." });
    expect(on.heardSinceLost).toBe(false);                     // its last check-in was before it was marked
    // the watch's state, as it asks for it, carries the message and the way home -- and FIND still sounds on firmware that knows no more
    const st = deviceState({ ...DEFAULTS, database: ":memory:", savePath: null }, s, new Date(), "t-watch-ultra-aaaaaa") as any;
    expect(st.lost).toMatchObject({ message: "Lost on the hill path." });
    await ask(A, "POST", "/api/aether/find/lost", ada, { personality: 11, on: false });
    expect(lostOf(s, "t-watch-ultra-aaaaaa")).toBeNull();
  });
});

// ---------------------------------------------------------------- C-643: what each device can do with THE AETHER
import { ABILITIES, SURFACES, surfaceOf } from "../src/aether/abilities.js";
import { readFileSync } from "node:fs";
describe("THE AETHER on every surface (C-643)", () => {
  it("the hub reports each device it has heard with its row; nothing is BUILT that its hardware cannot do", async () => {
    const r = await ask({ friends: null as never, store: new Store(":memory:"), find: fakeIn, keeper: () => false }, "GET", "/api/aether/abilities", ada);
    expect(r.body.devices.map((d: any) => [d.kind, d.surface])).toEqual([["t-watch-ultra", "watch-gnss"], ["iphone-widget", "app-phone"]]);
    expect(r.body.devices[0].built).toEqual(["place", "sound"]);
    for (const s of SURFACES) for (const a of s.built) expect(s.can[a], `${s.id} ${a}`).not.toBe("no");
    expect(surfaceOf("no-such-board")).toBeNull();
  });
  it("is the table docs/AETHER.md shows", () => {
    const doc = readFileSync(new URL("../../docs/AETHER.md", import.meta.url), "utf8");
    for (const s of SURFACES) {
      const head = s.name.split(" (")[0].toLowerCase();
      const row = doc.split("\n").find((l) => l.startsWith("| ") && l.slice(2).toLowerCase().startsWith(head));
      expect(row, s.name).toBeTruthy();
      const cells = row!.split("|").slice(2, 2 + ABILITIES.length).map((c) => c.trim());
      expect(cells, s.name).toEqual(ABILITIES.map((a) => { const c = s.can[a]; const w = c === "no" ? "--" : c; return s.built.includes(a) ? `**${w}**` : w; }));
    }
  });
});
