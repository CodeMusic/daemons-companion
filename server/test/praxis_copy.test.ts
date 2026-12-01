// C-666: a paired phone keeps its own copy of the household's GOALS (praxissync.ts keepInStep). It is made before the
// phone's Store is (so the phone never makes a LIFE of its own), it reads as the hub does, a step ticked on it away from
// home reaches the hub at the next exchange, and the hub gives the daemon what that finish gives -- once.
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Praxis } from "@daemons/praxis";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Store as StoreOn, type Db } from "../src/shared/store.js";
import { hubPeer, keepInStep } from "../src/shared/praxissync.js";
import { LIFE } from "../src/lifemanagement/goals.js";

const hub = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, hub);
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const plan = (...steps: string[]) => ({ subitems: [{ title: "", steps }] });
const together = () => hub.interactionsSince(new Date(0)).filter((e) => e.kind === "step").map((e) => e.detail);
const copy = () => hubPeer(base, null, fetch, { copy: true });

describe("C-666: a paired phone's own copy of GOALS", () => {
  it("is made from the hub's LIFE, never one of its own, reads as the hub does, and takes what changes there", async () => {
    const g = hub.addGoal("Fix the bike", plan("Buy a tube", "Pump the tyres", "Oil the chain"));
    const db = new DatabaseSync(":memory:") as unknown as Db;
    const r = await keepInStep(new Praxis(db), copy());
    expect(r.taken).toBeGreaterThan(0);
    expect(r.sent).toBe(0);
    const phone = new StoreOn(db);
    expect(phone.life.life).toBe(hub.life.life);                     // the hub's LIFE, not a new one
    expect(phone.life.px.spaces().filter((s) => s.form?.name === "life")).toHaveLength(1);
    expect(phone.goals()).toEqual(hub.goals());
    // a step ticked on the hub reaches the copy at the next exchange
    hub.completeStep(g.subitems[0].steps[0].id);
    expect((await keepInStep(phone.life.px, copy())).taken).toBeGreaterThan(0);
    expect(phone.goal(g.id)!.subitems[0].steps.map((s) => s.done)).toEqual([true, false, false]);
  });

  it("ticks a step away from home; the hub gets it at the next exchange, and the daemon its share of it once", async () => {
    const g = hub.addGoal("Learn three chords", plan("G", "C", "D"));
    const db = new DatabaseSync(":memory:") as unknown as Db;
    await keepInStep(new Praxis(db), copy());
    const phone = new StoreOn(db);
    const [s1, s2] = phone.goal(g.id)!.subitems[0].steps;
    const before = together().length, arete = hub.life.px.arete(hub.life.life);

    // away: the copy answers -- the step done, its ARETE paid there
    expect(phone.completeStep(s1.id)).toMatchObject({ ok: true, fresh: true });
    expect(hub.goal(g.id)!.subitems[0].steps[0].done).toBe(false);    // the hub has not heard yet

    // home again: the exchange carries it, and the daemon is given the step's time together, once
    expect((await keepInStep(phone.life.px, copy())).sent).toBeGreaterThan(0);
    expect(hub.goal(g.id)!.subitems[0].steps[0].done).toBe(true);
    expect(together().slice(before)).toEqual([`site ${s1.id}`]);
    expect(hub.life.px.arete(hub.life.life)).toBe(arete + 1);        // paid once, wherever it was paid
    await keepInStep(phone.life.px, copy());
    expect(together().slice(before)).toHaveLength(1);                // safe to repeat

    // ticked on both, apart: one finish, one award, and the daemon given it once -- by the hub, which ticked it itself
    phone.completeStep(s2.id);
    hub.completeStep(s2.id);
    hub.logInteraction("step", `site ${s2.id}`);                     // as core.doStep gives it, on the hub
    await keepInStep(phone.life.px, copy());
    expect(together().slice(before)).toEqual([`site ${s1.id}`, `site ${s2.id}`]);
    expect(hub.life.px.arete(hub.life.life)).toBe(arete + 2);
  });

  it("gives the daemon nothing for what a hand-over carries, and nothing for a step ticked and then undone away", async () => {
    const g = hub.addGoal("Write a letter", plan("Find paper", "Write it"));
    const db = new DatabaseSync(":memory:") as unknown as Db;
    await keepInStep(new Praxis(db), copy());
    const phone = new StoreOn(db);
    const [s1, s2] = phone.goal(g.id)!.subitems[0].steps;
    const before = together().length;
    phone.completeStep(s1.id);
    phone.undoStep(s1.id);
    await keepInStep(phone.life.px, copy());
    expect(together().slice(before)).toEqual([]);
    expect(hub.goal(g.id)!.subitems[0].steps[0].done).toBe(false);
    // not marked as a copy (a hand-over): kept, but the daemon's share was the phone's own
    phone.completeStep(s2.id);
    await keepInStep(phone.life.px, hubPeer(base, null));
    expect(hub.goal(g.id)!.subitems[0].steps[1].done).toBe(true);
    expect(together().slice(before)).toEqual([]);
  });

  it("never sends what is THIS PHONE's", async () => {
    const db = new DatabaseSync(":memory:") as unknown as Db;
    await keepInStep(new Praxis(db), copy());
    const phone = new StoreOn(db);
    const diary = phone.life.px.makeSpace({ title: "Diary", form: LIFE, reach: "phone" });
    phone.life.px.make(diary, "goal", { title: "only here" });
    await keepInStep(phone.life.px, copy());
    expect(hub.life.px.space(diary)).toBeNull();
  });

  it("counts as arrived only another copy's finish, never one the hub paid itself while an exchange was out", async () => {
    const g = hub.addGoal("Tidy the shed", plan("Sweep", "Shelve"));
    const db = new DatabaseSync(":memory:") as unknown as Db;
    await keepInStep(new Praxis(db), copy());
    const phone = new StoreOn(db);
    const [s1, s2] = phone.goal(g.id)!.subitems[0].steps;
    phone.completeStep(s1.id);
    const before = hub.life.finishKeys();
    hub.completeStep(s2.id);                                         // ticked at the hub, mid-exchange
    await keepInStep(phone.life.px, hubPeer(base, null));            // (unmarked: nothing given by the route)
    expect(hub.life.arrivedSince(before)).toEqual([{ kind: "step", number: s1.id }]);
  });
});
