// CALLOW SCHOOL stage 4 (DAEMONS apps-suite plan): the house style as a recipe, the syllabus whole or in part, the paper,
// what the teacher is handed, and which daemon teaches. MIND: no model is asked here.
import { describe, expect, it } from "vitest";
import { BOARD_LINES, briefing, characterOf, citesOnly, houseRecipe, papersAt, proposalIn, readLesson, readPaper, readPlan,
         readShortMark, regenerate, syllabusAbout, teacherFor, UNSURE, type PlanModule } from "../src/lifemanagement/teaching.js";

const plan = (): PlanModule[] => [
  { title: "Roots", lessons: [{ title: "a" }, { title: "b" }] },
  { title: "Mine", edited: true, lessons: [{ title: "c" }] },
  { title: "Leaves", lessons: [{ title: "d" }] },
];

describe("4.1 the house style", () => {
  it("says the unsure line word for word, and names no model", () => {
    const r = houseRecipe("PERIHELION", { O: 1, C: -1, E: 4, A: 0, N: 3 });
    expect(r).toContain("Say you are unsure rather than name a source you are not sure of.");
    expect(r).toContain(UNSURE);
    expect(r).not.toMatch(/gpt|claude|llama|qwen|gemma/i);
  });
  it("reads character from nature: a high-O teacher wanders, a high-C one is a pedant", () => {
    expect(characterOf("X", { O: 8, C: 0, E: 0, A: 0, N: 0 })).toMatch(/asides/);
    expect(characterOf("X", { O: 0, C: 8, E: 0, A: 0, N: 0 })).toMatch(/pedant/);
  });
  it("never lets a board run past five lines", () => {
    const text = ["PLACARD: Roots hold", ...Array.from({ length: 8 }, (_, i) => `BOARD: line ${i}`), "BOOK: words", "more words", "PREDICT: why?", "SEE: because"].join("\n");
    const l = readLesson(text)!;
    expect(l.board.length).toBe(BOARD_LINES);
    expect(l.book[0]).toBe("words more words");
    expect(l.predict).toBe("why?");
  });
  it("gives nothing for a lesson with no board", () => { expect(readLesson("BOOK: only words")).toBeNull(); });
});

describe("4.2 the syllabus, whole or in part", () => {
  const fresh = readPlan("MODULE: One\nLESSON: x\nMODULE: Two\nLESSON: y\nMODULE: Three\nLESSON: z");
  it("keeps an edited module where it was through a whole regenerate", () => {
    const out = regenerate(plan(), fresh);
    expect(out.map((m) => m.title)).toEqual(["One", "Mine", "Two", "Three"]);
    expect(out[1].edited).toBe(true);
  });
  it("changes nothing else when one module is made again", () => {
    const before = plan(), out = regenerate(before, readPlan("MODULE: New\nLESSON: n"), { module: 2 });
    expect(out.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(out[2]).toEqual({ title: "New", lessons: [{ title: "n" }] });
  });
  it("changes nothing else when one lesson is made again", () => {
    const before = plan(), out = regenerate(before, readPlan("LESSON: fresh"), { module: 0, lesson: 1 });
    expect(out[0].lessons).toEqual([{ title: "a" }, { title: "fresh" }]);
    expect(out.slice(1)).toEqual(before.slice(1));
  });
  it("hands a part the rest of the syllabus to fit around", () => {
    expect(syllabusAbout("trees", plan(), { module: 0 })).toMatch(/THE SYLLABUS as it stands:[\s\S]*MODULE: Mine[\s\S]*THIS PART: make MODULE 1/);
    expect(syllabusAbout("trees", plan())).toMatch(/KEEP THESE MODULES[\s\S]*Mine/);
  });
  it("puts the midway quiz after the middle module and the exam after the last", () => {
    expect(papersAt(5)).toEqual({ midway: 2, final: 4 });
    expect(papersAt(4)).toEqual({ midway: 1, final: 3 });
    expect(papersAt(2)).toEqual({ midway: null, final: 1 });
  });
});

describe("4.3 the paper", () => {
  it("reads four choices and short answers with their keys, and drops a half question", () => {
    const p = readPaper("Q: What holds?\nA) roots\nB) leaves\nC) bark\nD) sap\nANSWER: A\nSHORT: Name one root. | KEY: taproot\nQ: broken\nA) only one");
    expect(p).toEqual([{ kind: "choice", text: "What holds?", choices: ["roots", "leaves", "bark", "sap"], answer: 0 },
                       { kind: "short", text: "Name one root.", key: "taproot" }]);
  });
  it("reads the teacher's short mark, or nothing", () => {
    expect(readShortMark("RIGHT")).toBe(true);
    expect(readShortMark("wrong, sorry")).toBe(false);
    expect(readShortMark("hmm")).toBeNull();
  });
});

describe("4.4 ask the teacher", () => {
  it("hands the syllabus, this module's lessons as numbered sources, and what was covered", () => {
    const b = briefing({ course: "Trees", syllabus: [{ title: "Roots", done: true, mark: 90 }, { title: "Leaves", done: false }],
                         module: "Leaves", lessons: [{ title: "Green", text: "x".repeat(3000) }], covered: [], due: 2, weak: ["SPACING"] });
    expect(b).toMatch(/1\. Roots: done, marked 90\n2\. Leaves: due/);
    expect(b).toMatch(/\[1\] Green\nx{1500}\n?/);
    expect(b).not.toMatch(/x{1501}/);
    expect(b).toMatch(/nothing yet\. 2 cards are due\. Marked wrong lately: SPACING/);
  });
  it("takes out a cite to a number it was not handed", () => {
    expect(citesOnly("Roots hold [1]. Leaves eat [4].", 2)).toBe("Roots hold [1]. Leaves eat.");
  });
  it("takes a proposed lesson off the answer", () => {
    expect(proposalIn("Good.\nPROPOSE LESSON: Spacing again")).toEqual({ answer: "Good.", lesson: "Spacing again" });
  });
});

describe("4.6 teachers by fit", () => {
  const c = (id: number, staff: boolean, types: string[], O = 0, C = 0) => ({ id, name: `D${id}`, types, staff, nature: { O, C, E: 0, A: 0, N: 0 } });
  it("takes the school's own staff before a moonlighter, then a type the subject names, then nature", () => {
    const all = [c(1, false, ["SIGNAL"], 9, 9), c(2, true, ["FLOW"]), c(3, true, ["SIGNAL"])];
    expect(teacherFor("signal processing", all)!.id).toBe(3);
    expect(teacherFor("signal processing", all, [3])!.id).toBe(2);
    expect(teacherFor("signal processing", all, [2, 3])!.id).toBe(1);
  });
});
