// C-860: the TV's party -- up to six daemons, one leading, and never one that a handheld carries too.
import { describe, expect, it } from "vitest";
import { PARTY_MOST, partyAdd, partyClear, partyHolding, partyKeep, partyLead, partyOf, partyRemove } from "../src/daevo/party.js";
import { addTv, forgetTv, isTv, tvOfKey, tvs } from "../src/daevo/tvs.js";
import { assign, carriedFor, carrying, carryView } from "../src/damagotchi/carry.js";
import { swap } from "../src/devices/household.js";
import { Store } from "../src/shared/db.js";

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
  it("leaves the party for good, and the next in order leads", () => {
    const s = fresh();
    for (const p of [A, B, C]) partyAdd(s, "tv-1", p);
    partyAdd(s, "tv-2", 104);
    partyLead(s, "tv-1", B);
    expect(partyKeep(s, "tv-1", (p) => p !== B)).toEqual({ lead: C, daemons: [A, C] });
    expect(partyOf(s, "tv-1")).toEqual({ lead: C, daemons: [A, C] });
    expect(partyHolding(s, B)).toBeNull();
    expect(partyOf(s, "tv-2").daemons).toEqual([104]);
  });

  it("passes the lead over several that came home, and to nobody when all did", () => {
    const s = fresh();
    for (const p of [A, B, C]) partyAdd(s, "tv-1", p);
    expect(partyKeep(s, "tv-1", (p) => p === C)).toEqual({ lead: C, daemons: [C] });
    expect(partyKeep(s, "tv-1", () => false)).toEqual({ lead: null, daemons: [] });
  });

  it("changes nothing when all are away", () => {
    const s = fresh();
    partyAdd(s, "tv-1", A);
    failAt(s, "daevo.party");   // any write would throw
    expect(partyKeep(s, "tv-1", () => true)).toEqual({ lead: A, daemons: [A] });
  });
});
