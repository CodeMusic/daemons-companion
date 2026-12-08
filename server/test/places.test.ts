// C-739: the places a widget key, a lock-screen key or the site pane's home can go to -- never one site on two keys
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, clean, free, type PlaceId } from "../src/shared/places.js";

const ALL: PlaceId[] = ["none", "site:gate", "site:dashboard", "site:eudaimonia", "site:engine", "site:hoard", "tab:today", "tab:journey"];

describe("C-739: free -- what a slot may still choose", () => {
  it("leaves out what another slot holds, never what this one holds, and always offers NONE", () => {
    const chosen: PlaceId[] = ["site:gate", "site:hoard", "none", "none"];
    const third = free(chosen, 2, ALL);
    expect(third).not.toContain("site:gate");
    expect(third).not.toContain("site:hoard");
    expect(third).toContain("none");
    expect(free(chosen, 0, ALL)).toContain("site:gate");
    expect(free(chosen, 0, ALL)).not.toContain("site:hoard");
  });
  it("lets several slots be NONE at once", () => {
    expect(free(["none", "none"], 1, ALL)).toContain("none");
  });
});

describe("C-739: clean -- a kept config read back safely", () => {
  const known = ALL;
  it("is the defaults when nothing was kept", () => {
    expect(clean({}, known)).toEqual(DEFAULT_CONFIG);
  });
  it("turns a repeated or unknown site into NONE -- a private or removed one never shows", () => {
    expect(clean({ sites: ["site:gate", "site:gate", "site:starr", "x"] as PlaceId[] }, known).sites).toEqual(["site:gate", "none", "none", "none"]);
  });
  it("keeps the two lock keys apart", () => {
    expect(clean({ lock: ["tab:today", "tab:today"] }, known).lock).toEqual(["tab:today", "none"]);
  });
  it("clamps SLEEP FROM to the evening and falls back to the defaults for an unknown fourth key or home", () => {
    expect(clean({ sleepFrom: 3 }, known).sleepFrom).toBe(12);
    expect(clean({ sleepFrom: 30 }, known).sleepFrom).toBe(23);
    expect(clean({ fourth: "tab:nowhere", home: "site:gate" }, known)).toMatchObject({ fourth: "tab:journey", home: "tab:today" });
  });
  it("C-793: the four it used to begin with become today's four; any other choice is kept", () => {
    const all = [...known, "site:blog"] as PlaceId[];
    expect(clean({ sites: ["site:gate", "site:dashboard", "site:engine", "site:hoard"] }, all).sites)
      .toEqual(["site:gate", "site:blog", "site:eudaimonia", "site:engine"]);
    const own = ["site:hoard", "site:dashboard", "site:engine", "site:gate"];
    expect(clean({ sites: own }, all).sites).toEqual(own);
  });
  it("pads a short site list to four", () => {
    expect(clean({ sites: ["site:hoard"] as PlaceId[] }, known).sites).toEqual(["site:hoard", "none", "none", "none"]);
  });
});
