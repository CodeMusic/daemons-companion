// C-863: a paired phone can sync any well-formed item into DAEVO's space; the hub reads only what its own routes could have written.
import type { PxEvent } from "@daemons/praxis";
import { describe, expect, it } from "vitest";
import { NAME_MOST, PEOPLE_MOST, People } from "../src/daevo/people.js";
import { daevoSpace } from "../src/daevo/space.js";
import { Taste } from "../src/daevo/taste.js";
import { Store } from "../src/shared/db.js";

const NOW = Date.parse("2027-01-01T12:00:00Z"), DAY = 24 * 3600_000;
const pid = (n: number) => `p${n.toString(16).padStart(12, "0")}`;

/** a hub with Ada, and a phone that holds a copy of its space; `phoneBehind`: how slow the phone's clock is, in ms */
function paired(phoneBehind = 0) {
  let t = NOW;
  const hub = new Store(":memory:", { now: () => t }), P = new People(hub), T = new Taste(hub), ada = P.add("Ada");
  const phone = new Store(":memory:", { now: () => t - phoneBehind }), px = phone.life.px;
  px.receive(hub.life.px.missing({}));
  const space = daevoSpace(px, false)!;
  return {
    hub, P, T, ada, px, later: (ms = 1000) => { t += ms; },
    known: (m: string) => P.known(m),
    person: (title: string, person: string, more: object = {}) => px.make(space, "person", { title, person, added: NOW, gone: null, ...more }),
    rating: (more: object = {}) => px.make(space, "rating", { title: "hoard:1", member: ada.id, step: 1, at: NOW, by: null, ...more }),
    /** the phone's events to the hub; `as` rewrites each on the way, as a phone with an engine of its own could */
    send: (as: (e: PxEvent) => PxEvent = (e) => e) => {
      const got = hub.life.px.receive(px.missing(hub.life.px.have()).map(as));
      expect(got).toMatchObject({ rejected: 0, ahead: 0 });
      expect(got.applied).toBeGreaterThan(0);
    },
    held: (kind: string) => hub.life.px.items(daevoSpace(hub.life.px, false)!, { kind }),
  };
}
/** a made item's fields, changed past what the engine's own make would take */
const making = (change: object) => (e: PxEvent): PxEvent => (e.op === "make" ? { ...e, value: { ...(e.value as object), ...change } } : e);

describe("people a phone synced in", () => {
  it("count only with an id the hub could have given", () => {
    const H = paired();
    H.later();
    const bad = ["x1", "p123", "P00000000000A", "p00000000000g", `${pid(1)}0`, ` ${pid(1)}`, `${pid(1)}\n`];
    bad.forEach((id, i) => H.person(`N${i}`, id));
    H.send();
    expect(H.P.list()).toEqual([H.ada]);
    for (const id of bad) expect(H.P.known(id)).toBe(false);
    expect(H.held("person")).toHaveLength(1 + bad.length);
  });
  it("count only with a number for when they were added", () => {
    for (const added of ["1", null, true]) {
      const H = paired();
      H.later(); H.person("Bea", pid(1)); H.send(making({ added }));
      expect(H.P.list()).toEqual([H.ada]);
      expect(H.P.known(pid(1))).toBe(false);
    }
  });
  it("count only with a name that cleaning would leave as it is", () => {
    const H = paired();
    H.later();
    const bad = [" Bea", "Bea ", "Be  a", "Be\na", "Be\u0007a", "Zoe\u0308", "\u200b", "x".repeat(NAME_MOST + 1)];
    bad.forEach((name, i) => H.person(name, pid(i + 1)));
    H.person("Zo\u00eb", pid(100));
    H.send();
    expect(H.P.list()).toEqual([H.ada, { id: pid(100), name: "Zo\u00eb" }]);
    bad.forEach((_, i) => expect(H.P.known(pid(i + 1))).toBe(false));
  });
  it("do not take a person's id, whatever they say of when they were added", () => {
    for (const behind of [0, DAY]) {   // a phone whose clock is behind writes in the same millisecond as the hub's last event
      const H = paired(behind);
      H.person("Gone", H.ada.id, { added: 0, gone: 5 });
      H.person("Den", H.ada.id, { added: 0 });
      H.send();
      expect(H.P.list()).toEqual([H.ada]);
      expect(H.P.known(H.ada.id)).toBe(true);
      expect(H.P.rename(H.ada.id, "Ada Lee").name).toBe("Ada Lee");
      H.P.remove(H.ada.id);
      expect(H.P.list()).toEqual([]);
      expect(H.P.known(H.ada.id)).toBe(false);
    }
  });
  it("made by a proposal taken are not read, and break nothing", () => {
    const H = paired(), space = daevoSpace(H.px, false)!;
    const asked = H.px.proposeMake(space, "person", { title: "Zed", person: pid(9), added: 5, gone: null });
    H.px.accept(asked.proposal);
    H.send();
    expect(H.P.list()).toEqual([H.ada]);
    expect(H.P.known(pid(9))).toBe(false);
    expect(H.P.add("Bea").name).toBe("Bea");
    expect(H.T.rate(H.ada.id, "hoard:1", 2, null, H.known).step).toBe(2);
  });

  it("do not take an id whose first item was spoiled after", () => {
    const H = paired(), space = daevoSpace(H.px, false)!;
    const adas = H.px.items(space, { kind: "person" })[0];
    H.px.set(adas.id, "title", "  not a kept name  ");
    H.later();
    H.person("Den", H.ada.id);
    H.send();
    expect(H.P.known(H.ada.id)).toBe(false);
    expect(H.P.list()).toEqual([]);
  });

  it("are listed once a name, the earlier made", () => {
    const H = paired();
    H.later();
    H.person("ADA", pid(1), { added: 0 }); H.person("Bea", pid(2)); H.person("bea", pid(3), { added: 0 });
    H.send();
    expect(H.P.list()).toEqual([H.ada, { id: pid(2), name: "Bea" }]);
    expect([pid(1), pid(2), pid(3)].map(H.known)).toEqual([false, true, false]);
  });
  it("are never more than the most there can be, the earliest made", () => {
    const H = paired();
    H.later();
    for (let i = 1; i <= PEOPLE_MOST + 3; i++) H.person(`N${i}`, pid(i), { added: -i });
    H.send();
    const list = H.P.list();
    expect(list.map((p) => p.name)).toEqual(["Ada", ...Array.from({ length: PEOPLE_MOST - 1 }, (_, i) => `N${i + 1}`)]);
    for (const p of list) expect(H.P.known(p.id)).toBe(true);
    expect(H.P.known(pid(PEOPLE_MOST))).toBe(false);
    expect(() => H.P.add("Bea")).toThrow("full");
    expect(H.held("person")).toHaveLength(PEOPLE_MOST + 4);
  });
  it("that do not count leave room for twelve real ones, and are kept as they came", () => {
    const H = paired();
    H.later();
    for (let i = 0; i < 14; i++) H.person("Ada", `x${i}`, { added: 1 });
    H.person("Gone", H.ada.id, { added: 0, gone: 5 });
    H.send();
    const was = H.held("person");
    H.later();
    const added = Array.from({ length: PEOPLE_MOST - 1 }, (_, i) => H.P.add(`P${i}`));
    expect(H.P.list()).toEqual([H.ada, ...added]);
    expect(() => H.P.add("one more")).toThrow("full");
    const now = new Map(H.held("person").map((it) => [it.id, it]));
    expect(was).toHaveLength(16);
    for (const it of was) expect(now.get(it.id)).toEqual(it);
  });
});

describe("ratings a phone synced in", () => {
  const counts = (H: ReturnType<typeof paired>) => H.T.ratings(H.ada.id).length;
  it("count only with one of the seven steps", () => {
    const H = paired();
    for (const step of [99, 4, -4, 0.5]) H.rating({ step });
    H.send();
    expect(counts(H)).toBe(0);
    for (const step of ["2", null]) { const S = paired(); S.rating(); S.send(making({ step })); expect(counts(S)).toBe(0); }
    const G = paired();
    for (const step of [-3, 0, 3]) G.rating({ step });
    G.send();
    expect(G.T.history(G.ada.id, "hoard:1").map((r) => r.step)).toEqual([-3, 0, 3]);
  });
  it("count only when given by a day from now at the latest", () => {
    const H = paired();
    H.rating({ at: NOW + DAY + 1 }); H.rating({ at: 9e15 }); H.rating({ at: NOW + DAY, step: 2 });
    H.send();
    expect(H.T.history(H.ada.id, "hoard:1").map((r) => r.at)).toEqual([NOW + DAY]);
    for (const at of ["5", null]) { const S = paired(); S.rating(); S.send(making({ at })); expect(counts(S)).toBe(0); }
  });
  it("count only when asked by a whole number or nobody", () => {
    const H = paired();
    H.rating({ by: 1.5 }); H.rating({ by: 101 }); H.rating();
    H.send();
    expect(H.T.history(H.ada.id, "hoard:1").map((r) => r.by)).toEqual([101, null]);
    const S = paired(); S.rating(); S.send(making({ by: "101" })); expect(counts(S)).toBe(0);
  });
  it("count only with a title of 1 to 200 characters, and a member that is text", () => {
    const H = paired();
    H.rating({ title: "x".repeat(201) }); H.rating({ title: "-", words: "" }); H.rating({ title: "-", words: " ".repeat(201) });
    H.rating({ title: "x".repeat(200) });
    H.send();
    expect(H.T.ratings(H.ada.id).map((r) => r.title)).toEqual(["x".repeat(200)]);
    const S = paired(); S.rating(); S.send(making({ member: 7 }));
    expect(S.T.ratings(7 as unknown as string)).toEqual([]);
  });
  it("that do not count never stand before a real later one, and are kept as they came", () => {
    const H = paired();
    H.T.rate(H.ada.id, "hoard:1", 2, null, H.known);
    H.later();
    H.rating({ step: 99, at: 9e15 }); H.rating({ step: 3, at: 9e15 }); H.rating({ step: 99 });
    H.send();
    const was = H.held("rating");
    expect(H.T.ratings(H.ada.id).map((r) => r.step)).toEqual([2]);
    H.later();
    const real = H.T.rate(H.ada.id, "hoard:1", -1, null, H.known);
    expect(H.T.ratings(H.ada.id)).toEqual([real]);
    expect(H.T.history(H.ada.id, "hoard:1").map((r) => r.step)).toEqual([2, -1]);
    const now = new Map(H.held("rating").map((it) => [it.id, it]));
    expect(was).toHaveLength(4);
    for (const it of was) expect(now.get(it.id)).toEqual(it);
  });
});
