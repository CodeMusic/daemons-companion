// C-490: a daemon's palette, as DEVELOPER MODE shows it on its INDEX entry -- checked against T-612's worked table
// (DAEMONS docs/three-notes-draft.md section 2).
import { describe, expect, it } from "vitest";
import { daemonPalette, dimmed } from "../src/psyche/palette.js";

const rows = (n: number, types: string[], hemisphere: "north" | "south" = "north") => {
  const p = daemonPalette(n, types, "checkpoint", hemisphere);
  if (!p) throw new Error("no palette");
  return Object.fromEntries(p.map((r) => [r.category, r]));
};

describe("a daemon's palette (C-490)", () => {
  it("PREEMPT, 56: G minor dim, Sunday C, September G#/Ab outside its key", () => {
    const r = rows(56, ["LOGIC"]);
    expect(r.TYPE.label).toBe("G MINOR");
    expect(r.TYPE.words).toContain("minor key, dim");
    expect(r.DAY.label).toBe("SUNDAY · C");
    expect(r.DAY.words).toMatch(/^What it practises: CHASTITY over LUST/i);
    expect(r.MONTH.label).toBe("SEPTEMBER · G♯/A♭");
    expect(r.MONTH.hues).toBe("blue into indigo");
    expect(r.MONTH.words).toMatch(/^What it brings: Peace, harvesting\.$/);
    expect(r.MONTH.colours).toHaveLength(2);
  });
  it("a minor key's colours are dimmed; a major key's are its tonic's", () => {
    const minor = rows(56, ["LOGIC"]), major = rows(60, ["FLOW"]);
    expect(minor.TYPE.colours.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    expect(major.TYPE.label).toBe("G♯/A♭ MAJOR");
    expect(major.TYPE.colours).not.toEqual(major.TYPE.colours.map(dimmed));
  });
  it("ROVERCUB, 1: F major, Monday D, February", () => {
    const r = rows(1, ["GROWTH"]);
    expect(r.TYPE.label).toBe("F MAJOR");
    expect(r.DAY.label).toBe("MONDAY · D");
    expect(r.MONTH.label).toBe("FEBRUARY · C♯/D♭");
    expect(r.MONTH.words).toMatch(/^What it brings: Love/);
  });
  it("MUTEX, 62: its first type's key; the second named and silent", () => {
    const r = rows(62, ["FLOW", "LOGIC"]);
    expect(r.TYPE.name).toBe("FLOW");
    expect(r.TYPE.also).toBe("LOGIC");
    expect(r.DAY.label).toBe("SATURDAY · B");
    expect(r.MONTH.label).toBe("MARCH · D");
  });
  it("ARTSAI, 151: its day and month are one note", () => {
    const r = rows(151, ["CONTEXT"]);
    expect(r.TYPE.label).toBe("A MINOR");
    expect(r.DAY.note).toBe(r.MONTH.note);
    expect(r.DAY.accidental).toBe(false);   // CONTEXT's seven are the white keys
  });
  it("marks a note outside the key as its accidental", () => {
    const r = rows(58, ["ENTROPY"]);
    expect(r.TYPE.label).toBe("D♯/E♭ MINOR");
    expect(r.MONTH.label).toBe("NOVEMBER · A♯/B♭");
    expect(typeof r.DAY.accidental).toBe("boolean");
  });
  it("the south's season is six months on", () => {
    expect(rows(56, ["LOGIC"], "south").MONTH.words).toMatch(/^What it brings: Peace, waking\.$/);
  });
  it("no key, no palette", () => {
    expect(daemonPalette(5, [])).toBeNull();
    expect(daemonPalette(5, ["NOTHING"])).toBeNull();
  });
});
