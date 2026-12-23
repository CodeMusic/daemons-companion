// C-562: TWILIGHT -- where your mind is, read from a tapped song or a heart, and THE TWILIGHT GATE's ratchet from there
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { stagesOfFile } from "../src/psyche/drift.js";
import { heartStart, ratchet, songStart, tempoOf, TWILIGHT, twilightFile } from "../src/psyche/twilight.js";
import { chooseDrift, chosenDrift, driftFile, driftList } from "../src/machine/drifts.js";
import { reverieAsk } from "../src/psyche/reverie.js";

const every = (ms: number, n: number, from = 1000) => Array.from({ length: n }, (_, i) => from + i * ms);
const gate = JSON.parse(readFileSync(new URL("../data/drifts/the-twilight-gate.json", import.meta.url), "utf8"));

describe("TWILIGHT: the tapped beat (C-562)", () => {
  it("reads a steady tap as its tempo", () => expect(tempoOf(every(500, 8))).toBe(120));
  it("is not moved by one stumble", () => expect(tempoOf([0, 500, 1000, 1800, 2000, 2500, 3000, 3500])).toBe(120));
  it("says nothing of too few taps", () => expect(tempoOf(every(500, 4))).toBeNull());
  it("hears only what came after a pause: the player started again", () =>
    expect(tempoOf([...every(1000, 6, 0), ...every(500, 6, 9000)])).toBe(120));
});

describe("TWILIGHT: where the mind is", () => {
  it("a song tapped at its own tempo begins where alpha meets beta", () => expect(songStart(100, 100)).toBe(12));
  it("tapped faster, it begins in beta; the faster the higher, to 18", () => {
    expect(songStart(110, 100)).toBeGreaterThan(songStart(104, 100));
    expect(songStart(125, 100)).toBe(18);
    expect(songStart(139, 100)).toBe(18);
  });
  it("tapped slower, it begins in alpha, to 9", () => {
    expect(songStart(92, 100)).toBeLessThan(12);
    expect(songStart(80, 100)).toBe(9);
  });
  it("tapping every other beat, or twice a beat, is the same mind", () => {
    expect(songStart(50, 100)).toBe(12);
    expect(songStart(220, 100)).toBe(songStart(110, 100));
  });
  it("a heart: a quick one begins high, a slow one low, never outside 9 to 18", () => {
    expect(heartStart(50)).toBe(9);
    expect(heartStart(40)).toBe(9);
    expect(heartStart(100)).toBe(18);
    expect(heartStart(180)).toBe(18);
    expect(heartStart(60)).toBeLessThan(heartStart(75));
  });
});

describe("TWILIGHT: the ratchet", () => {
  it("goes down two and up one, to the gate", () => {
    expect(ratchet(10)).toEqual([10, 8, 9, 7]);
    expect(ratchet(12)).toEqual([12, 10, 11, 9, 10, 8, 9, 7]);
  });
  it("ends on the gate from anywhere, never under it", () => {
    for (let s = 9; s <= 18; s += 0.5) {
      const r = ratchet(s);
      expect(r[0]).toBe(s);
      expect(r[r.length - 1]).toBe(7);
      expect(Math.min(...r)).toBe(7);
      expect(r.filter((x) => x === 7)).toHaveLength(1);
    }
  });
  it("skipped, it is THE TWILIGHT GATE itself", () => {
    const f = twilightFile();
    expect(f.entrainment).toEqual(gate.entrainment);
    expect(f.audio).toEqual(gate.audio);
  });
  it("from anywhere it ends inside the night's thirty minutes: 7, slowly to 4, back to 7 a while, home to 10", () => {
    for (let s = 9; s <= 18; s += 0.5) {
      const sc = twilightFile(s).entrainment.scenes, n = sc.length;
      expect(sc.slice(n - 6).map((x) => x.beatHz)).toEqual([7, 4, 7, 7, 10, 10]);
      expect(sc[n - 1].atSec).toBe(1800);
      expect(sc[n - 2].atSec).toBeLessThanOrEqual(1800);
      for (let i = 1; i < n; i++) expect(sc[i].atSec, `${s} @${i}`).toBeGreaterThan(sc[i - 1].atSec);
      expect(stagesOfFile(twilightFile(s), 220)[0].beat).toBe(s);
    }
  });
});

describe("TWILIGHT: in the library and MAKE", () => {
  const settings = new Map<string, string | null>();
  const store = { getSetting: (k: string) => settings.get(k) ?? null, setSetting: (k: string, v: string | null) => { settings.set(k, v); } } as never;
  it("the hub lists it with sleep, serves it and keeps it chosen", () => {
    expect(driftList().find((d) => d.id === TWILIGHT)?.kind).toBe("sleep");
    expect(driftFile(TWILIGHT)?.entrainment).toEqual(gate.entrainment);
    expect(chooseDrift(store, TWILIGHT)).toBe(true);
    expect(chosenDrift(store)).toBe(TWILIGHT);
  });
  it("a mind asked for a twilight drift is told where to begin and the way down; not asked, it is told nothing of it", () => {
    const ask = reverieAsk({ kind: "sleep", side: "you", twilight: 14 });
    expect(ask).toMatch(/14 Hz/);
    expect(ask).toMatch(/down two/);
    expect(ask).toMatch(/7 Hz/);
    expect(reverieAsk({ kind: "sleep", side: "you" })).not.toMatch(/down two/);
  });
});
