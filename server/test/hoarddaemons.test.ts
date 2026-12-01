// C-641 (the user, 2026-11-30, by multiple choice): THE HOARD holds daemons. One put in the household's hoard MOVES there
// -- it leaves its game at that game's next SYNC, as a gift given does -- and anyone of the household takes it into their
// own game. Tried end to end on synthetic saves (test/build_save.ts), two companions on one hub's exchange, as the trade
// tests are: one daemon is in exactly one place at every step, never two.
import { describe, expect, it } from "vitest";
import speciesJson from "../data/species.json" with { type: "json" };
import { expFor } from "../src/game/save/growth.js";
import { blocks, LAYOUT, ORDERS, readBoxes, readSave, sectionSize, tradeBits } from "../src/game/save/reader.js";
import { gameOf, toB64, tradeRecord } from "../src/game/save/trade.js";
import * as X from "../src/commons/exchange.js";
import { afterSync, beforeSync, exchangeRoute, localLink, remoteLink, tradeRoute, type Link } from "../src/game/tradelink.js";
import * as core from "../src/core.js";
import { Store } from "../src/shared/db.js";
import { buildSave, type DaemonSpec } from "./build_save.js";

const SPECIES = speciesJson as unknown as Record<string, any>;
const mon = (personality: number, otId: number, species: number, level: number, extra: Partial<DaemonSpec> = {}): DaemonSpec =>
  ({ personality, otId, species, nickname: SPECIES[String(species)].name, level, exp: expFor(SPECIES[String(species)].growth ?? 0, level), hp: 20, maxHP: 20, ...extra });
const A_ID = 0x00110007, B_ID = 0x00220009;
const saveA = () => buildSave({ player: "ROVER", trainerId: A_ID, slots: [{ counter: 4, party: [mon(1001, A_ID, 1, 12), mon(1002, A_ID, 4, 15, { away: true })] }, { counter: 3, party: [] }] });
const saveB = () => buildSave({ player: "KIT", trainerId: B_ID, slots: [{ counter: 4, party: [mon(2001, B_ID, 7, 10)] }, { counter: 3, party: [] }],
                                boxes: [mon(2002, B_ID, 1, 20, { away: true }), mon(2003, B_ID, 4, 8)] });
let n = 0;
const KEYS: X.Keys = { token: () => `tok${++n}`, hash: (t) => `h:${t}`, password: (pw) => `pw:${pw}`, check: (pw, kept) => kept === `pw:${pw}`, code: () => `CODE${++n}` };
const hostOf = (bytes: { save: Uint8Array }): core.Host => ({ edition: "CONTENT", save: { read: () => bytes.save, write: (b) => { bytes.save = b; return null; } } });
const viaHub = (hub: Store): typeof fetch => (async (url: string, init: any) => {
  const name = String(url).split("/api/exchange/")[1], b = init.body ? JSON.parse(init.body) : {};
  const out = (body: unknown) => ({ status: 200, json: async () => JSON.parse(JSON.stringify(body)) });
  if (name === "join") return out(X.join(hub, KEYS, b));
  const p = X.playerFor(hub, KEYS, init.headers["x-daemons-player"] ?? "");
  if (!p) return out({ error: "join the exchange first" });
  if (name === "me") return out(X.players(hub).find((v) => v.id === p.id));
  return out(await exchangeRoute(hub, KEYS, p, name, b));
}) as unknown as typeof fetch;
async function sync(link: Link, store: Store, bytes: { save: Uint8Array }) {
  await beforeSync(link, store, bytes.save);
  const r = core.sync(hostOf(bytes), store);
  await afterSync(link, store);
  return r;
}
// a box record as the save holds it, its game's bits and all (tradeRecord clears them on the way to the exchange)
const rawBox = (save: Uint8Array, personality: number) => {
  const l = LAYOUT, { slot } = blocks(save, l), storage = new Uint8Array(l.storage_size);
  for (let id = 5; id <= 13; id++) { const sec = slot.sections.get(id); if (sec) storage.set(sec.subarray(0, sectionSize(id, l)), (id - 5) * l.sector_data_size); }
  for (let i = 0; i < 14 * 30; i++) {
    const r = storage.slice(4 + i * l.box_pokemon_size, 4 + (i + 1) * l.box_pokemon_size);
    if (r[l.flags_byte] & 0b10 && new DataView(r.buffer).getUint32(0, true) === personality >>> 0) return r;
  }
  throw new Error(`${personality} is not in a box`);
};
const tradeMarks = (r: Uint8Array) => {
  const tb = tradeBits(LAYOUT), v = new DataView(r.buffer), personality = v.getUint32(0, true), key = (personality ^ v.getUint32(4, true)) >>> 0;
  const misc = ORDERS[personality % 24].indexOf("M") * 12, word = v.getUint16(tb.at, true);
  return { tradedIn: !!(word & tb.tradedIn), gifted: !!(word & tb.gifted), marker: !!((((v.getUint32(32 + misc + 8, true) ^ key) >>> 0) >>> 29) & 1),
           ot: v.getUint32(4, true) >>> 0 };
};
const inGame = (save: Uint8Array, p: number) => readSave(save).party.some((d) => d.personality === p) || readBoxes(save).some((d) => d.personality === p);

describe("THE HOARD holds daemons (C-641)", () => {
  it("one put in leaves its game at its SYNC; another member takes it into theirs at their SYNC -- never in two places", async () => {
    const hub = new Store(":memory:"), kitStore = new Store(":memory:");
    const A = { save: saveA() }, B = { save: saveB() };
    const rover = localLink(hub, KEYS), kit = remoteLink(kitStore, "http://daemons-hearth:4730", viaHub(hub));
    await rover.join({ name: "ROVER" });
    await kit.join({ name: "KIT", code: X.invite(hub, KEYS).code });

    expect((await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/put", { personality: 1001 })).body).toMatchObject({ error: /AWAY/ });   // home in the game
    const put = await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/put", { personality: 1002 });
    const h = (put.body as any).daemons[0];
    expect(h).toMatchObject({ state: "leaving", personality: 1002, mine: true, by: "ROVER" });
    // LEAVING: still in ROVER's game and nowhere else; no one can take it yet; it cannot be offered in a trade meanwhile
    expect((await tradeRoute(kit, kitStore, B.save, "CONTEXT", "POST", "/api/trade/hoard/take", { id: h.id })).body).toMatchObject({ error: /not left its game yet/ });
    expect((await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/offer", { personality: 1002, kind: "full" })).body).toMatchObject({ error: /on its way to THE HOARD/ });
    expect((await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/put", { personality: 1002 })).body).toMatchObject({ error: /on its way to THE HOARD/ });
    expect(X.inbox(hub, X.players(hub)[0].id, gameOf(A.save)).locked).toContain(1002);   // kept AWAY by the game

    // ROVER's SYNC lets it go: HELD -- in no game at all
    const ra = await sync(rover, hub, A);
    expect(ra.traded).toEqual([{ nickname: SPECIES["4"].name, species: 4, where: "party", gave: true }]);
    expect(inGame(A.save, 1002)).toBe(false);
    expect((await tradeRoute(kit, kitStore, B.save, "CONTEXT", "GET", "/api/trade", {})).body).toMatchObject({ hoard: [expect.objectContaining({ id: h.id, state: "held", mine: false })] });
    // and a restored copy of ROVER's save cannot put it in (or trade it) again: the ledger says it left that game
    expect((await tradeRoute(rover, hub, saveA(), "CONTENT", "POST", "/api/trade/hoard/put", { personality: 1002 })).body).toMatchObject({ error: /left this game already/ });

    // KIT takes it: ARRIVING, reserved for KIT alone; ROVER cannot take it as well
    const took = await tradeRoute(kit, kitStore, B.save, "CONTEXT", "POST", "/api/trade/hoard/take", { id: h.id });
    expect((took.body as any).daemons[0]).toMatchObject({ state: "arriving", taking: true });
    expect((await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/take", { id: h.id })).body).toMatchObject({ error: /taken already/ });
    expect(inGame(B.save, 1002)).toBe(false);
    // KIT's SYNC: it arrives in the first box after KIT's AWAY ones, and the hoard is empty
    const rb = await sync(kit, kitStore, B);
    expect(rb.traded).toEqual([{ nickname: SPECIES["4"].name, species: 4, where: "box" }]);
    expect(readBoxes(B.save).map((d) => d.personality)).toEqual([2002, 2003, 1002]);
    expect(inGame(A.save, 1002)).toBe(false);
    expect((await tradeRoute(rover, hub, A.save, "CONTENT", "GET", "/api/trade", {})).body).toMatchObject({ hoard: [] });
    expect((await sync(kit, kitStore, B)).traded).toEqual([]);                                          // once
  });

  it("is called off while LEAVING (it stays in its game) and while ARRIVING (it goes back to the hoard)", async () => {
    const hub = new Store(":memory:"), kitStore = new Store(":memory:");
    const A = { save: saveA() }, B = { save: saveB() };
    const rover = localLink(hub, KEYS), kit = remoteLink(kitStore, "http://daemons-hearth:4730", viaHub(hub));
    await rover.join({ name: "ROVER" });
    await kit.join({ name: "KIT", code: X.invite(hub, KEYS).code });
    let id = ((await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/put", { personality: 1002 })).body as any).daemons[0].id;
    expect((await tradeRoute(kit, kitStore, B.save, "CONTEXT", "POST", "/api/trade/hoard/calloff", { id })).body).toMatchObject({ error: /cannot be called off/ });   // not his
    expect((await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/calloff", { id })).body).toMatchObject({ daemons: [] });
    expect((await sync(rover, hub, A)).traded).toEqual([]);
    expect(inGame(A.save, 1002)).toBe(true);
    // put in again from KIT's box, held after his SYNC, taken by ROVER, then called off: back in the hoard for anyone
    id = ((await tradeRoute(kit, kitStore, B.save, "CONTEXT", "POST", "/api/trade/hoard/put", { personality: 2002 })).body as any).daemons[0].id;
    await sync(kit, kitStore, B);
    expect(inGame(B.save, 2002)).toBe(false);
    await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/take", { id });
    expect(((await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/calloff", { id })).body as any).daemons[0]).toMatchObject({ state: "held", takenBy: null });
    expect((await sync(rover, hub, A)).traded).toEqual([]);
    expect(inGame(A.save, 2002)).toBe(false);
    // KIT takes his own back: it comes home to the game it left
    await tradeRoute(kit, kitStore, B.save, "CONTEXT", "POST", "/api/trade/hoard/take", { id });
    await sync(kit, kitStore, B);
    expect(inGame(B.save, 2002)).toBe(true);
  });

  // C-641 (the user, 2026-12-01, by multiple choice): a trade only across players
  it("taken by another member it arrives as a trade (it may trade-evolve); taken back by its putter it is their own, unmarked", async () => {
    const hub = new Store(":memory:"), kitStore = new Store(":memory:");
    const A = { save: saveA() }, B = { save: saveB() };
    const rover = localLink(hub, KEYS), kit = remoteLink(kitStore, "http://daemons-hearth:4730", viaHub(hub));
    await rover.join({ name: "ROVER" });
    await kit.join({ name: "KIT", code: X.invite(hub, KEYS).code });
    // KIT's 2002 into the hoard, then taken by ROVER: a trade -- TRADED_IN, GIFTED, the marker, KIT still its trainer
    let id = ((await tradeRoute(kit, kitStore, B.save, "CONTEXT", "POST", "/api/trade/hoard/put", { personality: 2002 })).body as any).daemons[0].id;
    await sync(kit, kitStore, B);
    await tradeRoute(rover, hub, A.save, "CONTENT", "POST", "/api/trade/hoard/take", { id });
    expect(X.inbox(hub, X.players(hub)[0].id, gameOf(A.save)).deliveries[0]).not.toHaveProperty("own");
    const across = await sync(rover, hub, A);
    expect(across.arrivals).toEqual([expect.objectContaining({ kind: "gift", from: "THE HOARD (KIT's)" })]);
    expect(tradeMarks(rawBox(A.save, 2002))).toEqual({ tradedIn: true, gifted: true, marker: true, ot: B_ID });
    // KIT's 2004 into the hoard and taken back by KIT: his own coming home -- nothing marked, nothing to evolve by
    const kitAway = { save: buildSave({ player: "KIT", trainerId: B_ID, slots: [{ counter: 4, party: [mon(2001, B_ID, 7, 10)] }, { counter: 3, party: [] }],
                                        boxes: [mon(2004, B_ID, 1, 20, { away: true })] }) };
    id = ((await tradeRoute(kit, kitStore, kitAway.save, "CONTEXT", "POST", "/api/trade/hoard/put", { personality: 2004 })).body as any).daemons[0].id;
    await sync(kit, kitStore, kitAway);
    expect(inGame(kitAway.save, 2004)).toBe(false);
    await tradeRoute(kit, kitStore, kitAway.save, "CONTEXT", "POST", "/api/trade/hoard/take", { id });
    const kitId = X.players(hub).find((p) => p.name === "KIT")!.id;
    expect(X.inbox(hub, kitId, gameOf(kitAway.save)).deliveries).toEqual([expect.objectContaining({ id: `${id}:swap`, own: true, from: "THE HOARD" })]);
    const home = await sync(kit, kitStore, kitAway);
    expect(home.arrivals).toEqual([expect.objectContaining({ kind: "own", from: "THE HOARD" })]);
    expect(inGame(kitAway.save, 2004)).toBe(true);
    expect(tradeMarks(rawBox(kitAway.save, 2004))).toEqual({ tradedIn: false, gifted: false, marker: false, ot: B_ID });
    expect(readBoxes(kitAway.save).find((d) => d.personality === 2004)).toMatchObject({ nickname: SPECIES["1"].name, away: true });
  });

  it("on THE COMMONS, a home's hoard is its own players' only", () => {
    const s = new Store(":memory:"), home1 = { id: "home1", name: "ONE" };
    const a = X.join(s, KEYS, { name: "ROVER" }, true, new Date(), home1), a2 = X.join(s, KEYS, { name: "PIP" }, true, new Date(), home1);
    const b = X.join(s, KEYS, { name: "KIT" }, true, new Date(), { id: "home2", name: "TWO" });
    if (X.failed(a) || X.failed(a2) || X.failed(b)) throw new Error("join");
    const t = tradeRecord(saveA(), 1002);
    if (typeof t === "string") throw new Error(t);
    const h = X.toHoard(s, a.player.id, { game: { name: "ROVER", trainerId: A_ID, secretId: 0 }, edition: "CONTENT", record: toB64(t.record) });
    if (X.failed(h)) throw new Error(h.error);
    expect(X.hoardView(s, a2.player.id).daemons.map((d) => d.id)).toEqual([h.id]);
    expect(X.hoardView(s, b.player.id).daemons).toEqual([]);
    X.written(s, a.player.id, [`${h.id}:give`]);
    expect(X.fromHoard(s, b.player.id, h.id, { game: { name: "KIT", trainerId: B_ID, secretId: 0 }, edition: "CONTEXT" })).toMatchObject({ error: /no such daemon/ });
    expect(X.fromHoard(s, a2.player.id, h.id, { game: { name: "PIP", trainerId: 5, secretId: 0 }, edition: "CONTENT" })).toMatchObject({ state: "arriving" });
  });
});
