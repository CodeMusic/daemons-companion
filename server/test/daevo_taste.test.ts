// C-860: who is watching a TV, and each member's ratings -- seven steps, every one kept.
import { describe, expect, it } from "vitest";
import { Taste } from "../src/daevo/taste.js";
import { Store } from "../src/shared/db.js";

const known = (m: string) => m === "ash" || m === "bo";
function fresh() {
  let at = 1000;
  const store = new Store(":memory:", { now: () => at });
  return { store, taste: new Taste(store), tick: () => { at += 1; } };
}

describe("ratings", () => {
  it("seven steps and no others", () => {
    const { taste } = fresh();
    expect(taste.rate("ash", "hoard:1", -3, null, known).step).toBe(-3);
    expect(taste.rate("ash", "hoard:2", 3, 101, known)).toEqual({ member: "ash", title: "hoard:2", step: 3, at: 1000, by: 101 });
    for (const bad of [4, -4, 0.5, "2" as unknown as number]) {
      expect(() => taste.rate("ash", "hoard:3", bad, null, known)).toThrow("step");
    }
    expect(taste.history("ash", "hoard:3")).toEqual([]);
    expect(taste.ratings("ash").map((r) => r.title).sort()).toEqual(["hoard:1", "hoard:2"]);
  });

  it("an unknown member is refused", () => {
    const { taste } = fresh();
    expect(() => taste.rate("cy", "hoard:1", 1, null, known)).toThrow("unknown member");
    expect(() => taste.rate("cy", "hoard:1", 9, null, known)).toThrow("step");   // the step is judged first
    expect(taste.history("cy", "hoard:1")).toEqual([]);
  });

  it("an empty title is refused", () => {
    const { taste } = fresh();
    expect(() => taste.rate("ash", "", 1, null, known)).toThrow("title");
    expect(taste.ratings("ash")).toEqual([]);
  });

  it("a title over 200 characters is refused", () => {
    const { taste } = fresh();
    expect(taste.rate("ash", "x".repeat(200), 1, null, known).title).toHaveLength(200);
    expect(() => taste.rate("ash", "x".repeat(201), 1, null, known)).toThrow("title");
    expect(taste.ratings("ash")).toHaveLength(1);
  });

  it("the latest rating wins in ratings(), and history() keeps both", () => {
    const { taste, tick } = fresh();
    taste.rate("ash", "hoard:1", -1, null, known);
    tick();
    taste.rate("ash", "hoard:2", 1, null, known);
    tick();
    taste.rate("ash", "hoard:1", 2, 101, known);
    taste.rate("bo", "hoard:1", -2, null, known);
    expect(taste.ratings("ash")).toEqual([
      { member: "ash", title: "hoard:1", step: 2, at: 1002, by: 101 },
      { member: "ash", title: "hoard:2", step: 1, at: 1001, by: null },
    ]);
    expect(taste.history("ash", "hoard:1").map((r) => r.step)).toEqual([-1, 2]);
  });

  it("of two ratings at the same moment the later one wins", () => {
    const { taste } = fresh();
    taste.rate("ash", "hoard:1", 1, null, known);
    taste.rate("ash", "hoard:1", -2, null, known);
    expect(taste.ratings("ash").map((r) => r.step)).toEqual([-2]);
    expect(taste.history("ash", "hoard:1").map((r) => r.step)).toEqual([1, -2]);
  });
});

describe("who is watching", () => {
  it("watching is per TV", () => {
    const { taste } = fresh();
    expect(taste.watching("tv-1")).toEqual([]);
    taste.setWatching("tv-1", ["bo", "ash"], known);
    taste.setWatching("tv-2", ["ash"], known);
    expect(taste.watching("tv-1")).toEqual(["bo", "ash"]);
    expect(taste.watching("tv-2")).toEqual(["ash"]);
  });

  it("each is named once, in order, and nobody clears the list", () => {
    const { taste } = fresh();
    expect(taste.setWatching("tv-1", ["bo", "ash", "bo"], known)).toEqual(["bo", "ash"]);
    expect(taste.watching("tv-1")).toEqual(["bo", "ash"]);
    expect(taste.setWatching("tv-1", [], known)).toEqual([]);
    expect(taste.watching("tv-1")).toEqual([]);
  });

  it("setWatching with an unknown member changes nothing", () => {
    const { taste } = fresh();
    taste.setWatching("tv-1", ["ash"], known);
    expect(() => taste.setWatching("tv-1", ["bo", "cy"], known)).toThrow("unknown member");
    expect(taste.watching("tv-1")).toEqual(["ash"]);
  });
});

describe("forgetting a TV", () => {
  it("drops that TV's watching list alone", () => {
    const taste = new Taste(new Store(":memory:"));
    taste.setWatching("tv-1", ["ash"], known); taste.setWatching("tv-2", ["bo"], known);
    taste.forget("tv-1");
    expect(taste.watching("tv-1")).toEqual([]);
    expect(taste.watching("tv-2")).toEqual(["bo"]);
  });
});

describe("forgetting a person", () => {
  it("takes a removed person out of every watching list and keeps their ratings", () => {
    const store = new Store(":memory:"), T = new Taste(store), all = () => true;
    T.setWatching("tv-1", ["a", "b"], all); T.setWatching("tv-2", ["b"], all);
    T.rate("b", "A Film", 3, null, all);
    T.forgetMember("b");
    expect(T.watching("tv-1")).toEqual(["a"]);
    expect(T.watching("tv-2")).toEqual([]);
    expect(T.ratings("b")).toHaveLength(1);
  });
});
