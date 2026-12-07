// C-572: the words a daemon has learned -- SHOWN, FOUND and TRIED -- kept with it, and the lines made ready in its own voice.
import { describe, expect, it } from "vitest";
import { FIRST, heardIn, HEARD_MOST, knownWords, learn, LINES_MOST, nothingLearned, readLearned, speechLine, stageOf, taught, toSay, wordOf, type Learned } from "../src/damagotchi/words.js";

const start = () => nothingLearned(1, ["PIP", "Sam"]);
const days = (l: Learned, said: string, ...ds: string[]) => ds.reduce((x, d) => heardIn(x, said, "", d), l);

describe("the words a daemon has (C-572)", () => {
  it("starts with a few, its own name and its person's first", () => {
    expect(knownWords(start())).toEqual(["pip", "sam", ...FIRST]);
    expect(speechLine(start())).toMatch(/still learning to speak\. Say one to three words.*pip, sam, yes/);
  });
  it("SHOWN: is taught one at once", () => {
    for (const s of ["say ball", "Say 'ball'.", "Can you say ball?", "say the word ball, please"]) expect(taught(s)).toBe("ball");
    for (const s of ["say hello to them", "they say ball", "say", "say 42"]) expect(taught(s)).toBeNull();
    expect(heardIn(start(), "say ball", "", "2026-12-01").words).toEqual({ ball: "shown" });
  });
  it("FOUND: one said on three days within two weeks is its own", () => {
    expect(days(start(), "the garden the garden", "2026-12-01", "2026-12-01", "2026-12-02").words).toEqual({});
    expect(days(start(), "the garden", "2026-12-01", "2026-12-02", "2026-12-05").words).toEqual({ the: "found", garden: "found" });
    expect(days(start(), "garden", "2026-11-01", "2026-11-02", "2026-12-05").words).toEqual({});
  });
  it("TRIED: kept, or let go", () => {
    const l = learn(start(), "lake", "tried");
    expect(knownWords(l)).toContain("lake");
    expect(knownWords(learn(l, "lake", "tried", false))).not.toContain("lake");
  });
  it("its sentences grow with its words", () => {
    const many = (n: number) => ({ ...start(), words: Object.fromEntries(Array.from({ length: n }, (_, i) => [`w${i}`, "found" as const])) });
    expect([0, 49, 50, 299, 300].map((n) => stageOf(many(n)))).toEqual(["words", "words", "phrases", "phrases", "talk"]);
    expect(speechLine(many(2000)).length).toBeLessThan(1400);
  });
  it("keeps the short lines it says that are all its own words, and says the latest first", () => {
    const l = heardIn(learn(start(), "ball", "shown"), "hi", "Yes! More ball, Sam. I would like a sandwich.", "2026-12-01");
    expect(l.lines).toEqual(["More ball, Sam."]);
    expect(toSay(l).slice(0, 2)).toEqual(["More ball, Sam.", "ball"]);
    let m = l;
    for (const a of FIRST) for (const b of FIRST) for (const c of FIRST) m = heardIn(m, "hi", `${a} ${b} ${c}.`, "2026-12-01");
    expect(m.lines.length).toBe(LINES_MOST);
  });
  it("is not upset by odd words, a bad keeping, or far too many", () => {
    expect([wordOf("Ball"), wordOf(" éclair "), wordOf("two words"), wordOf("x".repeat(40)), wordOf(3), wordOf("<b>")]).toEqual(["ball", "éclair", null, null, null, null]);
    expect(days(start(), "constructor __proto__ toString", "2026-12-01", "2026-12-02", "2026-12-03").words).toMatchObject({ tostring: "found" });
    expect(Object.keys(days(start(), "constructor", "2026-12-01", "2026-12-02", "2026-12-03").words)).toEqual(["constructor"]);
    expect([readLearned(null), readLearned("nonsense"), readLearned("[]")]).toEqual([{}, {}, {}]);
    const lots = Array.from({ length: 900 }, (_, i) => "z" + [...String(i)].map((c) => "abcdefghij"[+c]).join("")).join(" ");
    expect(Object.keys(heardIn(start(), lots, "", "2026-12-01").heard).length).toBe(HEARD_MOST);
  });
});

it("never learns a word a daemon may not say (C-700)", () => {
  const l = heardIn(nothingLearned(1, ["PIP"]), "say shit", "Okay!", "2026-12-07");
  expect(knownWords(l)).not.toContain("shit");
  let f = nothingLearned(1, ["PIP"]);
  for (const d of ["05", "06", "07"]) f = heardIn(f, "oh shit the ball", "Ball!", `2026-12-${d}`);
  expect(Object.keys(f.words)).toContain("ball");
  expect(Object.keys(f.words)).not.toContain("shit");
});
