// C-863: DAEVO's people and ratings on PRAXIS -- the two old tables' rows moved once, and a space read as it is found.
import { describe, expect, it } from "vitest";
import { People } from "../src/daevo/people.js";
import { DAEVO_FORM, daevoSpace } from "../src/daevo/space.js";
import { Taste } from "../src/daevo/taste.js";
import { progression } from "../src/lifemanagement/progression.js";
import { Store } from "../src/shared/db.js";

const ADA = "p0000000000aa", BEA = "p0000000000bb";
type Row = [member: string, title: string, step: number, at: number, by: number | null];
const RATINGS: Row[] = [
  [ADA, "hoard:1", -1, 300, null], [BEA, "hoard:1", 3, 310, 7], [ADA, "hoard:2", 1, 320, null],
  [ADA, "hoard:1", 2, 330, 101], [ADA, "hoard:1", 0, 330, null],   // two at one moment: the later row is the later rating
];

/** a hub as it was before: Ada, and Bea who was removed */
function old(ratings = RATINGS) {
  const store = new Store(":memory:", { now: () => 5000 });
  store.db.exec(`
    CREATE TABLE daevo_people (id TEXT PRIMARY KEY, name TEXT NOT NULL, added INTEGER NOT NULL, gone INTEGER);
    CREATE TABLE daevo_ratings (id INTEGER PRIMARY KEY, member TEXT NOT NULL, title TEXT NOT NULL, step INTEGER NOT NULL,
      at INTEGER NOT NULL, asked_by INTEGER);`);
  const person = store.db.prepare("INSERT INTO daevo_people (id, name, added, gone) VALUES (?, ?, ?, ?)");
  person.run(BEA, "Bea", 200, 400); person.run(ADA, "Ada", 100, null);
  const rating = store.db.prepare("INSERT INTO daevo_ratings (member, title, step, at, asked_by) VALUES (?, ?, ?, ?, ?)");
  for (const r of ratings) rating.run(...r);
  return store;
}
const tables = (store: Store) => (store.db.prepare(
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('daevo_people', 'daevo_ratings') ORDER BY name").all() as { name: string }[]).map((t) => t.name);
const rows = (store: Store, table: string) => store.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
const items = (store: Store, kind?: string) => store.life.px.items(daevoSpace(store.life.px, false)!, kind ? { kind } : {});
const rating = ([member, title, step, at, by]: Row) => ({ member, title, step, at, by });

describe("the old tables' rows", () => {
  it("become items once, with their ids, names, order and history", () => {
    const store = old(), before = { people: 2, ratings: RATINGS.length };
    const check = (P: People, T: Taste) => {
      expect(P.list()).toEqual([{ id: ADA, name: "Ada" }]);
      expect(P.known(ADA)).toBe(true);
      expect(P.known(BEA)).toBe(false);
      expect(T.history(ADA, "hoard:1")).toEqual([RATINGS[0], RATINGS[3], RATINGS[4]].map(rating));
      expect(T.history(BEA, "hoard:1")).toEqual([rating(RATINGS[1])]);
      expect(T.ratings(ADA)).toEqual([rating(RATINGS[4]), rating(RATINGS[2])]);
      expect(tables(store)).toEqual([]);
      expect(items(store, "person")).toHaveLength(before.people);
      expect(items(store, "rating")).toHaveLength(before.ratings);
    };
    check(new People(store), new Taste(store));
    const events = store.life.px.have();
    check(new People(store), new Taste(store));
    expect(store.life.px.have()).toEqual(events);
    expect(items(store, "person").map((p) => [p.title, p.fields.added, p.fields.gone])).toEqual([["Ada", 100, null], ["Bea", 200, 400]]);
    expect(store.life.px.space(daevoSpace(store.life.px, false)!)!.reach).toBe("home");
  });
  it("keep the order the old table gave: when added, then the earlier row", () => {
    const store = old(), FAY = "p0000000000ff", DEN = "p0000000000dd";
    store.db.exec("DELETE FROM daevo_people");
    const person = store.db.prepare("INSERT INTO daevo_people (id, name, added, gone) VALUES (?, ?, ?, ?)");
    person.run(BEA, "Bea", 200, 400); person.run(FAY, "Fay", 100, null); person.run(ADA, "Ada", 100, null); person.run(DEN, "Den", 50, null);
    const was = (store.db.prepare("SELECT id, name FROM daevo_people WHERE gone IS NULL ORDER BY added, rowid").all() as
      { id: string; name: string }[]).map((p) => ({ ...p }));
    expect(was.map((p) => p.name)).toEqual(["Den", "Fay", "Ada"]);
    expect(new People(store).list()).toEqual(was);
  });
  it("move whichever of the two is made first", () => {
    const store = old(), T = new Taste(store);
    expect(tables(store)).toEqual([]);
    expect(T.history(BEA, "hoard:1")).toHaveLength(1);
    expect(new People(store).list()).toEqual([{ id: ADA, name: "Ada" }]);
  });
  it("only dropped when there are none, and no space is made", () => {
    const store = old([]);
    store.db.exec("DELETE FROM daevo_people");
    new People(store); new Taste(store);
    expect(tables(store)).toEqual([]);
    expect(daevoSpace(store.life.px, false)).toBeNull();
  });
  it("stay, every one, when the move stops half way, and move the next time", () => {
    const store = old([...RATINGS, [ADA, "x".repeat(500), 1, 900, null]]);   // the engine takes no title so long
    const was = [rows(store, "daevo_people"), rows(store, "daevo_ratings")];
    for (const make of [() => new People(store), () => new Taste(store)]) {
      expect(make).toThrow("title");
      expect(make).toThrow(/DAEVO.*nothing was changed/);
      expect([rows(store, "daevo_people"), rows(store, "daevo_ratings")]).toEqual(was);
      expect(daevoSpace(store.life.px, false)).toBeNull();
      expect(store.db.prepare("SELECT COUNT(*) AS n FROM px_items WHERE kind IN ('person', 'rating')").get()).toMatchObject({ n: 0 });
    }
    store.db.exec("DELETE FROM daevo_ratings WHERE at = 900");
    expect(new People(store).list()).toEqual([{ id: ADA, name: "Ada" }]);
    expect(items(store, "rating")).toHaveLength(RATINGS.length);
  });
  it("leave who is watching and which phone is whose as they were", () => {
    const store = old();
    store.db.exec(`CREATE TABLE daevo_people_keys (person_key TEXT PRIMARY KEY, id TEXT NOT NULL);
      INSERT INTO daevo_people_keys VALUES ('k0123456789ab', '${ADA}');
      CREATE TABLE daevo_watching (tv TEXT NOT NULL, member TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (tv, member));
      INSERT INTO daevo_watching VALUES ('tv-1', '${ADA}', 0);`);
    expect(new People(store).mine("k0123456789ab")).toBe(ADA);
    expect(new Taste(store).watching("tv-1")).toEqual([ADA]);
  });
});

describe("the space as it is found", () => {
  const fresh = () => {
    const store = new Store(":memory:", { now: () => 5000 });
    return { store, px: store.life.px, space: daevoSpace(store.life.px, true)! };
  };
  it("is made once", () => {
    const { px, space } = fresh();
    expect(daevoSpace(px, true)).toBe(space);
    expect(px.spaces().filter((s) => s.form?.name === DAEVO_FORM.name)).toHaveLength(1);
  });
  it("of two items with one person id the earlier is the person", () => {
    const { store, px, space } = fresh();
    px.make(space, "person", { title: "Den", person: ADA, added: 20, gone: null });
    px.make(space, "person", { title: "Ada", person: ADA, added: 10, gone: null });
    px.make(space, "person", { title: "Bea", person: BEA, added: 30, gone: 40 });
    px.make(space, "person", { title: "Bea", person: BEA, added: 50, gone: null });
    const P = new People(store);
    expect(P.list()).toEqual([{ id: ADA, name: "Ada" }]);
    expect(P.known(BEA)).toBe(false);
    P.rename(ADA, "Ada Lee");
    expect(P.list()).toEqual([{ id: ADA, name: "Ada Lee" }]);
    P.remove(ADA);
    expect(P.list()).toEqual([]);
  });
  it("keeps a rating that names nobody known, and gives it to nobody else", () => {
    const { store, px, space } = fresh();
    const ada = new People(store).add("Ada"), T = new Taste(store);
    px.make(space, "rating", { title: "hoard:1", member: "p0000000000ff", step: 3, at: 1, by: null });
    T.rate(ada.id, "hoard:1", -1, null, () => true);
    expect(T.ratings(ada.id).map((r) => r.step)).toEqual([-1]);
    expect(T.history(ada.id, "hoard:1")).toHaveLength(1);
    expect(items(store, "rating")).toHaveLength(2);
  });
  it("keeps a title of nothing but spaces as it was given", () => {
    const { store } = fresh(), T = new Taste(store);
    expect(T.rate(ADA, "  ", 1, null, () => true).title).toBe("  ");
    expect(T.history(ADA, "  ").map((r) => r.title)).toEqual(["  "]);
    expect(T.ratings(ADA).map((r) => r.title)).toEqual(["  "]);
  });
  it("is no side quest", () => {
    const { store } = fresh();
    new People(store).add("Ada");
    expect(JSON.stringify(progression(store))).not.toContain("DAEVO");
  });
});
