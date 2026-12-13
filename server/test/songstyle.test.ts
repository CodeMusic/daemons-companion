// T-831, SONGS OF THE MIND (DAEMONS docs/superpowers/plans/2026-12-13-songs-of-the-mind.md, Task 1): a nature's style
// and a State's performance.
import { describe, expect, it } from "vitest";
import type { Axis, Mood, Nature } from "../src/psyche/mind/types.js";
import { HOOK, REST, SONG_VOCABULARY, howOf, performanceOf, songWords, styleOf, tempoAt } from "../src/psyche/songstyle.js";

const N = (p: Partial<Nature>): Nature => ({ O: 0, C: 0, E: 0, A: 0, N: 0, ...p });
const AX: Axis[] = ["glad", "mad", "sad", "afraid", "companionship", "belonging", "engagement", "excitement"];
const mood = (p: Partial<Mood> = {}): Mood => Object.fromEntries(AX.map((a) => [a, p[a] ?? 0])) as Mood;
const at = (p: Partial<Mood>, restless = 0) => ({ mood: mood(p), base: mood(), restless });

// a small fixed generator, so the random cases are the same every run
function rng(seed: number) { return () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296); }

describe("styleOf", () => {
  it("names the design's two examples", () => {
    expect(styleOf(N({ C: 9, O: -4 }))).toMatchObject({ family: "baroque", colour: "folk", backing: "broken" });
    expect(styleOf(N({ O: 9, A: 5 }))).toMatchObject({ family: "jazz", colour: "lullaby", backing: "walk" });
  });
  it("counts voices by E", () => {
    expect(styleOf(N({ E: -6 })).voices).toBe(1);
    expect(styleOf(N({ E: 0 })).voices).toBe(2);
    expect(styleOf(N({ E: 5 })).voices).toBe(3);
  });
  it("reads no nature as all zeros, the plainest (Review Focus 5)", () => {
    expect(styleOf(null)).toEqual(styleOf(N({})));
    expect(styleOf(undefined)).toMatchObject({ family: "chamber", colour: null, voices: 2, backing: "held" });
  });
  it("lets N bend and C hold", () => {
    expect(styleOf(N({ N: 10, C: -10 })).bend).toBe(1.5);
    expect(styleOf(N({ N: -10, C: 10 })).bend).toBe(0.5);
  });
  it("takes the era from the line's first form", () => {
    expect(styleOf(N({ O: 9 }), N({ O: -6 })).era).toBe("plainchant and early music");
    expect(styleOf(N({ O: 9 })).era).toBe("electronic, music not yet named");
  });
});

describe("performanceOf", () => {
  it("is REST with no State, and at rest", () => {
    expect(performanceOf(null, styleOf(null))).toEqual(REST);
    expect(performanceOf(at({}), styleOf(null))).toMatchObject({ tempo: 1, level: 1, length: 0.95, tag: "calm" });
  });
  it("plays afraid choppy and soft", () => {
    expect(performanceOf(at({ afraid: 8 }), styleOf(null))).toMatchObject({ length: 0.55, tag: "anxious", marking: "pianissimo", timbre: "choppy" });
  });
  it("reads what a face shows: half the base is felt", () => {
    const s = { mood: mood({ glad: 2 }), base: mood({ glad: -4 }), restless: 0 };   // seen glad 4
    expect(performanceOf(s, styleOf(null))).toMatchObject({ length: 1, tag: "euphoric", valence: "bright" });
  });
  it("names a low end", () => {
    expect(performanceOf(at({ companionship: -7 }), styleOf(null)).tag).toBe("lonely");
  });
  it("never moves the tempo past 25%, with RESTLESS's drift (Review Focus 2)", () => {
    const r = rng(831);
    for (let i = 0; i < 1000; i++) {
      const m = Object.fromEntries(AX.map((a) => [a, Math.round(r() * 20 - 10)])) as Mood;
      const n = N({ O: Math.round(r() * 20 - 10), C: Math.round(r() * 20 - 10), N: Math.round(r() * 20 - 10) });
      const p = performanceOf({ mood: m, base: mood(), restless: Math.round(r() * 10) }, styleOf(n));
      for (const x of [0, 0.5, 1]) { expect(tempoAt(p, x)).toBeGreaterThanOrEqual(0.75); expect(tempoAt(p, x)).toBeLessThanOrEqual(1.25); }
      expect(p.level).toBeGreaterThanOrEqual(0.6); expect(p.level).toBeLessThanOrEqual(1.3);
    }
  });
  it("speeds up for excitement and slows for sadness", () => {
    expect(performanceOf(at({ excitement: 8 }), styleOf(null)).tempo).toBeGreaterThan(1);
    expect(performanceOf(at({ sad: 8 }), styleOf(null)).tempo).toBeLessThan(1);
  });
});

describe("songWords and howOf", () => {
  it("writes only its tables' words, under 40 (Review Focus 6)", () => {
    const r = rng(7);
    for (let i = 0; i < 200; i++) {
      const n = N({ O: Math.round(r() * 20 - 10), C: Math.round(r() * 20 - 10), E: Math.round(r() * 20 - 10), A: Math.round(r() * 20 - 10), N: Math.round(r() * 20 - 10) });
      const m = Object.fromEntries(AX.map((a) => [a, Math.round(r() * 20 - 10)])) as Mood;
      const words = songWords(styleOf(n), performanceOf({ mood: m, base: mood(), restless: 0 }, styleOf(n)), r() < 0.5 ? "late at night" : null);
      const each = words.split(/[ ,]+/).filter(Boolean);
      expect(each.length).toBeLessThanOrEqual(40);
      for (const w of each) expect(SONG_VOCABULARY.has(w), w).toBe(true);
    }
  });
  it("voices each part by its own form and performs with the singer's bend", () => {
    const h = howOf([N({ C: 9 }), N({ E: 8 })], N({ C: 9 }), at({ excitement: 6 }), 3);
    expect(h.styles.map((s) => s.family)).toEqual(["baroque", "pop"]);
    expect(h.perf.tempo).toBeGreaterThan(1);
    expect(h.seed).toBe(3);
    expect(HOOK).toBe(7);
  });
});
