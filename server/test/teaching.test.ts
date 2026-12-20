// CALLOW SCHOOL stage 4 (DAEMONS apps-suite plan): the house style as a recipe, the syllabus whole or in part, the paper,
// what the teacher is handed, and which daemon teaches. MIND: no model is asked here.
import { describe, expect, it } from "vitest";
import { BOARD_LINES, briefing, characterOf, citesOnly, houseRecipe, papersAt, proposalIn, readLesson, readPaper, readPlan,
         readDiscipline, readShortMark, regenerate, syllabusAbout, teacherFor, UNSURE, type PlanModule } from "../src/lifemanagement/teaching.js";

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
  it("FACULTY: given the course's discipline, the strongest love of it wins among equals, before nature", () => {
    const f = (id: number, strength: number, O = 0) => ({ ...c(id, true, ["FLOW"], O), faculty: strength ? [{ discipline: "LIFE" as const, strength }] : [] });
    const all = [f(1, 0, 9), f(2, 1), f(3, 3)];
    expect(teacherFor("botany", all, [], "LIFE")!.id).toBe(3);
    expect(teacherFor("botany", all, [3], "LIFE")!.id).toBe(2);   // a strength of 1 (10) outweighs an O + C of 9
    expect(teacherFor("botany", [c(4, false, [], 0), f(5, 0)], [], "LIFE")!.id).toBe(5);   // staff still first
  });
  it("reads the one discipline an answer names", () => {
    expect(readDiscipline("EARTH AND SKY.")).toBe("EARTH AND SKY");
    expect(readDiscipline("I would say Music and Art")).toBe("MUSIC AND ART");
    expect(readDiscipline("cooking")).toBeNull();
  });
});

// the user, 2026-12-16: "callow lessons to have diagrams too" -- the teacher names the parts, code draws them
import { diagramWords, LESSON_ASK as BOOK_ASK, readDiagram } from "../src/lifemanagement/teaching.js";
describe("a lesson's diagram", () => {
  const lesson = "PLACARD: Water goes round\nBOARD: sun lifts water\nBOOK: The sun warms the sea.\n";
  it("is asked for with the lesson, and read into one of five shapes", () => {
    expect(BOOK_ASK).toContain("DIAGRAM: <flow, cycle, parts, compare or map>");
    const l = readLesson(lesson + "DIAGRAM: cycle | The water cycle\nSTEP: Evaporation\nSTEP: Condensation\nSTEP: Rain");
    expect(l?.diagram).toEqual({ kind: "cycle", title: "The water cycle", steps: ["Evaporation", "Condensation", "Rain"] });
    expect(l?.book).toEqual(["The sun warms the sea."]);
  });
  it("reads parts, compare and map, each with its limits", () => {
    expect(readDiagram("DIAGRAM: parts | A cell\nWHOLE: Cell\nPART: Nucleus\nPART: Membrane")).toMatchObject({ kind: "parts", whole: "Cell", parts: ["Nucleus", "Membrane"] });
    expect(readDiagram("DIAGRAM: compare | Two trees\nSIDES: Oak | Pine\nROW: broad leaves | needles")).toMatchObject({ sides: ["Oak", "Pine"], rows: [["broad leaves", "needles"]] });
    const map = readDiagram("**DIAGRAM:** map | Food\nLINK: Sun -> Grass | feeds\nLINK: Grass → Rabbit | eaten by");
    expect(map).toMatchObject({ kind: "map", links: [{ from: "Sun", to: "Grass", label: "feeds" }, { from: "Grass", to: "Rabbit", label: "eaten by" }] });
    const many = readDiagram("DIAGRAM: flow\n" + Array.from({ length: 12 }, (_, i) => `STEP: s${i}`).join("\n"));
    expect(many && "steps" in many ? many.steps.length : 0).toBe(7);
  });
  it("leaves off a diagram that does not hold together; the lesson stands", () => {
    const l = readLesson(lesson + "DIAGRAM: flow | Too short\nSTEP: Only one");
    expect(l).not.toBeNull();
    expect(l?.diagram).toBeUndefined();
    expect(readDiagram("DIAGRAM: spiral\nSTEP: a\nSTEP: b")).toBeNull();
    expect(readDiagram("STEP: a\nSTEP: b")).toBeNull();
  });
  it("can be told in words, for the teacher's sources and anyone who cannot see it", () => {
    expect(diagramWords({ kind: "cycle", title: "Rain", steps: ["Sea", "Cloud"] })).toBe("Rain: Sea, then Cloud, and back to Sea");
    expect(diagramWords({ kind: "map", title: "", links: [{ from: "A", to: "B", label: "" }] })).toBe("A leads to B");
  });
});
