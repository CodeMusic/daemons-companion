// C-860: DAEVO's routes, through the whole server, on a synthetic save built as the game builds one.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { daevoApi, type Daevo } from "../src/daevo/http.js";
import { partyAdd, partyOf } from "../src/daevo/party.js";
import { People } from "../src/daevo/people.js";
import { Taste } from "../src/daevo/taste.js";
import { assign, carrying } from "../src/damagotchi/carry.js";
import { Devices } from "../src/devices/devices.js";
import { Hoard } from "../src/hoard/hoard.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { buildSave } from "./build_save.js";

const SIX = [1, 2, 3, 4, 5, 6].map((n) => ({ personality: 100 + n, otId: 0x00ab1234, species: n, nickname: `D${n}`, level: 5, away: true }));
const SEVENTH = { ...SIX[0], personality: 107, nickname: "D7" };
const saveOf = (party: typeof SIX) => buildSave({ player: "ROVER", trainerId: 0x00ab1234, slots: [{ counter: 1, party }, { counter: 2, party }], boxes: [SEVENTH] });
const save = saveOf(SIX);
const made: string[] = [];
const scratch = (name: string) => { const dir = mkdtempSync(join(tmpdir(), name)); made.push(dir); return dir; };
const path = join(scratch("daevo-"), "copy.sav");
writeFileSync(path, save);

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: path }, store);
const PHONE = "daevo-http-phone-key-0123456789", TABLET = "daevo-http-tablet-key-012345678", OTHER = "daevo-http-other-key-0123456789";
let hub = "", tv = "", ADA = "", BEA = "";

async function call(method: string, p: string, key: string | null, b?: unknown) {
  const r = await fetch(hub + p, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json", connection: "close" },
    body: b === undefined ? undefined : JSON.stringify(b) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}
const pairTv = async (device: string, name = "Den") => {
  const code = (await call("POST", "/api/pair/code", PHONE)).body.code as string;
  return (await call("POST", "/api/pair", null, { code, name, only: "tv", device })).body.token as string;
};
/** as the request would come from another machine in the house */
async function fromHome<T>(work: () => Promise<T>): Promise<T> {
  const lan = (req: IncomingMessage) => { Object.defineProperty(req.socket, "remoteAddress", { value: "192.168.1.50", configurable: true }); };
  server.prependListener("request", lan);
  try { return await work(); } finally { server.off("request", lan); }
}

beforeAll(async () => {
  store.addPhone(PHONE, "Ada's phone");
  store.addPhone(TABLET, "Ada's tablet");
  store.addPhone(OTHER, "Bea's phone");
  new Hoard(store, scratch("daevo-hoard-")).setPerson(Hoard.keyOf(TABLET), Hoard.keyOf(PHONE), "Ada");
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  tv = await pairTv("tv-1");
  ADA = (await call("POST", "/api/daevo/members", PHONE, { op: "add", name: "Ada" })).body.member.id;
  BEA = (await call("POST", "/api/daevo/members", PHONE, { op: "add", name: "Bea" })).body.member.id;
});
afterAll(() => {
  server.close();
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

describe("the party's routes", () => {
  it("GET answers the TV's party and how many it holds", async () => {
    expect(await call("GET", "/api/daevo/party", tv)).toEqual({ status: 200, body: { party: { lead: null, daemons: [] }, most: 6, shown: [], readable: true } });
  });

  it("POST adds, leads and removes", async () => {
    await call("POST", "/api/daevo/party", tv, { op: "add", personality: 101 });
    expect((await call("POST", "/api/daevo/party", tv, { op: "add", personality: 102 })).body).toEqual({ party: { lead: 101, daemons: [101, 102] } });
    expect((await call("POST", "/api/daevo/party", tv, { op: "lead", personality: 102 })).body).toEqual({ party: { lead: 102, daemons: [101, 102] } });
    expect((await call("POST", "/api/daevo/party", tv, { op: "remove", personality: 102 })).body).toEqual({ party: { lead: 101, daemons: [101] } });
    expect(await call("POST", "/api/daevo/party", tv, { op: "lead", personality: 103 })).toEqual({ status: 404, body: { error: "not here" } });
  });

  it("refuses a personality that is not a whole number, and an op it does not know", async () => {
    for (const personality of ["101", 1.5, -1, 2 ** 32, null, undefined]) {
      expect(await call("POST", "/api/daevo/party", tv, { op: "add", personality })).toEqual({ status: 400, body: { error: "personality" } });
    }
    expect(await call("POST", "/api/daevo/party", tv, { op: "swap", personality: 101 })).toEqual({ status: 400, body: { error: "op" } });
    expect(partyOf(store, "tv-1").daemons).toEqual([101]);
  });

  it("takes an op only as a string, and moves nothing otherwise", async () => {
    assign(store, "watch-3", 999);
    const before = partyOf(store, "tv-1");
    for (const op of [["add"], ["remove"], ["lead"], 1, null, undefined, "toString"]) {
      expect(await call("POST", "/api/daevo/party", tv, { op, personality: 999 })).toEqual({ status: 400, body: { error: "op" } });
    }
    expect(partyOf(store, "tv-1")).toEqual(before);
    expect(carrying(store)["watch-3"]).toBe(999);
  });

  it("a phone sends a daemon to the TV", async () => {
    assign(store, "watch-1", 103);
    expect((await call("POST", "/api/daevo/party?tv=tv-1", PHONE, { op: "add", personality: 103 })).status).toBe(200);
    expect((await call("GET", "/api/daevo/party", tv)).body.party.daemons).toEqual([101, 103]);
    expect((await call("GET", "/api/daevo/party?tv=tv-1", PHONE)).body.party.daemons).toEqual([101, 103]);
    expect(carrying(store)["watch-1"]).toBeUndefined();
  });

  it("a phone names a TV the hub knows", async () => {
    for (const p of ["/api/daevo/party", "/api/daevo/party?tv=tv-nope"]) {
      expect(await call("GET", p, PHONE)).toEqual({ status: 400, body: { error: "tv" } });
      expect(await call("POST", p, PHONE, { op: "add", personality: 104 })).toEqual({ status: 400, body: { error: "tv" } });
    }
    expect(await call("POST", "/api/daevo/watching", PHONE, { members: [ADA] })).toEqual({ status: 400, body: { error: "tv" } });
  });

  it("a TV cannot name another TV", async () => {
    await pairTv("tv-2");
    expect((await call("GET", "/api/daevo/party?tv=tv-2", tv)).status).toBe(403);
    expect((await call("POST", "/api/daevo/party?tv=tv-2", tv, { op: "add", personality: 104 })).status).toBe(403);
    expect((await call("GET", "/api/daevo/members?tv=tv-2", tv)).status).toBe(403);
    expect((await call("GET", "/api/daevo/party?tv=tv-1", tv)).status).toBe(200);
    expect(partyOf(store, "tv-2").daemons).toEqual([]);
  });

  it("a seventh is 409 and the party is unchanged", async () => {
    for (const personality of [101, 102, 103, 104, 105, 106]) await call("POST", "/api/daevo/party", tv, { op: "add", personality });
    const six = (await call("GET", "/api/daevo/party", tv)).body.party;
    expect(six.daemons).toHaveLength(6);
    expect(await call("POST", "/api/daevo/party", tv, { op: "add", personality: 107 })).toEqual({ status: 409, body: { error: "full" } });
    expect((await call("GET", "/api/daevo/party", tv)).body.party).toEqual(six);
  });

  it("adds only a daemon that is away, and moves nothing when it is not", async () => {
    await call("POST", "/api/daevo/party", tv, { op: "remove", personality: 106 });
    assign(store, "watch-2", 999);
    const before = partyOf(store, "tv-1");
    expect(await call("POST", "/api/daevo/party", tv, { op: "add", personality: 999 })).toEqual({ status: 409, body: { error: "home" } });
    expect(partyOf(store, "tv-1")).toEqual(before);
    expect(carrying(store)["watch-2"]).toBe(999);
  });

  it("shows none of the party while another game is followed, and all of it again after", async () => {
    await call("POST", "/api/daevo/party", tv, { op: "lead", personality: 102 });
    const before = (await call("GET", "/api/daevo/party", tv)).body.party, stored = partyOf(store, "tv-1");
    const other = join(scratch("daevo-other-"), "other.sav");
    writeFileSync(other, saveOf(SIX.map((d) => ({ ...d, away: false }))));
    store.setSetting("savePath", other);
    try {
      expect(await call("GET", "/api/daevo/party", tv)).toEqual({ status: 200, body: { party: { lead: null, daemons: [] }, most: 6, shown: [], readable: true } });
      expect(partyOf(store, "tv-1")).toEqual(stored);
    } finally { store.setSetting("savePath", null); }
    expect((await call("GET", "/api/daevo/party", tv)).body.party).toEqual(before);
    expect(before.lead).toBe(102);
  });

  it("hides a daemon that came home, and gives its place up only to an add", async () => {
    const home = (...who: number[]) => writeFileSync(path, saveOf(SIX.map((d) => ({ ...d, away: !who.includes(d.personality) }))));
    const full = async () => {
      writeFileSync(path, save);
      for (const personality of partyOf(store, "tv-1").daemons) await call("POST", "/api/daevo/party", tv, { op: "remove", personality });
      for (const personality of [101, 102, 103, 104, 105, 106]) await call("POST", "/api/daevo/party", tv, { op: "add", personality });
      await call("POST", "/api/daevo/party", tv, { op: "lead", personality: 102 });
      expect(partyOf(store, "tv-1").daemons).toHaveLength(6);
    };
    try {
      await full(); home(102);
      const stored = partyOf(store, "tv-1"), shown = { lead: 101, daemons: [101, 103, 104, 105, 106] };
      expect((await call("GET", "/api/daevo/party", tv)).body.party).toEqual(shown);
      expect(await call("POST", "/api/daevo/party", tv, { op: "lead", personality: 102 })).toEqual({ status: 404, body: { error: "not here" } });
      expect(partyOf(store, "tv-1")).toEqual(stored);
      expect((await call("POST", "/api/daevo/party", tv, { op: "lead", personality: 103 })).body.party).toEqual({ ...shown, lead: 103 });
      expect(partyOf(store, "tv-1")).toEqual({ ...stored, lead: 103 });
      expect((await call("POST", "/api/daevo/party", tv, { op: "remove", personality: 104 })).body.party.daemons).toEqual([101, 103, 105, 106]);
      expect(partyOf(store, "tv-1").daemons).toEqual([101, 102, 103, 105, 106]);

      await full(); home(101);
      const added = await call("POST", "/api/daevo/party", tv, { op: "add", personality: 107 });
      expect(added).toEqual({ status: 200, body: { party: { lead: 102, daemons: [102, 103, 104, 105, 106, 107] } } });
      expect(partyOf(store, "tv-1")).toEqual(added.body.party);
    } finally { writeFileSync(path, save); }
  });

  it("keeps the party when the save cannot be read", async () => {
    const before = (await call("GET", "/api/daevo/party", tv)).body.party;
    expect(before.daemons.length).toBeGreaterThan(0);
    try {
      writeFileSync(path, "not a save");
      expect((await call("GET", "/api/daevo/party", tv)).body.party).toEqual(before);
      expect((await call("POST", "/api/daevo/party", tv, { op: "add", personality: 107 })).body).toEqual({ error: "home" });
      expect(partyOf(store, "tv-1")).toEqual(before);
    } finally { writeFileSync(path, save); }
  });
});

describe("whether the save was read", () => {
  it("says whether the save could be read (C-870)", async () => {
    expect((await call("GET", "/api/daevo/party?tv=tv-1", PHONE)).body.readable).toBe(true);
  });

  it("says when it could not (C-870)", async () => {
    try {
      writeFileSync(path, "not a save");
      expect((await call("GET", "/api/daevo/party?tv=tv-1", PHONE)).body.readable).toBe(false);
    } finally { writeFileSync(path, save); }
  });
});

describe("who each daemon in the party is", () => {
  const nobody = { name: null, species: null, art: null };
  /** a TV of its own, so the other parties are left as they are */
  const party = async (device: string, ...who: number[]) => {
    const key = await pairTv(device);
    for (const personality of who) await call("POST", "/api/daevo/party", key, { op: "add", personality });
    return key;
  };

  /** the picture as a TV fetches it: from home, with no key */
  const pictured = async (art: string) => {
    const r = await fromHome(() => fetch(hub + art, { headers: { connection: "close" } }));
    return [r.status, r.headers.get("content-type")];
  };

  it("answers each one in the party's order, three nulls for one it cannot name", async () => {
    const kept = new Store(":memory:");
    partyAdd(kept, "tv-1", 101); partyAdd(kept, "tv-1", 102);
    const known = { name: "D1", species: 1, art: "/art/party/0.png" };
    const D = { store: kept, away: () => [101, 102], tv: "tv-1", who: (p: number) => (p === 101 ? known : nobody) } as unknown as Daevo;
    let body: any;
    const c = { method: "GET", path: "/api/daevo/party", url: new URL("http://hub/api/daevo/party"), who: null, key: null,
      send: (_res: unknown, _code: number, b: unknown) => { body = b; } } as unknown as Parameters<typeof daevoApi>[3];
    await daevoApi(D, {} as IncomingMessage, {} as ServerResponse, c);
    expect(body.shown).toEqual([{ personality: 101, ...known }, { personality: 102, ...nobody }]);
  });

  it("names and pictures them from the save, a boxed one too, the same to a TV from home", async () => {
    const key = await party("tv-who", 101, 107);
    const r = await call("GET", "/api/daevo/party", key);
    expect(r.body.shown).toEqual([
      { personality: 101, name: "D1", species: 1, art: "/art/party/0.png?p=101" },
      { personality: 107, name: "D7", species: 1, art: "/art/party/100.png?p=107" },
    ]);
    expect(await fromHome(() => call("GET", "/api/daevo/party", key))).toEqual(r);
    for (const { art } of r.body.shown) expect(await pictured(art)).toEqual([200, "image/png"]);
    expect((await fromHome(() => call("GET", r.body.shown[0].art, key))).status).toBe(403);
  });

  it("shows one that has evolved here as what it became", async () => {
    const key = await party("tv-evolved", 104);
    store.setSetting("evolved.104", JSON.stringify({ from: 4, to: 7, at: new Date().toISOString() }));
    try {
      const { shown } = (await call("GET", "/api/daevo/party", key)).body;
      expect(shown).toEqual([{ personality: 104, name: "D4", species: 7, art: "/art/species/7.png?p=104" }]);
      expect(await pictured(shown[0].art)).toEqual([200, "image/png"]);
    } finally { store.setSetting("evolved.104", null); }
  });

  it("answers no picture for a species the hub has none of", async () => {
    const key = await party("tv-artless", 105);
    writeFileSync(path, saveOf(SIX.map((d) => (d.personality === 105 ? { ...d, species: 0 } : d))));
    try {
      expect((await call("GET", "/api/daevo/party", key)).body.shown).toEqual([{ personality: 105, name: "D5", species: 0, art: null }]);
    } finally { writeFileSync(path, save); }
  });

  it("answers three nulls when the save cannot be read", async () => {
    const key = await party("tv-unread", 106);
    writeFileSync(path, "not a save");
    try {
      expect((await call("GET", "/api/daevo/party", key)).body.shown).toEqual([{ personality: 106, ...nobody }]);
    } finally { writeFileSync(path, save); }
  });
});

describe("who is watching, and ratings", () => {
  it("GET members lists each person once, and who is watching", async () => {
    const members = [{ id: ADA, name: "Ada" }, { id: BEA, name: "Bea" }];
    expect(await call("GET", "/api/daevo/members", tv)).toEqual({ status: 200, body: { members, watching: [], me: null } });
    expect((await call("GET", "/api/daevo/members", null)).body).toEqual({ members, watching: [], me: null });
  });

  it("POST watching says who is in front of the TV", async () => {
    expect((await call("POST", "/api/daevo/watching", tv, { members: [BEA, ADA] })).body).toEqual({ watching: [BEA, ADA] });
    expect((await call("GET", "/api/daevo/members", tv)).body.watching).toEqual([BEA, ADA]);
    expect((await call("GET", "/api/daevo/members?tv=tv-1", PHONE)).body.watching).toEqual([BEA, ADA]);
    expect((await call("GET", "/api/daevo/members", PHONE)).body.watching).toEqual([]);
    expect((await call("POST", "/api/daevo/watching?tv=tv-1", PHONE, { members: [ADA] })).body).toEqual({ watching: [ADA] });
  });

  it("refuses to watch with someone the hub does not know", async () => {
    for (const members of [[ADA, Hoard.keyOf(TABLET)], ["k000000000000"], [[ADA]], "everyone", 3, undefined]) {
      expect(await call("POST", "/api/daevo/watching", tv, { members })).toEqual({ status: 400, body: { error: "unknown member" } });
    }
    expect((await call("GET", "/api/daevo/members", tv)).body.watching).toEqual([ADA]);
  });

  it("POST rate keeps a rating, and GET ratings answers it", async () => {
    const r = await call("POST", "/api/daevo/rate", tv, { member: ADA, title: "Arrival", step: 2, by: 101 });
    expect(r.status).toBe(200);
    expect(r.body.rating).toMatchObject({ member: ADA, title: "Arrival", step: 2, by: 101 });
    expect((await call("POST", "/api/daevo/rate", PHONE, { member: BEA, title: "Heat", step: -3 })).body.rating.by).toBeNull();
    expect((await call("GET", `/api/daevo/ratings?member=${ADA}`, PHONE)).body).toEqual({ ratings: [r.body.rating] });
  });

  it("answers as watching only members still known, and keeps what it was told", async () => {
    const cy = (await call("POST", "/api/daevo/members", PHONE, { op: "add", name: "Cy" })).body.member.id as string;
    await call("POST", "/api/daevo/watching", tv, { members: [cy, ADA] });
    new People(store).remove(cy);   // gone, with the watching list left as it was
    expect((await call("GET", "/api/daevo/members", tv)).body.watching).toEqual([ADA]);
    expect(new Taste(store).watching("tv-1")).toEqual([cy, ADA]);
    expect(await call("POST", "/api/daevo/rate", tv, { member: cy, title: "Dune", step: 1 })).toEqual({ status: 400, body: { error: "unknown member" } });
    await call("POST", "/api/daevo/watching", tv, { members: [ADA] });
  });

  it("refuses a bad step, member, title or asker, and keeps nothing", async () => {
    const before = (await call("GET", `/api/daevo/ratings?member=${ADA}`, tv)).body;
    const no = async (b: object, error: string) =>
      expect(await call("POST", "/api/daevo/rate", tv, { member: ADA, title: "Dune", step: 1, ...b })).toEqual({ status: 400, body: { error } });
    await no({ step: 4 }, "step");
    await no({ step: 0.5 }, "step");
    await no({ step: "1" }, "step");
    await no({ member: "k000000000000" }, "unknown member");
    await no({ title: "" }, "title");
    await no({ by: "101" }, "by");
    await no({ by: [101] }, "by");
    await no({ step: [1] }, "step");
    await no({ member: [ADA] }, "unknown member");
    await no({ title: ["Dune"] }, "title");
    expect((await call("GET", `/api/daevo/ratings?member=${ADA}`, tv)).body).toEqual(before);
  });
});

describe("the household's people", () => {
  it("names people, and a phone says which it is", async () => {
    const cy = (await call("POST", "/api/daevo/members", PHONE, { op: "add", name: "Cy" })).body.member;
    expect((await call("POST", "/api/daevo/members", PHONE, { op: "add", name: " cy " })).status).toBe(409);
    expect((await call("POST", "/api/daevo/members", PHONE, { op: "rename", id: cy.id, name: "Cyd" })).body.member).toEqual({ id: cy.id, name: "Cyd" });
    expect((await call("POST", "/api/daevo/members", PHONE, { op: "me", id: cy.id })).body).toEqual({ me: cy.id });
    expect((await call("GET", "/api/daevo/members", PHONE)).body.me).toBe(cy.id);
    expect((await call("GET", "/api/daevo/members", OTHER)).body.me).toBeNull();
    expect((await call("POST", "/api/daevo/members", PHONE, { op: "constructor" })).status).toBe(400);
    // PHONE and TABLET are one person to THE HOARD (beforeAll), and still two phones to DAEVO
    expect((await call("GET", "/api/daevo/members", TABLET)).body.me).toBeNull();
    expect((await call("POST", "/api/daevo/members", TABLET, { op: "me", id: ADA })).body).toEqual({ me: ADA });
    expect((await call("GET", "/api/daevo/members", PHONE)).body.me).toBe(cy.id);
    expect((await call("GET", "/api/daevo/members", TABLET)).body.me).toBe(ADA);
    expect((await call("POST", "/api/daevo/members", TABLET, { op: "me", id: null })).body).toEqual({ me: null });
    expect((await call("GET", "/api/daevo/members", PHONE)).body.me).toBe(cy.id);
  });

  it("keeps a removed person's ratings, and no longer has them watching", async () => {
    const dee = (await call("POST", "/api/daevo/members", PHONE, { op: "add", name: "Dee" })).body.member;
    await call("POST", "/api/daevo/watching?tv=tv-1", PHONE, { members: [ADA, dee.id] });
    await call("POST", "/api/daevo/rate", PHONE, { member: dee.id, title: "A Film", step: 2 });
    expect((await call("POST", "/api/daevo/members", PHONE, { op: "remove", id: dee.id })).body).toEqual({ ok: true });
    expect((await call("GET", "/api/daevo/members?tv=tv-1", PHONE)).body.watching).toEqual([ADA]);
    expect(new Taste(store).watching("tv-1")).toEqual([ADA]);
    expect((await call("POST", "/api/daevo/rate", PHONE, { member: dee.id, title: "A Film", step: 1 })).status).toBe(400);
    expect((await call("GET", `/api/daevo/ratings?member=${dee.id}`, PHONE)).body.ratings).toHaveLength(1);
    expect(await call("POST", "/api/daevo/members", PHONE, { op: "remove", id: dee.id })).toEqual({ status: 404, body: { error: "not here" } });
    expect(await call("POST", "/api/daevo/members", PHONE, { op: "me", id: dee.id })).toEqual({ status: 404, body: { error: "not here" } });
    const again = (await call("POST", "/api/daevo/members", PHONE, { op: "add", name: "Dee" })).body.member;
    expect(again.id).not.toBe(dee.id);
    expect((await call("GET", `/api/daevo/ratings?member=${dee.id}`, PHONE)).body.ratings).toMatchObject([{ member: dee.id, title: "A Film", step: 2 }]);
    expect((await call("GET", `/api/daevo/ratings?member=${again.id}`, PHONE)).body.ratings).toEqual([]);
  });

  it("a paired key is not a person", async () => {
    expect((await call("POST", "/api/daevo/rate", PHONE, { member: Hoard.keyOf(PHONE), title: "A Film", step: 1 })).status).toBe(400);
  });

  it("refuses a TV's key on every change to the people", async () => {
    const key = await pairTv("tv-people");
    const before = (await call("GET", "/api/daevo/members", PHONE)).body.members;
    for (const b of [{ op: "add", name: "Eve" }, { op: "rename", id: ADA, name: "Eve" }, { op: "remove", id: ADA }, { op: "me", id: ADA }])
      expect((await fromHome(() => call("POST", "/api/daevo/members", key, b))).status).toBe(403);
    expect((await call("GET", "/api/daevo/members", PHONE)).body.members).toEqual(before);
  });

  it("lets the hub's own machine name people, but not say it is one", async () => {
    const r = await call("POST", "/api/daevo/members", null, { op: "add", name: "Fay" });
    expect(r.body.member.name).toBe("Fay");
    expect((await call("POST", "/api/daevo/members", null, { op: "me", id: r.body.member.id })).status).toBe(403);
    expect((await call("POST", "/api/daevo/members", null, { op: "remove", id: r.body.member.id })).body).toEqual({ ok: true });
    expect(await call("POST", "/api/daevo/members", PHONE, { op: "add", name: " " })).toEqual({ status: 400, body: { error: "name" } });
  });
});

describe("the household's TVs", () => {
  it("lists them to a phone, and to no TV", async () => {
    const r = await call("GET", "/api/daevo/tvs", PHONE);
    expect(r.status).toBe(200);
    expect(r.body.tvs.map((t: any) => [t.device, t.name, typeof t.added])).toContainEqual(["tv-1", "Den", "number"]);
    expect((await call("GET", "/api/daevo/tvs", tv)).status).toBe(403);
    expect((await call("POST", "/api/daevo/tvs/forget", tv, { device: "tv-1" })).status).toBe(403);
    const own = await call("GET", "/api/daevo/tvs", null);      // C-870: the hub's own machine
    expect(own.status).toBe(200);
    expect(own.body.tvs.map((t: any) => t.device)).toContain("tv-1");
  });

  it("forgets a TV: its key, its party and who was watching it", async () => {
    const den = await pairTv("tv-3");
    await call("POST", "/api/daevo/party", den, { op: "add", personality: 104 });
    await call("POST", "/api/daevo/watching", den, { members: [ADA] });
    expect(await call("POST", "/api/daevo/tvs/forget", PHONE, { device: "tv-3" })).toEqual({ status: 200, body: { ok: true } });
    expect(partyOf(store, "tv-3")).toEqual({ lead: null, daemons: [] });
    expect((await call("GET", "/api/daevo/tvs", PHONE)).body.tvs.map((t: any) => t.device)).not.toContain("tv-3");
    expect((await fromHome(() => call("GET", "/api/daevo/party", den))).status).toBe(403);
    const again = await pairTv("tv-3");
    expect((await call("GET", "/api/daevo/members", again)).body.watching).toEqual([]);
  });

  it("refuses to forget a TV it does not know", async () => {
    for (const device of ["tv-nope", undefined, 7, ["tv-1"]]) {
      expect(await call("POST", "/api/daevo/tvs/forget", PHONE, { device })).toEqual({ status: 404, body: { error: "not here" } });
    }
  });
});

describe("the library's routes", () => {
  it("takes a node's offer and answers the library to a TV", async () => {
    const facts = { video: { codec: "hevc", width: 3840, height: 2160 }, audio: [], subs: [] };
    const offered = await call("POST", "/api/daevo/library/offer", PHONE, { node: "Den Mac!", name: "Den", add: [{ path: "The Long Tide (1999).mkv", size: 10, mtime: 5, facts, version: 1 }] });
    expect(offered.body).toEqual({ kept: 1, refused: 0, gone: 0 });
    expect((await call("GET", "/api/daevo/library/held?node=DenMac", PHONE)).body.held).toEqual([{ path: "The Long Tide (1999).mkv", size: 10, mtime: 5, version: 1 }]);
    const key = await pairTv("tv-library");
    const seen = await fromHome(() => call("GET", "/api/daevo/library", key));
    expect(seen.body).toMatchObject({ total: 1, from: 0 });
    expect(seen.body.videos).toHaveLength(1);
    for (const none of [undefined, "", "!!!", 7]) {
      expect((await call("POST", "/api/daevo/library/offer", PHONE, { node: none, add: [] }))).toEqual({ status: 400, body: { error: "node" } });
      expect((await call("POST", "/api/daevo/library/forget", PHONE, { node: none }))).toEqual({ status: 400, body: { error: "node" } });
    }
    expect((await call("GET", "/api/daevo/library/held", PHONE)).status).toBe(400);
    expect((await call("GET", "/api/daevo/library/held?node=%20", PHONE)).status).toBe(400);
    expect((await fromHome(() => call("GET", `/api/daevo/library/${seen.body.videos[0].id}`, key))).body.video.title).toEqual({ kind: "film", name: "The Long Tide", year: 1999 });
    expect((await fromHome(() => call("GET", "/api/daevo/library/0000000000000000", key))).status).toBe(404);
    for (const [m, p, b] of [["GET", "/api/daevo/library/held?node=DenMac", undefined], ["POST", "/api/daevo/library/offer", { node: "x", add: [] }], ["POST", "/api/daevo/library/forget", { node: "DenMac" }]] as const)
      expect((await fromHome(() => call(m, p, key, b))).status).toBe(403);
    expect((await call("POST", "/api/daevo/library/offer", PHONE, { node: "DenMac", add: "no" })).status).toBe(400);
    expect((await call("POST", "/api/daevo/library/forget", PHONE, { node: "DenMac" })).body).toEqual({ forgotten: 1 });
  });

  it("says of each video whether it plays, and why not", async () => {
    const facts = { container: "mov,mp4,m4a,3gp,3g2,mj2", video: { codec: "h264", tag: "avc1", bitDepth: 8, chroma: "4:2:0", width: 1920, height: 1080 }, audio: [], subs: [] };
    const add = [{ path: "a.mp4", size: 1, mtime: 1, facts }, { path: "b.mkv", size: 1, mtime: 1, facts: { ...facts, container: "matroska,webm" } }];
    await call("POST", "/api/daevo/library/offer", PHONE, { node: "plays", add });
    const [a, b] = (await call("GET", "/api/daevo/library", PHONE)).body.videos;
    expect([a.path, a.plays, "why" in a]).toEqual(["a.mp4", true, false]);
    expect([b.path, b.plays, b.why]).toEqual(["b.mkv", false, "container"]);
    expect((await call("GET", `/api/daevo/library/${a.id}`, PHONE)).body.video).toEqual(a);
    expect((await call("GET", `/api/daevo/library/${b.id}`, PHONE)).body.video).toEqual(b);
    await call("POST", "/api/daevo/library/forget", PHONE, { node: "plays" });
  });

  it("answers the library a part at a time, by title, with how many there are", async () => {
    const facts = { video: { codec: "hevc", width: 1920, height: 1080 }, audio: [], subs: [] };
    await call("POST", "/api/daevo/library/offer", PHONE, { node: "pages", add: ["c.mkv", "a.mkv", "b.mkv"].map((path) => ({ path, size: 1, mtime: 1, facts })) });
    const part = async (q: string) => { const r = (await call("GET", `/api/daevo/library${q}`, PHONE)).body; return [r.videos.map((v: any) => v.path), r.total, r.from]; };
    expect(await part("")).toEqual([["a.mkv", "b.mkv", "c.mkv"], 3, 0]);
    expect(await part("?from=1&most=1")).toEqual([["b.mkv"], 3, 1]);
    expect(await part("?from=2&most=900")).toEqual([["c.mkv"], 3, 2]);
    expect(await part("?from=9")).toEqual([[], 3, 3]);
    expect(await part("?from=-1&most=0")).toEqual([["a.mkv", "b.mkv", "c.mkv"], 3, 0]);
    expect(await part("?from=x&most=1.5")).toEqual([["a.mkv", "b.mkv", "c.mkv"], 3, 0]);
    await call("POST", "/api/daevo/library/forget", PHONE, { node: "pages" });
  });

  it("is the hub's own machine's too, and nobody's without a key from elsewhere", async () => {
    expect((await call("POST", "/api/daevo/library/offer", null, { node: "attic", gone: ["a.mkv"] })).body).toEqual({ kept: 0, refused: 0, gone: 0 });
    expect((await call("GET", "/api/daevo/library/held?node=attic", null)).body).toEqual({ held: [] });
    expect((await call("GET", "/api/daevo/library", null)).body).toEqual({ videos: [], total: 0, from: 0 });
    expect((await fromHome(() => call("GET", "/api/daevo/library", null))).status).toBe(403);
    for (const p of ["/api/daevo/library/", "/api/daevo/library/nope", "/api/daevo/library/offer", "/api/daevo/library/0000000000000000/x"])
      expect((await call("GET", p, PHONE)).status).toBe(404);
  });
});

describe("the rest", () => {
  it("answers 404 for a route DAEVO has not", async () => {
    expect((await call("GET", "/api/daevo/nothing", tv)).status).toBe(404);
  });

  it("answers 500 to an error named like something every object has", async () => {
    let status = 0;
    const D = { people: { list: () => { throw new Error("constructor"); } }, tv: "tv-1" } as unknown as Daevo;
    const c = { method: "GET", path: "/api/daevo/members", url: new URL("http://hub/api/daevo/members"), who: null, key: null,
      send: (_res: unknown, code: number) => { status = code; } } as unknown as Parameters<typeof daevoApi>[3];
    await daevoApi(D, {} as IncomingMessage, {} as ServerResponse, c);
    expect(status).toBe(500);
  });

  it("refuses a thinker's key, a body's and a board's", async () => {
    const thinker = "daevo-http-thinker-key-01234567", body = "daevo-http-body-key-0123456789a";
    store.addThinker(thinker, "Attic");
    store.addBody(body, "pidog-1", "Rex");
    const board = new Devices(store).keyFor("watch-9")!;
    for (const key of [thinker, body, board]) expect((await fromHome(() => call("GET", "/api/daevo/party", key))).status).toBe(403);
  });

  it("a TV's POST from the home network does not put it in YOUR DEVICES", async () => {
    const r = await fromHome(() => call("POST", "/api/daevo/watching", tv, { members: [ADA] }));
    expect(r.status).toBe(200);
    expect((await call("GET", "/api/devices", PHONE)).body.devices.map((d: any) => d.id)).not.toContain("tv-1");
  });
  it("answers a browser's preflight, so the site on another origin can change the sofa (C-870)", async () => {
    const r = await fetch(hub + "/api/daevo/party?tv=tv-1", { method: "OPTIONS", headers: { connection: "close" } });
    expect(r.status).toBe(204);
    expect(r.headers.get("access-control-allow-methods")).toContain("POST");
  });
});
