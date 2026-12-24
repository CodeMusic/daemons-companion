// DAEBOOK stage 3.1: THE MASK, one mind with two faces (psyche/mask.ts).
import { describe, expect, it } from "vitest";
import { AXES, TRAITS, type Mood, type Nature } from "../src/psyche/mind/types.js";
import { MASK, MASK_VOICE, leaksOf, maskOf, maskWords, workVoice } from "../src/psyche/mask.js";

const N = (p: Partial<Nature>): Nature => ({ O: 0, C: 0, E: 0, A: 0, N: 0, ...p });
const mood = (p: Partial<Mood> = {}): Mood => Object.fromEntries(AXES.map((a) => [a, p[a] ?? 0])) as Mood;
function rng(seed: number) { return () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296); }

describe("the mask", () => {
  it("leans C and A halfway up and shows N at half, leaving O and E", () => {
    expect(maskOf(N({ O: 4, C: -6, E: -3, A: 2, N: 8 }))).toEqual({ O: 4, C: 2, E: -3, A: 6, N: 4 });
    expect(maskOf(null)).toEqual({ O: 0, C: 5, E: 0, A: 5, N: 0 });
  });

  it("over random natures: never less careful or kind, never more N, always in range", () => {
    const r = rng(831);
    for (let i = 0; i < 2000; i++) {
      const n = Object.fromEntries(TRAITS.map((t) => [t, Math.round(r() * 200 - 100) / 10])) as Nature;
      const m = maskOf(n);
      for (const t of TRAITS) { expect(m[t]).toBeGreaterThanOrEqual(-10); expect(m[t]).toBeLessThanOrEqual(10); }
      expect(m.C).toBeGreaterThanOrEqual(n.C - 0.05);
      expect(m.A).toBeGreaterThanOrEqual(n.A - 0.05);
      expect(Math.abs(m.N)).toBeLessThanOrEqual(Math.abs(n.N) + 0.05);
      expect([m.O, m.E]).toEqual([n.O, n.E]);
    }
  });

  it("lets only moods past 6 leak, strongest first", () => {
    expect(leaksOf(mood({ sad: 6, glad: -5 }))).toEqual([]);
    expect(leaksOf(mood({ sad: 7, excitement: 9, mad: -2 }))).toEqual([["excitement", 9], ["sad", 7]]);
    expect(leaksOf(null)).toEqual([]);
    expect(MASK.leakAt).toBe(6);
  });

  it("tells the thinker it is at work, and what leaks", () => {
    const calm = maskWords(N({ C: 8, N: 9 }), mood());
    expect(calm).toMatch(/ON THE CLOCK/);
    expect(calm).toMatch(/very careful/);
    expect(calm).not.toMatch(/Underneath/);
    const sad = maskWords(N({}), mood({ sad: 7 }));
    expect(sad).toMatch(/Underneath the mask you are sad and low, and the words come out flatter/);
    expect(maskWords(N({}), mood({ excitement: 8 }))).toMatch(/overshoots/);
  });

  it("never writes the other spelling of the daemons' name", () => {
    const r = rng(7);
    for (let i = 0; i < 200; i++) {
      const n = Object.fromEntries(TRAITS.map((t) => [t, r() * 20 - 10])) as Nature;
      const m = Object.fromEntries(AXES.map((a) => [a, r() * 20 - 10])) as Mood;
      expect(maskWords(n, m)).not.toMatch(/demon/i);
    }
  });

  it("wears the mask in the voice once, on the clock (HEAR IT)", () => {
    const v = workVoice("A warm, full voice.");
    expect(v).toBe(`A warm, full voice. ${MASK_VOICE}`);
    expect(workVoice(v)).toBe(v);
    expect(MASK_VOICE).not.toMatch(/demon/i);
  });
});
