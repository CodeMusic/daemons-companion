// C-860: the TV's party -- up to six daemons, one leading, and never one that a handheld carries too.
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { PARTY_MOST, partyAdd, partyClear, partyHolding, partyLead, partyOf, partyRemove, partyShown } from "../src/daevo/party.js";
import { addTv, forgetTv, isTv, tvOfKey, tvs } from "../src/daevo/tvs.js";
import { assign, carriedFor, carrying, carryView } from "../src/damagotchi/carry.js";
import { swap } from "../src/devices/household.js";
import { Store } from "../src/shared/db.js";
import { Store as StoreOn } from "../src/shared/store.js";

const fresh = () => new Store(":memory:");
const A = 101, B = 102, C = 103;
const away = [{ personality: 101 }, { personality: 102 }];

// the store fails at the nth write of one setting from now
function failAt(s: Store, key: string, nth = 1) {
  const set = s.setSetting.bind(s);
  let left = nth;
  s.setSetting = (k, v) => { if (k === key && --left === 0) throw new Error("disk"); set(k, v); };
}

describe("the TV's party", () => {
  it("the first daemon leads", () => {
    const s = fresh();
    expect(partyOf(s, "tv-1")).toEqual({ lead: null, daemons: [] });
    expect(partyAdd(s, "tv-1", A)).toEqual({ lead: A, daemons: [A] });
    expect(partyHolding(s, A)).toBe("tv-1");
    expect(partyHolding(s, B)).toBeNull();
  });

  it("six, and no seventh", () => {
    const s = fresh(), six = [1, 2, 3, 4, 5, 6];
    for (const p of six) partyAdd(s, "tv-1", p);
    expect(PARTY_MOST).toBe(6);
    assign(s, "watch-1", 7);
    expect(() => partyAdd(s, "tv-1", 7)).toThrow("full");
    expect(partyOf(s, "tv-1")).toEqual({ lead: 1, daemons: six });
    expect(carrying(s)).toEqual({ "watch-1": 7 });   // refused: it stays where it was
  });

  it("adding twice changes nothing", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A); partyAdd(s, "tv-1", B);
    expect(partyAdd(s, "tv-1", B)).toEqual({ lead: A, daemons: [A, B] });
  });

  it("is in one party at a time", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A);
    partyAdd(s, "tv-2", A);
    expect(partyOf(s, "tv-1")).toEqual({ lead: null, daemons: [] });
    expect(partyHolding(s, A)).toBe("tv-2");
  });

  it("a daemon leaves a handheld for the party", () => {
    const s = fresh();
    assign(s, "watch-1", A);
    partyAdd(s, "tv-1", A);
    expect(carriedFor(s, [away[0]], "watch-1")).toBeNull();
    expect(carriedFor(s, away, "watch-1")).toEqual(away[1]);   // never refilled from the party
  });

  it("a daemon leaves the party for a handheld", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A);
    assign(s, "watch-1", A);
    expect(partyOf(s, "tv-1")).toEqual({ lead: null, daemons: [] });
    expect(carriedFor(s, away, "watch-1")).toEqual(away[0]);
  });

  it("removing the lead passes it on", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A); partyAdd(s, "tv-1", B); partyAdd(s, "tv-1", C);
    partyLead(s, "tv-1", B);
    expect(partyRemove(s, "tv-1", B)).toEqual({ lead: C, daemons: [A, C] });
    expect(partyRemove(s, "tv-1", C)).toEqual({ lead: A, daemons: [A] });
  });

  it("leads only with a daemon that is there, and removing one that is not changes nothing", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A); partyAdd(s, "tv-1", B);
    expect(partyLead(s, "tv-1", B)).toEqual({ lead: B, daemons: [A, B] });
    expect(() => partyLead(s, "tv-1", C)).toThrow("not here");
    expect(partyRemove(s, "tv-1", C)).toEqual({ lead: B, daemons: [A, B] });
  });

  it("a TV is not handed a daemon by the old way", () => {
    const s = fresh();
    addTv(s, "key-one", "tv-1", "Den");
    expect(carriedFor(s, away, "tv-1")).toBeNull();
  });

  it("a TV is never assigned by the old way", () => {
    const s = fresh();
    addTv(s, "key-one", "tv-1", "Den");
    partyAdd(s, "tv-1", A);
    assign(s, "tv-1", A);
    assign(s, "tv-1", B);
    expect(carrying(s)).toEqual({});
    expect(partyOf(s, "tv-1")).toEqual({ lead: A, daemons: [A] });
  });

  it("is not listed as waiting for a device", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A);
    expect(carryView(s, away)).toEqual({ byDevice: {}, unplaced: [away[1]] });
  });

  it("is not swapped onto by a device", () => {
    const s = fresh();
    addTv(s, "key-one", "tv-1", "Den");
    assign(s, "watch-1", A);
    expect(swap(s, away, "watch-1", "tv-1")).toBe("name two devices");
    expect(swap(s, away, "tv-1", "watch-1")).toBe("name two devices");
    expect(carrying(s)).toEqual({ "watch-1": A });
  });

  it("stays in the party when giving it to a device fails", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A);
    failAt(s, "carry");
    expect(() => assign(s, "watch-1", A)).toThrow("disk");
    expect(partyOf(s, "tv-1")).toEqual({ lead: A, daemons: [A] });
  });

  it("stays in its party when the move to another TV fails", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A);
    failAt(s, "daevo.party", 2);   // taken out of the first, not yet put in the second
    expect(() => partyAdd(s, "tv-2", A)).toThrow("disk");
    expect(partyOf(s, "tv-1")).toEqual({ lead: A, daemons: [A] });
  });

  it("stays on its device when joining the party fails", () => {
    const s = fresh();
    assign(s, "watch-1", A);
    failAt(s, "daevo.party");
    expect(() => partyAdd(s, "tv-1", A)).toThrow("disk");
    expect(carrying(s)).toEqual({ "watch-1": A });
  });
});

describe("forgetting a TV", () => {
  it("lists the TVs, and forgets one TV's key alone", () => {
    const s = fresh();
    addTv(s, "key-one", "tv-1", "Den"); addTv(s, "key-two", "tv-2", "Loft");
    expect(tvs(s).map((t) => [t.device, t.name])).toEqual([["tv-1", "Den"], ["tv-2", "Loft"]]);
    forgetTv(s, "tv-1");
    expect(isTv(s, "tv-1")).toBe(false);
    expect(tvOfKey(s, "key-one")).toBeNull();
    expect(tvs(s).map((t) => t.device)).toEqual(["tv-2"]);
  });

  it("makes the TVs' table once for a store", () => {
    const s = fresh(), exec = s.db.exec.bind(s.db);
    let made = 0;
    s.db.exec = (sql: string) => { if (sql.includes("daevo_tvs")) made++; return exec(sql); };
    isTv(s, "tv-1"); addTv(s, "key-one", "tv-1", "Den"); tvs(s);
    expect(made).toBe(1);
  });

  it("still has the TVs' table after the write that first asked for it failed", () => {
    const s = fresh();
    expect(() => s.together(() => { isTv(s, "tv-1"); throw new Error("disk"); })).toThrow("disk");
    expect(isTv(s, "tv-1")).toBe(false);
  });

  // the phone's wrapper (app/platform/local.ts) and older Node have no isTransaction to ask
  it("keeps the TVs' table where the database cannot say whether it is in a transaction", () => {
    const d = new DatabaseSync(":memory:");
    const s = new StoreOn({ exec: (sql) => d.exec(sql), prepare: (sql) => d.prepare(sql) as any });
    expect(() => s.together(() => { isTv(s, "tv-1"); throw new Error("disk"); })).toThrow("disk");
    expect(isTv(s, "tv-1")).toBe(false);
  });

  it("clears one TV's party, leaving its daemons unplaced", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A); partyAdd(s, "tv-2", B);
    partyClear(s, "tv-1");
    expect(partyOf(s, "tv-1")).toEqual({ lead: null, daemons: [] });
    expect(partyHolding(s, A)).toBeNull();
    expect(partyOf(s, "tv-2").daemons).toEqual([B]);
    expect(carryView(s, away).unplaced).toEqual([away[0]]);
  });
});

describe("a daemon that came home", () => {
  const not = (...home: number[]) => (p: number) => !home.includes(p);
  const six = [1, 2, 3, 4, 5, 6];
  const full = () => { const s = fresh(); for (const p of six) partyAdd(s, "tv-1", p); return s; };

  it("is not shown, and the first shown leads in its place", () => {
    const party = { lead: B, daemons: [A, B, C] };
    expect(partyShown(party, not(B))).toEqual({ lead: A, daemons: [A, C] });
    expect(partyShown(party, not(A))).toEqual({ lead: B, daemons: [B, C] });
    expect(partyShown(party, not(A, B, C))).toEqual({ lead: null, daemons: [] });
    expect(partyShown(party, not())).toEqual(party);
    expect(party).toEqual({ lead: B, daemons: [A, B, C] });
  });

  it("gives up its place to a seventh, the oldest first and only as many as needed", () => {
    const s = full();
    expect(partyAdd(s, "tv-1", 7, not(2, 4))).toEqual({ lead: 1, daemons: [1, 3, 4, 5, 6, 7] });
    expect(partyHolding(s, 2)).toBeNull();
    expect(partyOf(s, "tv-1").daemons).toContain(4);
  });

  it("passes the lead on when it is the one that gives up its place", () => {
    const s = full();
    expect(partyAdd(s, "tv-1", 7, not(1))).toEqual({ lead: 2, daemons: [2, 3, 4, 5, 6, 7] });
  });

  it("stays while there is room", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A);
    expect(partyAdd(s, "tv-1", B, not(A))).toEqual({ lead: A, daemons: [A, B] });
  });

  it("is not dropped by an add that fails", () => {
    const s = full();
    assign(s, "watch-1", 7);
    failAt(s, "carry");
    expect(() => partyAdd(s, "tv-1", 7, not(2))).toThrow("disk");
    expect(partyOf(s, "tv-1").daemons).toEqual(six);
  });

  it("cannot lead, and can be removed", () => {
    const s = fresh();
    for (const p of [A, B, C]) partyAdd(s, "tv-1", p);
    expect(() => partyLead(s, "tv-1", B, not(B))).toThrow("not here");
    expect(partyOf(s, "tv-1")).toEqual({ lead: A, daemons: [A, B, C] });
    expect(partyLead(s, "tv-1", C, not(B))).toEqual({ lead: C, daemons: [A, B, C] });
    expect(partyRemove(s, "tv-1", B)).toEqual({ lead: C, daemons: [A, C] });
  });
});
