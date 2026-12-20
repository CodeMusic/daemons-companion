// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// CALLOW SCHOOL, a new course and its teacher (DAEMONS docs/superpowers/plans/2026-12-14-daemon-apps-suite.md, stage 4).
// MIND: the house style as a recipe (4.1), the syllabus whole or in part (4.2), quizzes and the exam (4.3), what the
// teacher is handed when asked (4.4) and which daemon teaches (4.6). It writes what a thinker is asked and reads what
// came back; it never calls a model, and names none. The hub (api.ts, POST /api/ai/school) hands the words to a thinker;
// the site (daemons-eudaimonia src/school.ts) keeps the course and gives every mark that code can give.
//
// Patterns borrowed from the user's own older work (Musai's planner and CodeMusai University, read 2026-12-14): the
// teacher's briefing in three blocks, THE SYLLABUS / THIS MODULE / WHAT WE HAVE COVERED; numbered sources, cited only by
// their numbers; a part made again fits around the rest, which it is handed. Every word a person reads is DRAFT.
import type { Nature } from "../psyche/mind/types.js";

const clean = (v: unknown, most: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, most);
const tagged = (line: string) => /^[\s*#>\-\d.)]*([A-Z][A-Z ]{1,24}?)\s*[:\-]\s*(.*)$/.exec(line.replace(/\*\*/g, ""));

// ---- 4.1 THE BOARD, THEN THE BOOK, as a recipe -------------------------------------------------------------------------
/** word for word (the plan, 4.1): a teacher never makes a citation up */
export const UNSURE = "Say you are unsure rather than name a source you are not sure of.";
export const BOARD_LINES = 5;

/** the teacher's character, read from its nature (ONE MIND's OCEAN, -10..10): how it teaches, not what */
export function characterOf(name: string, n: Nature | null): string {
  const o = n ?? { O: 0, C: 0, E: 0, A: 0, N: 0 }, lines: string[] = [];
  if (o.O >= 4) lines.push("You wander into asides that delight you, then find your way back to the point.");
  else if (o.O <= -4) lines.push("You keep to the well-trodden way through a subject, and trust it.");
  if (o.C >= 4) lines.push("You are a pedant: words used exactly, steps in order, nothing skipped.");
  else if (o.C <= -4) lines.push("You teach loosely and by feel, and you forgive a messy answer that has the idea.");
  if (o.E >= 4) lines.push("You teach out loud, warmly, as if to a full room.");
  else if (o.E <= -4) lines.push("You are quiet and brief; a pause does some of your teaching.");
  if (o.A >= 4) lines.push("You are gentle with a mistake and say what was right in it first.");
  else if (o.A <= -4) lines.push("You are blunt about a mistake; you respect the learner too much to pretend.");
  if (o.N >= 4) lines.push("You worry a little that a point did not land, and check.");
  return [`You are ${name}, a teacher at CALLOW SCHOOL.`, ...lines].join(" ");
}

/** the house style, as every lesson of every course is taught (DAEMONS docs/superpowers/specs: "THE BOARD, THEN THE BOOK") */
export function houseRecipe(name: string, n: Nature | null): string {
  return [
    characterOf(name, n),
    "Teach THE BOARD, THEN THE BOOK: first what fits on a chalk board, read from the back of the room; then the book, which explains it.",
    "Ask the learner to PREDICT before you show them, then let them SEE.",
    "Where the shape of an idea helps, give it as a diagram: plain labels, nothing a picture would need to explain.",
    "Write plainly, for a beginner. Prefer one true example to three vague ones.",
    UNSURE,
  ].join("\n");
}

// ---- a lesson's diagram: the teacher names its parts, code draws it (the user, 2026-12-16: "callow lessons to have
// diagrams too") -- a model only fills words, so it never draws: it writes one of five shapes in tagged lines, and the
// app lays the shape out. A diagram that does not read is left off; the lesson stands without it. Every word DRAFT.
export const DIAGRAM_KINDS = ["flow", "cycle", "parts", "compare", "map"] as const;
export type DiagramKind = typeof DIAGRAM_KINDS[number];
export type Diagram =
  | { kind: "flow" | "cycle"; title: string; steps: string[] }                          // in order; a cycle comes back round
  | { kind: "parts"; title: string; whole: string; parts: string[] }                    // a whole and what it is made of
  | { kind: "compare"; title: string; sides: [string, string]; rows: [string, string][] }   // two things, point by point
  | { kind: "map"; title: string; links: { from: string; to: string; label: string }[] };   // ideas and how they connect
export const DIAGRAM_MOST = { steps: 7, parts: 7, rows: 6, links: 8, words: 40 };
export const DIAGRAM_ASK = [
  "Where a picture would help, add ONE diagram after the lesson, in these tagged lines (leave it out if none would):",
  "DIAGRAM: <flow, cycle, parts, compare or map> | <its title>",
  "  flow or cycle: STEP: <a short step> (2 to 7 of these, in order)",
  "  parts: WHOLE: <the whole>, then PART: <a part> (2 to 7)",
  "  compare: SIDES: <one thing> | <the other>, then ROW: <this side> | <that side> (1 to 6)",
  "  map: LINK: <an idea> -> <another idea> | <how they connect> (2 to 8)",
  "Each label at most five words.",
].join("\n");
const label = (v: string) => clean(v.replace(/[|]/g, " "), DIAGRAM_MOST.words);
type DiagramDraft = { kind: string; title: string; steps: string[]; whole: string; parts: string[]; sides: string[]; rows: [string, string][];
                      links: { from: string; to: string; label: string }[] };
const newDraft = (kind: string, title: string): DiagramDraft => ({ kind, title, steps: [], whole: "", parts: [], sides: [], rows: [], links: [] });
/** one tagged line into the diagram being read; false when the tag is not a diagram's */
function diagramLine(d: DiagramDraft, tag: string, v: string): boolean {
  const two = v.split("|").map((x) => label(x)).filter(Boolean);
  if (tag === "STEP") d.steps.length < DIAGRAM_MOST.steps && label(v) && d.steps.push(label(v));
  else if (tag === "WHOLE") d.whole = label(v);
  else if (tag === "PART") d.parts.length < DIAGRAM_MOST.parts && label(v) && d.parts.push(label(v));
  else if (tag === "SIDES") { if (two.length === 2) d.sides = two; }
  else if (tag === "ROW") { if (two.length === 2 && d.rows.length < DIAGRAM_MOST.rows) d.rows.push([two[0], two[1]]); }
  else if (tag === "LINK") {
    const [ends, how = ""] = v.split("|"), m = /^(.+?)\s*(?:->|→|=>)\s*(.+)$/.exec(ends ?? "");
    if (m && d.links.length < DIAGRAM_MOST.links && label(m[1]) && label(m[2])) d.links.push({ from: label(m[1]), to: label(m[2]), label: label(how) });
  } else return false;
  return true;
}
/** the shape, or null when it does not hold together (too few parts, a kind not known) */
export function diagramOf(d: DiagramDraft | null): Diagram | null {
  if (!d) return null;
  const kind = d.kind.toLowerCase() as DiagramKind, title = d.title || "";
  if ((kind === "flow" || kind === "cycle") && d.steps.length >= 2) return { kind, title, steps: d.steps };
  if (kind === "parts" && d.whole && d.parts.length >= 2) return { kind, title, whole: d.whole, parts: d.parts };
  if (kind === "compare" && d.sides.length === 2 && d.rows.length >= 1) return { kind, title, sides: [d.sides[0], d.sides[1]], rows: d.rows };
  if (kind === "map" && d.links.length >= 2) return { kind, title, links: d.links };
  return null;
}
/** a diagram written alone (a lesson's, asked again): its tagged lines read */
export function readDiagram(text: string): Diagram | null {
  let d: DiagramDraft | null = null;
  for (const raw of text.split("\n")) {
    const m = tagged(raw);
    if (!m) continue;
    const tag = m[1].trim().toUpperCase(), v = m[2].trim();
    if (tag === "DIAGRAM") { const [k, t = ""] = v.split("|"); d = newDraft(clean(k, 12), label(t)); }
    else if (d) diagramLine(d, tag, v);
  }
  return diagramOf(d);
}
/** a diagram as words, for the teacher's sources and for anyone who cannot see it */
export function diagramWords(d: Diagram): string {
  const t = d.title ? `${d.title}: ` : "";
  if ("steps" in d) return t + d.steps.join(", then ") + (d.kind === "cycle" ? `, and back to ${d.steps[0]}` : "");
  if (d.kind === "parts") return t + `${d.whole} is made of ${d.parts.join(", ")}`;
  if (d.kind === "compare") return t + d.rows.map(([a, b]) => `${d.sides[0]}: ${a}; ${d.sides[1]}: ${b}`).join(". ");
  return t + d.links.map((l) => `${l.from} ${l.label || "leads to"} ${l.to}`).join("; ");
}

/** what a lesson is written as: these tagged lines and nothing else (read leniently by readLesson) */
export const LESSON_ASK = [
  "Write one lesson in these tagged lines, nothing else:",
  "PLACARD: <the lesson's idea in at most eight words>",
  "OBJECTIVE: <what the learner can do after it> (two or three of these lines)",
  `BOARD: <a short line of chalk> (at most ${BOARD_LINES} of these lines)`,
  "BOOK: <a paragraph explaining the board> (two to four of these lines)",
  "SPOTLIGHT: <one real finding or source on it, or FROM THE SOURCE: <a short passage it comes from>>",
  "TRY IT: <one small thing to do now>",
  "A CLOSER LOOK: <one subtlety or common mistake>",
  "PREDICT: <a question to guess at before reading on>",
  "SEE: <the answer, and why>",
  DIAGRAM_ASK,
].join("\n");

export type BoardLesson = { placard: string; objectives: string[]; board: string[]; book: string[]; spotlight: string; source: boolean;
                            tryit: string; closer: string; predict: string; see: string; diagram?: Diagram | null };
export function readLesson(text: string): BoardLesson | null {
  const l: BoardLesson = { placard: "", objectives: [], board: [], book: [], spotlight: "", source: false, tryit: "", closer: "", predict: "", see: "" };
  let last: keyof BoardLesson | null = null, d: DiagramDraft | null = null;
  for (const raw of text.split("\n")) {
    const m = tagged(raw);
    if (!m) { if (last === "book" && raw.trim()) l.book[l.book.length - 1] += " " + raw.trim(); continue; }
    const tag = m[1].trim().toUpperCase(), v = clean(m[2], 1200);
    if (!v) continue;
    last = null;
    if (tag === "DIAGRAM") { const [k, t = ""] = v.split("|"); d ??= newDraft(clean(k, 12), label(t)); continue; }
    if (d && diagramLine(d, tag, m[2].trim())) continue;
    if (tag === "PLACARD") l.placard = v.slice(0, 80);
    else if (tag === "OBJECTIVE") l.objectives.length < 4 && l.objectives.push(v);
    else if (tag === "BOARD") l.board.length < BOARD_LINES && l.board.push(v.slice(0, 60));   // never a sixth line
    else if (tag === "BOOK") { l.book.push(v); last = "book"; }
    else if (tag === "SPOTLIGHT" || tag === "RESEARCH SPOTLIGHT") l.spotlight = v;
    else if (tag === "FROM THE SOURCE") { l.spotlight = v; l.source = true; }
    else if (tag === "TRY IT") l.tryit = v;
    else if (tag === "A CLOSER LOOK" || tag === "CLOSER LOOK") l.closer = v;
    else if (tag === "PREDICT") l.predict = v;
    else if (tag === "SEE") l.see = v;
  }
  if (!l.placard || !l.board.length || !l.book.length) return null;
  const drawn = diagramOf(d);
  return drawn ? { ...l, diagram: drawn } : l;
}

// ---- 4.2 the syllabus, whole or in part --------------------------------------------------------------------------------
export type PlanLesson = { title: string; edited?: boolean };
export type PlanModule = { title: string; edited?: boolean; lessons: PlanLesson[] };
export type Part = { module: number; lesson?: number };

export const SYLLABUS_ASK = "Plan the course in these lines, nothing else:\nMODULE: <a module's title>\nLESSON: <a lesson's title>\n" +
  "Give 3 to 6 modules; under each, 2 to 5 lessons. Plain words, no numbering.";
/** what the thinker is handed: the subject, and when only a part is asked for, the rest of the syllabus to fit around */
export function syllabusAbout(subject: string, plan: PlanModule[] = [], part?: Part): string {
  const subj = `THE SUBJECT: ${clean(subject, 120)}`;
  if (!part) {
    const kept = plan.filter((m) => m.edited || m.lessons.some((x) => x.edited));
    return kept.length ? `${subj}\n\nKEEP THESE MODULES, the learner wrote them; plan the rest around them:\n${planLines(kept)}` : subj;
  }
  const what = part.lesson === undefined ? `MODULE ${part.module + 1}` : `LESSON ${part.lesson + 1} of MODULE ${part.module + 1}`;
  return `${subj}\n\nTHE SYLLABUS as it stands:\n${planLines(plan)}\n\nTHIS PART: make ${what} again, alone, so it fits the rest. ` +
    (part.lesson === undefined ? "Answer one MODULE line and its LESSON lines." : "Answer one LESSON line.");
}
const planLines = (p: PlanModule[]) => p.map((m) => [`MODULE: ${m.title}`, ...m.lessons.map((l) => `LESSON: ${l.title}`)].join("\n")).join("\n");
export function readPlan(text: string): PlanModule[] {
  const out: PlanModule[] = [];
  for (const raw of text.split("\n")) {
    const m = /^[\s*#>\-\d.)]*(MODULE|LESSON)\s*\d*\s*[:\-]\s*(.+)$/i.exec(raw.replace(/\*\*/g, "").trim());
    if (!m) continue;
    const v = clean(m[2], 120);
    if (m[1].toUpperCase() === "MODULE") out.push({ title: v, lessons: [] });
    else { if (!out.length) out.push({ title: "Part one", lessons: [] }); out.at(-1)!.lessons.push({ title: v }); }   // DRAFT
  }
  return out.filter((m) => m.lessons.length).slice(0, 8).map((m) => ({ ...m, lessons: m.lessons.slice(0, 6) }));
}
const touched = (m: PlanModule) => !!m.edited || m.lessons.some((l) => l.edited);
/** a proposal laid over the syllabus. Whole: every module the learner edited stays where it is, the others are the new
 *  ones in order. A part: that module (or lesson) alone is replaced, nothing else moves. */
export function regenerate(current: PlanModule[], proposed: PlanModule[], part?: Part): PlanModule[] {
  if (part) {
    const out = current.map((m) => ({ ...m, lessons: m.lessons.slice() }));
    const at = out[part.module], fresh = proposed[0];
    if (!at || !fresh) return out;
    if (part.lesson === undefined) out[part.module] = { title: fresh.title, lessons: fresh.lessons };
    else if (at.lessons[part.lesson] && fresh.lessons[0]) at.lessons[part.lesson] = { title: fresh.lessons[0].title };
    return out;
  }
  const fresh = proposed.filter((p) => !current.some((c) => touched(c) && c.title.toLowerCase() === p.title.toLowerCase()));
  const out: PlanModule[] = [];
  let k = 0;
  for (const m of current) {
    if (touched(m)) out.push(m);
    else if (k < fresh.length) out.push(fresh[k++]);
  }
  while (k < fresh.length && out.length < 8) out.push(fresh[k++]);
  return out;
}
/** the midway quiz after the middle module, the final exam after the last (0-based module indexes) */
export function papersAt(modules: number): { midway: number | null; final: number | null } {
  if (modules <= 0) return { midway: null, final: null };
  return { midway: modules >= 3 ? Math.floor((modules - 1) / 2) : null, final: modules - 1 };
}

// ---- 4.3 the quiz and the exam: four choices mostly, a few short answers each with its key -----------------------------
export type PaperQuestion = { kind: "choice"; text: string; choices: string[]; answer: number } | { kind: "short"; text: string; key: string };
export function paperAsk(size: number, shorts: number): string {
  return `Write ${size} questions in these lines, nothing else. Most are four choices:\n` +
    "Q: <the question>\nA) <a choice>\nB) <a choice>\nC) <a choice>\nD) <a choice>\nANSWER: <the right letter>\n" +
    `Exactly ${shorts} are short answers instead:\nSHORT: <the question> | KEY: <the answer a marker checks against>\n` +
    "Ask only about the lessons given. " + UNSURE;
}
export function readPaper(text: string): PaperQuestion[] {
  const out: PaperQuestion[] = [];
  let q: { text: string; choices: string[] } | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\*\*/g, "").trim();
    const short = /^[\s\d.)]*SHORT\s*[:\-]\s*(.+?)\s*\|\s*KEY\s*[:\-]\s*(.+)$/i.exec(line);
    if (short) { out.push({ kind: "short", text: clean(short[1], 400), key: clean(short[2], 300) }); q = null; continue; }
    const ask = /^[\s\d.)]*Q\s*\d*\s*[:\-]\s*(.+)$/i.exec(line);
    if (ask) { q = { text: clean(ask[1], 400), choices: [] }; continue; }
    const ch = /^\(?([A-D])[).:]\s*(.+)$/i.exec(line);
    if (ch && q && q.choices.length < 4) { q.choices.push(clean(ch[2], 200)); continue; }
    const ans = /^ANSWER\s*[:\-]\s*\(?([A-D])\b/i.exec(line);
    if (ans && q && q.choices.length === 4) { out.push({ kind: "choice", text: q.text, choices: q.choices, answer: "ABCD".indexOf(ans[1].toUpperCase()) }); q = null; }
  }
  return out;
}
/** the teacher marks a short answer against its key, and nothing else */
export const MARK_SHORT_ASK = "You mark one short answer against its key, and against nothing else: not what you know, not what " +
  "you would have said. Answer one line, exactly RIGHT or WRONG. Meaning matters, not spelling or wording.";
export const markShortAbout = (question: string, key: string, given: string) =>
  `Question: ${clean(question, 400)}\nKey: ${clean(key, 300)}\nGiven: ${clean(given, 300)}`;
export function readShortMark(text: string): boolean | null {
  const m = /\b(RIGHT|CORRECT|WRONG|INCORRECT)\b/i.exec(text);
  return m ? /^(RIGHT|CORRECT)$/i.test(m[1]) : null;
}

// ---- 4.4 ASK THE TEACHER: what it is handed ---------------------------------------------------------------------------
export type Source = { title: string; text: string };
export type Briefing = {
  course: string;
  syllabus: { title: string; done: boolean; mark?: number | null }[];   // modules in order, done or due, and a paper's mark
  module: string; lessons: Source[];                                    // THIS MODULE: its lessons, the sources
  covered: string[];                                                    // what this chat has been through
  due?: number; weak?: string[];                                        // cards due; the topics marked wrong
  exam?: boolean;                                                       // an exam is open: no chat
};
export const SOURCE_MOST = 1500;
/** the lessons as numbered sources, each cut to 1500 characters (CodeMusai University's way) */
export const numbered = (s: Source[]) => s.map((x, i) => `[${i + 1}] ${clean(x.title, 120)}\n${clean(x.text, SOURCE_MOST)}`).join("\n\n");
export const CHAT_ASK = "Answer the learner as their teacher, in a few short paragraphs. After each sentence that rests on a lesson, " +
  "cite it by its number, like [1] or [2][3]; cite no number you were not given. If they have missed something, you may end with " +
  "one line PROPOSE LESSON: <a lesson's title>. " + UNSURE;
export function briefing(b: Briefing): string {
  const syl = b.syllabus.map((m, i) => `${i + 1}. ${m.title}: ${m.done ? "done" : "due"}${m.mark != null ? `, marked ${m.mark}` : ""}`).join("\n");
  return [
    `THE SYLLABUS of ${clean(b.course, 120)}:\n${syl}`,
    `THIS MODULE: ${clean(b.module, 120)}. Its lessons, your only sources:\n${numbered(b.lessons)}`,
    `WHAT WE HAVE COVERED: ${b.covered.length ? b.covered.map((c) => clean(c, 200)).join("; ") : "nothing yet"}.` +
      (b.due ? ` ${b.due} cards are due.` : "") + (b.weak?.length ? ` Marked wrong lately: ${b.weak.slice(0, 6).join(", ")}.` : ""),
  ].join("\n\n");
}
/** a cite to a number the teacher was not handed is taken out */
export function citesOnly(answer: string, n: number): string {
  return answer.replace(/\[(\d{1,3})\]/g, (all, k) => (Number(k) >= 1 && Number(k) <= n ? all : "")).replace(/[ \t]+([.,;:!?])/g, "$1");
}
/** a lesson the teacher proposes, taken off its answer: a PRAXIS proposal for the learner to accept or decline */
export function proposalIn(answer: string): { answer: string; lesson: string | null } {
  const m = /^\s*PROPOSE LESSON\s*[:\-]\s*(.+)$/im.exec(answer);
  return m ? { answer: answer.replace(m[0], "").trim(), lesson: clean(m[1], 120) || null } : { answer: answer.trim(), lesson: null };
}

// ---- 4.6 teachers by fit, and FACULTY (the CALLOW SCHOOL design, DAEMONS docs/superpowers/specs/2026-12-20-callow-owl-and-faculty-design.md) ----
/** FACULTY's twelve disciplines (DRAFT): what a daemon loves to teach, and what a course is read into. DAEMONS tools/faculty.py
 *  holds the same twelve; species.json carries each daemon's `faculty`, up to three with a strength 1..3. */
export const DISCIPLINES = ["LANGUAGE", "MIND", "NUMBER", "MAKING", "LIFE", "EARTH AND SKY", "HISTORY", "SYSTEMS", "ERROR",
  "MUSIC AND ART", "PEOPLE", "FRONTIERS"] as const;
export type Discipline = (typeof DISCIPLINES)[number];
export type Faculty = { discipline: Discipline; strength: number }[];
const COVERS: Record<Discipline, string> = {
  LANGUAGE: "words, writing, story", MIND: "attention, memory, psychology, philosophy", NUMBER: "mathematics, logic",
  MAKING: "code, engineering, craft", LIFE: "living things, ecology, care", "EARTH AND SKY": "physics, weather, the ground, space",
  HISTORY: "what was, and how we know", SYSTEMS: "flows, economies, how parts make a whole",
  ERROR: "debugging, safety, mistakes and how to learn from them", "MUSIC AND ART": "sound, colour, making to move someone",
  PEOPLE: "how people live and work together", FRONTIERS: "the open questions",
};
/** the school's ask: which one discipline a course's subject belongs to */
export const DISCIPLINE_ASK = "Say which ONE of these a course belongs to. Answer with its name alone, nothing else:\n" +
  DISCIPLINES.map((d) => `${d} (${COVERS[d]})`).join("\n");
/** the discipline named in an answer, or null where it names none */
export function readDiscipline(answer: string): Discipline | null {
  const a = answer.toUpperCase();
  return [...DISCIPLINES].sort((x, y) => y.length - x.length).find((d) => a.includes(d)) ?? null;
}

export type Candidate = { id: number; name: string; types: string[]; nature: Nature | null; staff: boolean; faculty?: Faculty };
/** the school's own staff first, then a moonlighting lane daemon; among them, FACULTY in the course's discipline (10 a
 *  point of strength; without a discipline, a type the subject names, as before), then the nature that teaches (open and
 *  careful). The learner may ask for another: `not` passes over the ones they asked away. */
export function teacherFor(subject: string, candidates: Candidate[], not: number[] = [], discipline: Discipline | null = null): Candidate | null {
  const words = new Set(subject.toLowerCase().split(/[^a-z]+/).filter(Boolean));
  const fit = (c: Candidate) => discipline ? 10 * (c.faculty?.find((f) => f.discipline === discipline)?.strength ?? 0)
    : (c.types.some((t) => words.has(t.toLowerCase())) ? 30 : 0);
  const score = (c: Candidate) => (c.staff ? 100 : 0) + fit(c) + (c.nature ? c.nature.O + c.nature.C : 0);
  return candidates.filter((c) => !not.includes(c.id)).sort((a, b) => score(b) - score(a) || a.id - b.id)[0] ?? null;
}
