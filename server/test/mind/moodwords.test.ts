// T-831: a daemon's moods in words, one table and one way of judging strength for every platform (psyche/mind/words.ts;
// DAEMONS docs/superpowers/specs/2026-12-24-shared-mood-words-design.md)
import { describe, expect, it } from "vitest";
import species from "../../data/species.json" with { type: "json" };
import { maskWords } from "../../src/psyche/mask.js";
import { AT_EASE, AXES, DEFAULT_CONFIG, MOOD_WORDS, NATURE_WORDS, RESTLESS_WORDS, TRAITS, degreeOf, mindNew, mindRead, moodSaid, moodsApart, saidAs,
         type Axis, type Mood, type Nature, type State } from "../../src/psyche/mind/index.js";

const REST = mindRead(mindNew({ O: 0, C: 0, E: 0, A: 0, N: 0 }, 0), 0, DEFAULT_CONFIG);
const S = (mood: Partial<Mood>, o: Partial<State> = {}): State => ({ ...REST, mood: { ...REST.mood, ...mood }, ...o });
const said = (s: State) => moodSaid(s).map((x) => saidAs(x));

describe("the mood words", () => {
  it("has a word and a phrase at both ends of every mood, and for RESTLESS", () => {
    for (const a of AXES) for (const e of ["high", "low"] as const) {
      expect(MOOD_WORDS[a][e].word, `${a} ${e}`).toBeTruthy();
      expect(MOOD_WORDS[a][e].phrase, `${a} ${e}`).toBeTruthy();
    }
    expect(RESTLESS_WORDS.word && RESTLESS_WORDS.phrase && AT_EASE).toBeTruthy();
  });
  it("never uses one end's word for another, a mood's or a trait's", () => {
    const ends = [...AXES.flatMap((a) => (["high", "low"] as const).map((e) => ({ at: `${a} ${e}`, ...MOOD_WORDS[a][e] }))),
      ...TRAITS.flatMap((t) => (["high", "low"] as const).map((e) => ({ at: `${t} ${e}`, ...NATURE_WORDS[t][e] }))),
      { at: "restless", ...RESTLESS_WORDS }, { at: "nothing", word: AT_EASE, phrase: AT_EASE }];
    for (const a of ends) for (const b of ends) if (a.at !== b.at)
      expect(` ${`${b.word} ${b.phrase}`.replace(/[^a-z-]+/g, " ")} `, `${a.word} (${a.at}) in ${b.at}`).not.toContain(` ${a.word} `);
  });
  it("speaks of nobody as you, so a card and a chat can both say it", () => {
    for (const a of AXES) for (const e of ["high", "low"] as const) expect(`${MOOD_WORDS[a][e].word} ${MOOD_WORDS[a][e].phrase}`).not.toMatch(/\b(you|it|its)\b/);
  });
  it("is silent under 2, a little from 2, plain from 5, very from 8, unrounded", () => {
    const at = (sad: number) => said(S({ sad }))[0] ?? null;
    expect([1.99, 2, 4.99, 5, 7.99, 8].map(at)).toEqual([null, "a little sad", "a little sad", "sad", "sad", "very sad"]);
    expect(at(-3)).toBe("a little light-hearted");
    expect(degreeOf(NaN)).toBeNull();
  });
  it("never says a little close, a little cared for or a little at peace", () => {
    expect(said(S({ companionship: 2.5 }))).toEqual(["close"]);
    expect(said(S({ belonging: 3 }))).toEqual(["cared for"]);
    expect(said(S({ mad: -2 }))).toEqual(["at peace"]);
    expect(said(S({ companionship: 9 }))).toEqual(["very close"]);
    expect(said(S({ companionship: -3 }))).toEqual(["a little lonely"]);
  });
  it("reads a mood half as it is and half from its rest", () => {
    const base = { ...REST.base, afraid: 3 };
    expect(said(S({ afraid: 3 }, { base }))).toEqual([]);
    expect(said(S({ afraid: 6 }, { base }))).toEqual(["a little afraid"]);
    expect(said(S({ afraid: 6.5 }, { base }))).toEqual(["afraid"]);
  });
  it("names no mood for any species at rest, without a bond", () => {
    const loud: string[] = [];
    for (const [id, s] of Object.entries(species as unknown as Record<string, { nature?: Nature }>)) {
      if (!s.nature) continue;
      const st = mindRead(mindNew(s.nature, 0), 0, DEFAULT_CONFIG);
      if (moodSaid(st).length) loud.push(id);
    }
    expect(loud).toEqual([]);
  });
  it("puts the strongest first, RESTLESS among them", () => {
    expect(said(S({ glad: 3, sad: -6 }, { restless: 8.5 }))).toEqual(["very restless", "light-hearted", "a little glad"]);
  });
  it("says a blend in place of its two moods, as strong as the nearer of them", () => {
    const made: [State["blend"], Partial<Mood>][] = [["hurt", { mad: 6, sad: 8 }], ["homesick", { sad: 6, companionship: -7 }], ["in awe", { afraid: 6, engagement: 9 }]];
    for (const [blend, mood] of made) {
      const s = S({ ...mood, glad: -3 }, { blend });
      expect(moodSaid(s).map((x) => [x.name, x.value, saidAs(x)])).toEqual([[blend, 6, blend], ["glad", -3, "a little joyless"]]);
      expect(moodsApart(s)).toHaveLength(3);
    }
  });
  it("is what shows through THE MASK, in the phrase", () => {
    for (const a of AXES as readonly Axis[]) {
      const w = maskWords(null, { ...REST.mood, [a]: 9 });
      expect(w).toContain(`Underneath the mask you are ${MOOD_WORDS[a].high.phrase}, `);
    }
    expect(maskWords(null, { ...REST.mood, sad: -9 })).not.toContain("Underneath");
  });
});
