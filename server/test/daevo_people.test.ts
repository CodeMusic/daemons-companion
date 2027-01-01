import { describe, expect, it } from "vitest";
import { NAME_MOST, PEOPLE_MOST, People } from "../src/daevo/people.js";
import { Store } from "../src/shared/db.js";

const fresh = () => new People(new Store(":memory:"));

describe("DAEVO's people", () => {
  it("names a person and lists them in the order added", () => {
    const P = fresh(), ada = P.add("  Ada "), bea = P.add("Bea");
    expect(ada).toEqual({ id: expect.stringMatching(/^p[0-9a-f]{12}$/), name: "Ada" });
    expect(P.list()).toEqual([ada, bea]);
    expect(P.known(ada.id)).toBe(true);
    expect(P.known("k0123456789ab")).toBe(false);
    expect(P.known(7)).toBe(false);
  });
  it("refuses a name that is not one, and one already taken", () => {
    const P = fresh(); P.add("Ada");
    for (const bad of ["", "   ", 7, null, "x".repeat(NAME_MOST + 1)]) expect(() => P.add(bad)).toThrow("name");
    expect(P.add("x".repeat(NAME_MOST)).name).toHaveLength(NAME_MOST);
    expect(() => P.add(" ada ")).toThrow("taken");
  });
  it("is full at twelve", () => {
    const P = fresh();
    for (let i = 0; i < PEOPLE_MOST; i++) P.add(`P${i}`);
    expect(() => P.add("one more")).toThrow("full");
  });
  it("renames, and lets a person keep their own name in another case", () => {
    const P = fresh(), ada = P.add("Ada"); P.add("Bea");
    expect(P.rename(ada.id, "ADA")).toEqual({ id: ada.id, name: "ADA" });
    expect(() => P.rename(ada.id, "bea")).toThrow("taken");
    expect(() => P.rename("p000000000000", "Cy")).toThrow("not here");
  });
  it("removes a person without reusing them, and frees the name", () => {
    const P = fresh(), ada = P.add("Ada");
    P.remove(ada.id);
    expect(P.list()).toEqual([]);
    expect(P.known(ada.id)).toBe(false);
    expect(() => P.remove(ada.id)).toThrow("not here");
    expect(P.add("Ada").id).not.toBe(ada.id);
  });
  it("lets a phone say which person it is", () => {
    const P = fresh(), ada = P.add("Ada"), bea = P.add("Bea");
    expect(P.mine("k0123456789ab")).toBeNull();
    P.claim("k0123456789ab", ada.id);
    P.claim("k0123456789ab", bea.id);
    expect(P.mine("k0123456789ab")).toBe(bea.id);
    expect(() => P.claim("k0123456789ab", "p000000000000")).toThrow("not here");
    P.remove(bea.id);
    expect(P.mine("k0123456789ab")).toBeNull();
    P.claim("k0123456789ab", ada.id); P.claim("k0123456789ab", null);
    expect(P.mine("k0123456789ab")).toBeNull();
  });
  it("keeps its people across a second People on the same store", () => {
    const store = new Store(":memory:"), ada = new People(store).add("Ada");
    expect(new People(store).list()).toEqual([ada]);
  });
});
