// C-676 (the user, 2026-12-01): DAEMONS LEFT AT A PLACE. A daemon HELD in the household's hoard is left at a latitude
// and longitude by the one who put it in, for the household or for their friends too; whoever says they are within
// fifty metres sees it and may take it -- a move, as any take from the hoard is: it is then in no hoard and arrives in
// one game only. Its owner calls it back. Tried on THE EXCHANGE with synthetic saves, as the hoard's daemons are.
import { describe, expect, it } from "vitest";
import speciesJson from "../data/species.json" with { type: "json" };
import * as X from "../src/commons/exchange.js";
import { expFor } from "../src/game/save/growth.js";
import { toB64, tradeRecord } from "../src/game/save/trade.js";
import { localLink, tradeRoute } from "../src/game/tradelink.js";
import { Store } from "../src/shared/db.js";
import { buildSave } from "./build_save.js";

const SPECIES = speciesJson as unknown as Record<string, any>;
const A_ID = 0x00110007;
const save = () => buildSave({ player: "ROVER", trainerId: A_ID, slots: [{ counter: 4, party: [{ personality: 1002, otId: A_ID, species: 4, nickname: SPECIES["4"].name,
  level: 15, exp: expFor(SPECIES["4"].growth ?? 0, 15), hp: 20, maxHP: 20, away: true }] }, { counter: 3, party: [] }] });
let n = 0;
const KEYS: X.Keys = { token: () => `tok${++n}`, hash: (t) => `h:${t}`, password: (pw) => `pw:${pw}`, check: (pw, kept) => kept === `pw:${pw}`, code: () => `CODE${++n}` };
const PARK = { lat: 43.6532, lon: -79.3832 };
const near = (m: number) => ({ lat: PARK.lat + m / 111_320, lon: PARK.lon });   // m metres north
const KIT_GAME = { game: { name: "KIT", trainerId: 9, secretId: 0 }, edition: "CONTENT" };

/** a commons with two homes: ROVER and PIP at one, KIT at another and ROVER's friend; ROVER's daemon HELD in the hoard */
function setUp() {
  const s = new Store(":memory:");
  const home1 = { id: "home1", name: "ONE" }, home2 = { id: "home2", name: "TWO" };
  const a = X.join(s, KEYS, { name: "ROVER" }, true, new Date(), home1), pip = X.join(s, KEYS, { name: "PIP" }, true, new Date(), home1);
  const kit = X.join(s, KEYS, { name: "KIT" }, true, new Date(), home2), stranger = X.join(s, KEYS, { name: "ZED" }, true, new Date(), { id: "home3", name: "THREE" });
  if (X.failed(a) || X.failed(pip) || X.failed(kit) || X.failed(stranger)) throw new Error("join");
  X.befriend(s, a.player.id, kit.player.id); X.befriend(s, kit.player.id, a.player.id);
  const t = tradeRecord(save(), 1002);
  if (typeof t === "string") throw new Error(t);
  const h = X.toHoard(s, a.player.id, { game: { name: "ROVER", trainerId: A_ID, secretId: 0 }, edition: "CONTENT", record: toB64(t.record) });
  if (X.failed(h)) throw new Error(h.error);
  X.written(s, a.player.id, [`${h.id}:give`]);
  return { s, h, rover: a.player.id, pip: pip.player.id, kit: kit.player.id, zed: stranger.player.id };
}

describe("DAEMONS LEFT AT A PLACE (C-676)", () => {
  it("metres between two places", () => {
    expect(X.metresBetween(PARK, near(40))).toBeGreaterThan(39);
    expect(X.metresBetween(PARK, near(40))).toBeLessThan(41);
    expect(X.placeOf(0, 0)).toBeNull();
    expect(X.placeOf("91", 0)).toBeNull();
    expect(X.placeOf(undefined, 5)).toBeNull();
  });
  it("is left by the one who put it in; found only within fifty metres, by the household; taken there as a move", () => {
    const { s, h, rover, pip, zed } = setUp();
    expect(X.hoardLeave(s, pip, h.id, PARK)).toMatchObject({ error: /only a daemon you put in/ });
    expect(X.hoardLeave(s, rover, h.id, { lat: "x", lon: 1 })).toMatchObject({ error: /where/ });
    expect(X.hoardLeave(s, rover, h.id, { ...PARK, for: "household" })).toMatchObject({ left: { lat: PARK.lat, for: "household" } });
    // hidden from the household's list; its owner sees where it is
    expect(X.hoardView(s, pip).daemons).toEqual([]);
    expect(X.hoardView(s, rover).daemons[0]).toMatchObject({ id: h.id, left: { lat: PARK.lat, lon: PARK.lon } });
    // found by being there
    expect(X.hoardNear(s, pip, near(120))).toEqual({ near: [] });
    expect(X.hoardNear(s, pip, near(30))).toMatchObject({ near: [{ id: h.id, by: expect.stringMatching(/^ROVER/), metres: 30 }] });
    expect(JSON.stringify(X.hoardNear(s, pip, near(30)))).not.toContain(String(PARK.lat));   // never where it is, only how far
    expect(X.hoardNear(s, zed, near(1))).toEqual({ near: [] });                              // not of the household, not a friend
    expect(X.hoardNear(s, rover, near(1))).toEqual({ near: [] });                            // its own owner knows already
    // not taken from afar; taken there -- a move: no longer in the hoard or at the place
    expect(X.fromHoard(s, pip, h.id, { ...KIT_GAME })).toMatchObject({ error: /taken where it was left/ });
    expect(X.fromHoard(s, pip, h.id, { ...KIT_GAME, ...near(80) })).toMatchObject({ error: /taken where it was left/ });
    expect(X.fromHoard(s, pip, h.id, { ...KIT_GAME, ...near(20) })).toMatchObject({ state: "arriving", left: null });
    expect(X.hoardNear(s, pip, near(1))).toEqual({ near: [] });
    expect(X.fromHoard(s, zed, h.id, { ...KIT_GAME, ...PARK })).toMatchObject({ error: /no such daemon|taken already/ });
  });
  it("left for friends: a friend from another home finds it; left for the household, they do not", () => {
    const { s, h, rover, kit } = setUp();
    X.hoardLeave(s, rover, h.id, { ...PARK, for: "household" });
    expect(X.hoardNear(s, kit, PARK)).toEqual({ near: [] });
    expect(X.fromHoard(s, kit, h.id, { ...KIT_GAME, ...PARK })).toMatchObject({ error: /no such daemon/ });
    X.hoardLeave(s, rover, h.id, { ...PARK, for: "friends" });
    expect(X.hoardNear(s, kit, near(10))).toMatchObject({ near: [{ id: h.id, for: "friends" }] });
    expect(X.fromHoard(s, kit, h.id, { ...KIT_GAME, ...near(10) })).toMatchObject({ state: "arriving" });
  });
  it("its owner calls it back into the household's hoard; deleting it takes it from its place", () => {
    const { s, h, rover, pip } = setUp();
    X.hoardLeave(s, rover, h.id, PARK);
    expect(X.hoardCallBack(s, pip, h.id)).toMatchObject({ error: /not left anywhere/ });
    expect(X.hoardCallBack(s, rover, h.id)).toMatchObject({ left: null, state: "held" });
    expect(X.hoardView(s, pip).daemons.map((d) => d.id)).toEqual([h.id]);                  // in the household's hoard again
    expect(X.hoardCallBack(s, rover, h.id)).toMatchObject({ error: /not left anywhere/ });
    X.hoardLeave(s, rover, h.id, PARK);
    X.hoardDelete(s, rover, h.id);
    expect(X.hoardNear(s, pip, PARK)).toEqual({ near: [] });
  });
  it("asked through TRADE's requests: the position goes in the body, never the address", async () => {
    const s = new Store(":memory:"), link = localLink(s, KEYS);
    await link.join({ name: "ROVER" });
    const put = await tradeRoute(link, s, save(), "CONTENT", "POST", "/api/trade/hoard/put", { personality: 1002 });
    const id = (put.body as any).daemons[0].id;
    X.written(s, X.players(s)[0].id, [`${id}:give`]);
    const left = await tradeRoute(link, s, save(), "CONTENT", "POST", "/api/trade/hoard/leave", { id, ...PARK, for: "household" });
    expect((left.body as any).daemons[0]).toMatchObject({ id, left: { lat: PARK.lat, for: "household" } });
    expect((await tradeRoute(link, s, save(), "CONTENT", "POST", "/api/trade/hoard/near", near(5))).body).toEqual({ near: [] });   // its own owner is not told of it
    expect(((await tradeRoute(link, s, save(), "CONTENT", "POST", "/api/trade/hoard/callback", { id })).body as any).daemons[0]).toMatchObject({ id, left: null });
  });
});
