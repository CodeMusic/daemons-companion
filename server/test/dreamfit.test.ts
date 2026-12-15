// T-831: the dreams plan, Task 4 -- a written dream's image chosen by fit; the hash only breaks ties
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DREAM_IMAGES, dreamImage, dreamWords, fitOf, IMAGE_FIT, quality, DREAM_TITLES, type Quality } from "../src/damagotchi/dreams.js";
import { AXES, type Mood, type Nature, type State } from "../src/psyche/mind/index.js";

const zeroMood = (): Mood => Object.fromEntries(AXES.map((a) => [a, 0])) as Mood;
const state = (nature: Partial<Nature> = {}, mood: Partial<Mood> = {}): State => {
  const n = { O: 0, C: 0, E: 0, A: 0, N: 0, ...nature };
  return { nature: n, species: n, mood: { ...zeroMood(), ...mood }, base: zeroMood(), restless: 0, strongest: null, causes: [],
           thought: null, valence: 0, arousal: 0, blend: null };
};
// fifty nights as the code before the dreams plan wrote them (recorded from it, 2026-12-13): words, then the image
const FIXTURE: [string, number | null, number, number, string, number][] = JSON.parse(readFileSync(new URL("./dreamfit-fixture.json", import.meta.url), "utf8"));
const nightOf = ([to, , hours, stirs]: (typeof FIXTURE)[number]) =>
  ({ from: new Date(Date.parse(to) - hours * 3600000).toISOString(), to, hours, stirs, tucked: false });
const guessed = (hours: number, stirs: number): Quality => (hours >= 7 && stirs <= 2 ? "vivid" : hours < 5 || stirs > 4 ? "broken" : "quiet");

describe("T-831: a written dream fits the daemon (the dreams plan, Task 4)", () => {
  it("tags every one of the sixteen images", () => {
    expect(IMAGE_FIT).toHaveLength(DREAM_TITLES.length);
    for (const tags of IMAGE_FIT) expect(tags.length).toBeGreaterThan(0);
  });
  it("with no state, every night is the dream it always was", () => {
    for (const f of FIXTURE) {
      const n = nightOf(f);
      expect(dreamWords(n, "X", f[1])).toBe(f[4]);
      expect(dreamImage({ ...n, personality: f[1], quality: guessed(f[2], f[3]) })).toBe(f[5]);
    }
  });
  it("chooses an image that fits what stands out", () => {
    const s = state({}, { engagement: 5 });
    for (const f of FIXTURE.slice(0, 10)) {
      const n = nightOf(f), image = dreamImage({ ...n, personality: f[1], quality: quality(n) }, s);
      expect(IMAGE_FIT[image]).toContain("engagement");
    }
    expect(fitOf(5, state({ O: 6, N: -5 }, { excitement: 4 }))).toBe(3);
    expect(fitOf(5, null)).toBe(0);
  });
  it("tells the words and the game the same image", () => {
    const s = state({ O: 5 }, { excitement: 6 });
    for (const f of FIXTURE.slice(0, 10)) {
      const n = nightOf(f), image = dreamImage({ ...n, personality: f[1], quality: quality(n) }, s);
      const words = dreamWords(n, "X", f[1], s);
      expect(words).toMatch(/^I dreamt (of|in pieces:) /);
      // the image chosen first is the one the words begin with
      expect(words.replace(/^I dreamt (of |in pieces: )/, "").startsWith(DREAM_IMAGES[image])).toBe(true);
      expect(dreamImage({ ...n, personality: f[1], quality: quality(n), image })).toBe(image);
    }
  });
});
