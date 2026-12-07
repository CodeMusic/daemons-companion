// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// C-572 (DAEMONS' EMBODIED book, "Learning to speak"; the user, 2026-11-24: "its vocabulary can start simple, but it is meant
// to learn from you, so as you talk to it, what it says grows"): in a robot's body a daemon's speech starts small. SHOWN, a
// word it is taught ("say ball"); FOUND, one said to it on several days; TRIED, one it tried, and the answer kept. The words
// are the daemon's and go with it from body to body, so they are kept here by its personality. Short lines it has said that
// are all its own words are kept too; the house says words and lines ahead, in its own voice, for a body to keep.
// Only in a body: whether speech also starts small on a phone or a watch is the user's, still open. Every number DRAFT.
import { safeAnswer } from "../answersafe.js";

export type How = "shown" | "found" | "tried";
export type Learned = { species: number; names: string[]; words: Record<string, How>; lines: string[]; heard: Record<string, string[]> };   // heard: a word -> the days it was said

export const FOUND_DAYS = 3, HEARD_FOR = 14, HEARD_MOST = 400, WORDS_MOST = 2000, LINES_MOST = 100, LINE_WORDS = 6;
const PHRASES_AT = 50, TALK_AT = 300, IN_SELF = 150;
export const FIRST = ["yes", "no", "hello", "more", "happy", "sad", "sleepy", "play"];   // with its name and its person's; a body adds its own actions' names

const WORD = /^\p{L}[\p{L}'-]{0,23}$/u;
const wordsIn = (t: string) => (t.toLowerCase().replaceAll("’", "'").match(/\p{L}[\p{L}'-]*/gu) ?? []).map((w) => w.replace(/['-]+$/, "").replace(/'s$/, ""));
export const wordOf = (v: unknown): string | null => { const w = typeof v === "string" ? v.trim().toLowerCase() : ""; return WORD.test(w) ? w : null; };
const own = <T>(o: Record<string, T>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);

export const nothingLearned = (species: number, names: string[]): Learned => ({ species, names, words: {}, lines: [], heard: {} });

/** every daemon's, as kept */
export function readLearned(text: string | null): Record<string, Learned> {
  try { const v = JSON.parse(text ?? "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

/** a word kept, or let go (one it tried that did not land) */
export function learn(l: Learned, word: string, how: How, keep = true): Learned {
  const words = { ...l.words }, heard = { ...l.heard };
  delete heard[word];
  if (!keep || safeAnswer(word) !== word) delete words[word];   // C-700: never one a daemon may not say
  else if (own(words, word) === undefined && Object.keys(words).length < WORDS_MOST) words[word] = how;
  return { ...l, words, heard };
}

/** "say ball" -> ball */
export function taught(said: string): string | null {
  const m = /^(?:(?:can|could) you )?(?:please )?say (?:the word )?["“']?([\p{L}'-]+?)["”']?(?:,? please)?[.!?]*$/iu.exec(said.trim());
  return m ? wordOf(m[1]) : null;
}

/** one turn of talk with it in a body: what was said to it, and what it said back */
export function heardIn(l: Learned, said: string, answer: string, day: string): Learned {
  const t = taught(said);
  let out = t ? learn(l, t, "shown") : l;
  const since = new Date(Date.parse(day) - HEARD_FOR * 86_400_000).toISOString().slice(0, 10);
  const heard: Record<string, string[]> = {};
  for (const [w, days] of Object.entries(out.heard)) { const d = days.filter((x) => x > since); if (d.length) heard[w] = d; }
  for (const w of t ? [] : new Set(wordsIn(said).filter((x) => x.length > 1 && WORD.test(x)))) {
    if (own(out.words, w) !== undefined || FIRST.includes(w)) continue;
    const days = own(heard, w) ?? [];
    if (!days.includes(day)) heard[w] = [...days, day];
    if ((heard[w] ?? days).length >= FOUND_DAYS) { out = learn(out, w, "found"); delete heard[w]; }
  }
  // past what is kept, the words said least lately go
  const last = (d: string[]) => d[d.length - 1];
  out = { ...out, heard: Object.fromEntries(Object.entries(heard).sort((a, b) => last(b[1]).localeCompare(last(a[1])) || b[1].length - a[1].length).slice(0, HEARD_MOST)) };
  const has = new Set(knownWords(out));
  const lines = (answer.match(/[^.!?\n]+[.!?]*/g) ?? []).map((x) => x.trim().replace(/\s+/g, " "))
    .filter((x) => { const ws = wordsIn(x); return ws.length > 1 && ws.length <= LINE_WORDS && x.length <= 60 && ws.every((w) => has.has(w)); });
  return { ...out, lines: [...out.lines.filter((x) => !lines.includes(x)), ...new Set(lines)].slice(-LINES_MOST) };
}

/** all it has: the first ones, then those learned, the latest last */
export const knownWords = (l: Learned): string[] => [...new Set([...l.names.flatMap(wordsIn), ...FIRST, ...Object.keys(l.words)])];

export type Stage = "words" | "phrases" | "talk";
export const stageOf = (l: Learned): Stage => { const n = Object.keys(l.words).length; return n < PHRASES_AT ? "words" : n < TALK_AT ? "phrases" : "talk"; };

/** the line in its SELF that holds a mind to them */
export function speechLine(l: Learned): string {
  const stage = stageOf(l);
  const how = { words: "You are still learning to speak. Say one to three words at a time, and make your own sounds",
                phrases: "You are still learning to speak. Use short sentences of up to six words",
                talk: "You have learned to talk: speak in simple sentences" }[stage];
  return `${how}, mostly from the words you know. You may try one word you have just heard. The words you know: ${knownWords(l).slice(-IN_SELF).join(", ")}.`;
}

/** what the house says ahead for a body to keep: its lines, then its words, the latest learned first */
export const toSay = (l: Learned): string[] => [...new Set([...[...l.lines].reverse(), ...knownWords(l).reverse()])];
