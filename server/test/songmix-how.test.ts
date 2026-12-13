// T-831, SONGS OF THE MIND (DAEMONS docs/superpowers/plans/2026-12-13-songs-of-the-mind.md, Task 2): the shared mixer
// performs a daemon's own song with its nature's style and its mood's performance -- the approved notes untouched.
import { describe, expect, it } from "vitest";
import { songOf } from "../src/damagotchi/ownsong.js";
import { songVoicings } from "../src/shared/songmix.js";

const SPECIES = [1, 3, 309, 320, 313, 314, 290, 382, 4, 23];

describe("songmix without a How", () => {
  it("lays out today's notes exactly (Review Focus 3)", async () => {
    const out: Record<string, unknown> = {};
    for (const s of SPECIES) for (const share of [0.4, 1]) out[`${s}@${share}`] = songVoicings(songOf(s), songOf(s).map(() => share));
    await expect(JSON.stringify(out)).toMatchFileSnapshot("./__snapshots__/songmix-how.json");
  });
});

// ---- with a How (Task 2) ----
import { heardAt, type SongPart } from "../src/damagotchi/ownsong.js";
import { keyStep, performPart, songTimes as times } from "../src/shared/songmix.js";
import { REST, howOf, performanceOf, styleOf, type Backing, type SongStyle } from "../src/psyche/songstyle.js";
import type { Axis, Mood, Nature } from "../src/psyche/mind/types.js";

const AX: Axis[] = ["glad", "mad", "sad", "afraid", "companionship", "belonging", "engagement", "excitement"];
function rng(seed: number) { return () => ((seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296); }
const randomNature = (r: () => number): Nature => ({ O: Math.round(r() * 20 - 10), C: Math.round(r() * 20 - 10), E: Math.round(r() * 20 - 10), A: Math.round(r() * 20 - 10), N: Math.round(r() * 20 - 10) });
const randomState = (r: () => number) => ({ mood: Object.fromEntries(AX.map((a) => [a, Math.round(r() * 20 - 10)])) as Mood,
                                            base: Object.fromEntries(AX.map((a) => [a, 0])) as Mood, restless: Math.round(r() * 10) });
const inKey = (p: SongPart, m: number) => (p.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).includes((((m - p.tonic) % 12) + 12) % 12);
const withStyle = (p: Partial<SongStyle>) => ({ ...styleOf(null), ...p });
const ALL = Object.keys((await import("../data/songs.json", { with: { type: "json" } })).default.parts);

describe("songmix with a How", () => {
  it("keeps every tune pitch and every static's candidates (Review Focus 1)", () => {
    const r = rng(73);
    for (let k = 0; k < 40; k++) {
      const part = songOf(Number(ALL[Math.floor(r() * ALL.length)])).at(-1)!;
      for (let j = 0; j < 50; j++) {
        const style = styleOf(randomNature(r)), perf = performanceOf(randomState(r), style);
        for (const share of [0, 0.3, 0.7, 1]) {
          const heard = heardAt(part, share), got = performPart(part, share, 0, style, perf, j).tune;
          expect(got.map((n) => n.i)).toEqual(heard.map((_, i) => i));
          got.forEach((n, i) => heard[i].sure >= 1 ? expect(n.midi).toBe(heard[i].midi) : expect(n.candidates).toEqual(heard[i].candidates));
        }
      }
    }
  });
  it("keeps the hook's relative lengths, however RESTLESS", () => {
    const part = songOf(1)[0], style = styleOf(null);
    const calm = performPart(part, 1, 0, style, REST).tune, rest = performPart(part, 1, 0, style, { ...REST, drift: 1 }).tune;
    for (let i = 1; i < 7; i++) expect(rest[i].at).toBeCloseTo(calm[i].at, 6);
  });
  it("is quicker by its tempo", () => {
    const part = songOf(1)[0], style = styleOf(null);
    const slow = times([part], { styles: [style], perf: REST, seed: 0 }).ms, fast = times([part], { styles: [style], perf: { ...REST, tempo: 1.25 }, seed: 0 }).ms;
    expect(fast).toBeCloseTo(slow * 0.8, 0);
  });
  it("harmonises learned notes only, in the key", () => {
    const part = songOf(1)[0], style = withStyle({ voices: 3 });
    const half = performPart(part, 0.5, 0, style, REST), learned = half.tune.filter((n) => n.midi !== null).length;
    expect(half.harmony.length).toBe(learned);
    for (const h of half.harmony) expect(inKey(part, h.midi)).toBe(true);
    expect(performPart(part, 0, 0, style, REST).harmony.length).toBe(0);
  });
  it("lays every backing in the key, and 'held' as written", () => {
    for (const id of [1, 309, 23, 37]) {
      const part = songOf(id).at(-1)!, written = new Set(part.bass.map(([m]) => (m % 12 + 12) % 12));
      for (const backing of ["held", "drone", "broken", "pulse", "walk"] as Backing[]) {
        const { bass } = performPart(part, 1, 0, withStyle({ backing }), REST);
        for (const v of bass) expect(inKey(part, v.midi) || written.has((v.midi % 12 + 12) % 12)).toBe(true);
        if (backing === "held") expect(bass.map((v) => v.midi)).toEqual(part.bass.map(([m]) => m));
      }
    }
    expect(keyStep({ tonic: 0, minor: false }, 60, -2)).toBe(57);
  });
  it("lights the staves at the notes the mixer sounds (Review Focus 4)", () => {
    const parts = songOf(3), how = howOf([null, null, null], null, randomState(rng(5)), 9);
    const t = times(parts, how), v = songVoicings(parts, parts.map(() => 1), how);
    const sounded = new Set(v.map((n) => n.at.toFixed(6)));
    for (const row of t.notes) for (const at of row) expect(sounded.has(at.toFixed(6))).toBe(true);
  });
});
