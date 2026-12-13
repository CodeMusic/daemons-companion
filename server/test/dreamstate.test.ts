// T-831: the dreams plan, Task 2 -- a daemon dreams as it is: what stands out in its State, and nothing else
import { describe, expect, it } from "vitest";
import { dreamAsk, dreamerSaid, standsOut, uneasy } from "../src/damagotchi/dreams.js";
import { AXES, type Mood, type Nature, type State } from "../src/psyche/mind/index.js";

const zeroMood = (): Mood => Object.fromEntries(AXES.map((a) => [a, 0])) as Mood;
const state = (nature: Partial<Nature> = {}, mood: Partial<Mood> = {}, more: Partial<State> = {}): State => {
  const n = { O: 0, C: 0, E: 0, A: 0, N: 0, ...nature };
  return { nature: n, species: n, mood: { ...zeroMood(), ...mood }, base: zeroMood(), restless: 0, strongest: null, causes: [],
           thought: null, valence: 0, arousal: 0, blend: null, ...more };
};
const night = { from: "2026-12-12T23:00:00Z", to: "2026-12-13T07:00:00Z", hours: 8, stirs: 0, tucked: false };

describe("T-831: the dreamer is told what stands out (the dreams plan, Task 2)", () => {
  it("names only the traits 4 or more from 0, by their end", () => {
    const [how] = standsOut(state({ O: 6, C: 0, E: -5, A: 2, N: 4 }));
    expect(how).toMatch(/things become other things, all at once/);
    expect(how).toMatch(/empty places, you alone or watching/);
    expect(how).toMatch(/things that chase, slip, get lost or arrive late/);
    expect(how).not.toMatch(/a path through it|scenes drift|helpers|strangers/);
  });
  it("names each mood 4 or more over its base as the night's weather, and RESTLESS 6 or more", () => {
    const s = state({}, { glad: 5, sad: 3, engagement: 4 }, { restless: 6 });
    const weather = standsOut(s).find((l) => l.startsWith("Tonight's weather"))!;
    expect(weather).toMatch(/warm light/);
    expect(weather).toMatch(/a puzzle, a craft/);
    expect(weather).toMatch(/scenes that change before they finish/);
    expect(weather).not.toMatch(/rain/);
    const based = state({}, { glad: 5 }); based.base.glad = 3;
    expect(standsOut(based)).toEqual([]);
  });
  it("hands over the strongest cause and the thought, to come back disguised", () => {
    const s = state({}, {}, { strongest: { kind: "chat", why: "the move", at: 0, axis: "sad", size: 2 }, thought: { axis: "sad", why: "left behind" } });
    expect(standsOut(s)).toEqual(["What comes back, never plainly: the move; left behind."]);
  });
  it("near 0 everywhere, the dreamer is told what it was told before", () => {
    const w = { nickname: "PING", entry: "Asks one question.", feelings: "a little GLAD" };
    expect(dreamerSaid({ ...w, state: state({ O: 3, N: -3 }, { glad: 3 }) })).toBe(dreamerSaid(w));
    expect(dreamAsk(night, "a walk", { ...w, state: state({ N: 3 }) })).toBe(dreamAsk(night, "a walk", w));
  });
  it("lets an afraid or anxious daemon dream uneasily, always ending safe", () => {
    expect(uneasy(state({ N: 4 }))).toBe(true);
    expect(uneasy(state({}, { afraid: 4 }))).toBe(true);
    expect(uneasy(state({ N: 3 }, { afraid: 3 }))).toBe(false);
    const ask = dreamAsk(night, null, { nickname: "PING", state: state({ N: 5 }) });
    expect(ask).toMatch(/uneasy if it must be, but it ends somewhere safe/);
    expect(ask).not.toMatch(/Strange, gentle/);
    expect(dreamAsk(night, null, { nickname: "PING", state: state({ N: 5 }) }, "short")).toMatch(/ending somewhere safe/);
  });
});

describe("T-831: openness tilts how the two tellings join (the dreams plan, Task 6)", () => {
  it("tilts toward all-at-once when open, in-order when not, and not at all between", async () => {
    const { mergeAsk } = await import("../src/damagotchi/dreams.js");
    expect(mergeAsk("I dreamt a.", "I dreamt b.", { nickname: "P", state: state({ O: 5 }) })).toMatch(/Keep more of the all-at-once telling/);
    expect(mergeAsk("I dreamt a.", "I dreamt b.", { nickname: "P", state: state({ O: -4 }) })).toMatch(/Keep more of the in-order telling/);
    expect(mergeAsk("I dreamt a.", "I dreamt b.", { nickname: "P", state: state({ O: 3 }) })).toBe(mergeAsk("I dreamt a.", "I dreamt b.", { nickname: "P" }));
  });
});
