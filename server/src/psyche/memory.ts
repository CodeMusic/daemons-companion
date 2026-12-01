// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// C-253 (the user, 2026-10-30: "yesterday the following happened [a very much compressed paragraph] ... over the last
// month [a few paragraphs]"; docs/MIND.md 2): MEMORY MADE AT NIGHT. Once a day, after the wake (persona.ts WAKE), the
// house's mind is given what the day before the wake left behind -- the cares and talks counted, the goal's steps done,
// what was painted, the night's dream -- and writes three things the daemon's self carries (self.ts): YESTERDAY, one
// short paragraph; THE MONTH, yesterday folded into the running month and rewritten the same size, so what falls out of
// it is gone, as it is for anyone; and KEPT, the moments worth keeping past the month, a line each. If no mind answers,
// the day waits and is made at the next chance; the self works from the last month kept. Never shown as written: DRAFT.
import type { Store } from "../shared/store.js";
import { lastWake } from "./persona.js";

export const KEPT_MOST = 40;
export const RETRY_MIN = 60;

export const DAY_WORDS: [string[], string, string][] = [   // C-455: MENTIONS counts by these too
  [["feed"], "a meal", "meals"], [["water"], "a drink", "drinks"], [["train"], "a training", "trainings"],
  [["sleep"], "a bedtime", "bedtimes"], [["wake"], "a waking", "wakings"],
  [["walk"], "a walk", "walks"], [["routine"], "a routine kept", "routines kept"], [["talk", "talkfirst"], "a talk", "talks"],
  [["music", "song"], "a song played", "songs played"], [["casino", "table"], "a game at the CASINO", "games at the CASINO"],
  [["read", "lean"], "a read of THE SUBTLE LAYER", "reads of THE SUBTLE LAYER"], [["card"], "a card turned", "cards turned"],
  [["met"], "another daemon met", "other daemons met"], [["gift"], "a gift", "gifts"], [["evolved"], "an evolution", "evolutions"],
  [["battle"], "a battle", "battles"],
];

// The local date a memory is for: the day that ended at this morning's wake
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function memoryDue(madeFor: string | null, now: Date): { day: string; from: Date; to: Date } | null {
  const to = lastWake(now), from = new Date(to.getTime() - 24 * 3600_000), day = dayKey(from);
  return madeFor === day ? null : { day, from, to };
}

// 2026-11-14 (C-253's rest): THE GAME'S DAY -- the save as it stood at the last memory, kept (memory.game), and what moved
// since in plain words: MARKS won, places first reached, daemons seen and bound, hours played. Nothing, with no save or
// no snapshot to compare (the first day only takes one).
export type GameNow = { marks: number; seen: number; bound: number; minutes: number; visited: string[]; place: string | null; clear: boolean };
export function gameNow(p: { marks: boolean[]; index: { seen: number; bound: number }; playTime: { hours: number; minutes: number };
                             visited?: string[]; savedIn: { place: string } | null; gameClear: boolean }): GameNow {
  return { marks: p.marks.filter(Boolean).length, seen: p.index.seen, bound: p.index.bound, minutes: p.playTime.hours * 60 + p.playTime.minutes,
           visited: [...(p.visited ?? [])], place: p.savedIn?.place ?? null, clear: p.gameClear };
}
export function readGame(raw: string | null | undefined): GameNow | null {
  try { const g = JSON.parse(raw ?? "null"); return g && typeof g.marks === "number" && Array.isArray(g.visited) ? g as GameNow : null; } catch { return null; }
}
const n = (k: number, one: string, many: string) => k === 1 ? one : `${k} ${many}`;
export function gameDay(was: GameNow | null, now: GameNow | null): string {
  if (!was || !now) return "";
  const bits: string[] = [], played = now.minutes - was.minutes;
  if (played <= 0) return "";
  bits.push(played >= 60 ? `${Math.round(played / 6) / 10} hours played` : `${played} minutes played`);
  if (now.marks > was.marks) bits.push(`${n(now.marks - was.marks, "a MARK", "MARKS")} won (${now.marks} of eight now)`);
  const fresh = now.visited.filter((v) => !was.visited.includes(v));
  if (fresh.length) bits.push(`first reached: ${fresh.slice(0, 4).join(", ")}`);
  if (now.bound > was.bound) bits.push(`${n(now.bound - was.bound, "a daemon", "daemons")} bound`);
  else if (now.seen > was.seen) bits.push(`${n(now.seen - was.seen, "a daemon", "daemons")} seen for the first time`);
  if (now.clear && !was.clear) bits.push("the game finished");
  if (now.place && now.place !== was.place) bits.push(`last saved in ${now.place}`);
  return `In the game together: ${bits.join("; ")}.`;
}

export type Extra = { nickname?: string; feelings?: string | null; dream?: string | null; paintings?: string[]; dayName?: string | null; game?: string;
  who?: number | null;   // per-daemon memory: whose cares are read (core.ts caresFor) -- null, the household's, everything
  held?: string[];   // C-469: what it had in mind (WORKING MEMORY), folded in tonight and then let go
  texts?: { said: string; answer: string }[]; guestTexts?: number };   // TEXTING (docs/TEXTING.md 3.3): the day's texts

// TEXTING: the day's texts as material -- how many, and a few of them, the first and the last kept whole as a day's
// beginning and end are; a guest's counted, never quoted. The night writes what HAPPENED from it, never a transcript.
export const TEXTS_QUOTED = 8;
export function textsSaid(texts: { said: string; answer: string }[] = [], guests = 0): string {
  const one = (s: string, most: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > most ? `${t.slice(0, most - 1)}…` : t; };
  const pick = texts.length <= TEXTS_QUOTED ? texts
    : [...texts.slice(0, TEXTS_QUOTED / 2), ...texts.slice(-TEXTS_QUOTED / 2)];
  const lines = [
    texts.length ? `Your trainer wrote to you by text ${texts.length === 1 ? "once" : `${texts.length} times`}` +
      `${texts.length > pick.length ? "; the first and the last of it" : ""}: ` +
      pick.map((t) => `they wrote "${one(t.said, 160)}" and you answered "${one(t.answer, 120)}"`).join("; ") + "." : "",
    guests ? `Someone who is not your trainer wrote to you ${guests === 1 ? "once" : `${guests} times`}.` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

// What the day left behind, in words (the mind's material; never shown)
export function dayMaterial(store: Store, from: Date, to: Date, extra: Extra = {}): string {
  const seen = store.interactionsSince(from, extra.who ?? null).filter((e) => Date.parse(e.at) < to.getTime());
  const counts = DAY_WORDS.map(([kinds, one, many]) => { const k = seen.filter((e) => kinds.includes(e.kind)).length;
    return k === 0 ? "" : k === 1 ? one : `${k} ${many}`; }).filter(Boolean);
  const { steps, goals } = store.goalsDoneBetween(from, to);   // C-430: from PRAXIS's LIFE space
  const lines = [
    extra.dayName ? `The day was a ${extra.dayName}.` : "",
    `Together you had: ${counts.length ? counts.join(", ") : "a quiet day, little done together"}.`,
    extra.game ?? "",
    steps.length ? `Steps done toward goals: ${steps.map((s) => `"${s.step}" (for ${s.goal})`).join("; ")}.` : "",
    goals.length ? `Goals finished: ${goals.map((g) => `"${g.title}"`).join(", ")}.` : "",
    extra.paintings?.length ? `You painted: ${extra.paintings.map((p) => `"${p}"`).join(", ")}.` : "",
    extra.feelings ? `By the end of it you felt ${extra.feelings}.` : "",
    textsSaid(extra.texts, extra.guestTexts),
    extra.held?.length ? `What you had in mind: ${extra.held.map((h) => h.replace(/\s+/g, " ").slice(0, 200)).join("; ")}.` : "",   // C-469
    extra.dream ? `That night you dreamt: ${extra.dream.replace(/\s+/g, " ").slice(0, 500)}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

export const YESTERDAY_ASK =
  "You keep the memory of a small creature, a daemon, who lives beside a person (its trainer). From what the day left behind, " +
  "write YESTERDAY: one short paragraph, at most 70 words, in the second person to the daemon (\"you\"), of what happened and how it " +
  "felt -- concrete, plain, nothing invented. Then, only if something in it is worth remembering for a long time (a first meeting, " +
  "a goal finished, an evolution, a big step), one line for each beginning \"KEEP:\" -- at most two. Answer exactly in this shape:\n" +
  "YESTERDAY: <the paragraph>\nKEEP: <a moment>   (only if there is one)";
export const MONTH_ASK =
  "You keep the memory of a small creature, a daemon. Fold the new day into its month: rewrite THE MONTH as at most three short " +
  "paragraphs, at most 220 words in all, in the second person (\"you\"), the newest days the clearest, the older ones blurred into " +
  "what they were mostly like; let what matters least fall out. Nothing invented. Answer with the month only.";

const clip = (s: string, most: number) => s.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\s+\n/g, "\n").trim().slice(0, most);

export function readYesterday(t: string | null | undefined): { yesterday: string; keep: string[] } | null {
  const raw = clip(String(t ?? ""), 3000);
  if (!raw) return null;
  const keep = [...raw.matchAll(/^\s*\**\s*KEEP\s*:\s*\**\s*(.+)$/gim)].map((m) => m[1].replace(/\*+/g, "").trim()).filter(Boolean).slice(0, 2);
  const body = raw.replace(/^\s*\**\s*KEEP\s*:.*$/gim, "").replace(/^\s*\**\s*YESTERDAY\s*:\s*\**\s*/i, "").trim();
  return body ? { yesterday: body.slice(0, 700), keep } : null;
}

// The shelf: new moments first, each once, at most KEPT_MOST
export function keepMoments(had: string[], add: string[], day: string): string[] {
  const seen = new Set(had.map((k) => k.replace(/^\d{4}-\d{2}-\d{2}: /, "").toLowerCase()));
  const fresh = add.map((k) => k.slice(0, 160)).filter((k) => !seen.has(k.toLowerCase())).map((k) => `${day}: ${k}`);
  return [...fresh, ...had].slice(0, KEPT_MOST);
}

export type Writer = (system: string, user: string, maxTokens: number) => Promise<string | null>;
export type Memory = { yesterday: string; month: string; kept: string[] };

// The night's work: yesterday, then the month folded; throws if no mind answers (the day then waits)
export async function consolidate(material: string, had: { month: string | null; kept: string[] }, day: string, write: Writer, who = "the daemon"): Promise<Memory> {
  const y = readYesterday(await write(YESTERDAY_ASK, `The daemon is ${who}. The day: ${day}.\n\n${material}`, 400));
  if (!y) throw new Error("No mind wrote yesterday.");   // DRAFT
  const m = await write(MONTH_ASK, `THE MONTH SO FAR:\n${had.month?.trim() || "(nothing yet: this is the first day remembered)"}\n\n` +
                                   `THE NEW DAY (${day}):\n${y.yesterday}`, 600);
  const month = clip(String(m ?? ""), 2400);
  return { yesterday: y.yesterday, month: month || had.month || y.yesterday, kept: keepMoments(had.kept, y.keep, day) };
}

// ---- each daemon its own memory (docs/TEXTING.md ticket 5; the user, 2026-12-01: "build per-daemon memory") ----------
// YESTERDAY, THE MONTH, KEPT, the day last made and the game as it stood were one setting each, so every daemon away
// would have shared one yesterday. Each is now kept by the daemon's personality. The memory made before is ADOPTED, once,
// by the daemon it was made for -- the trainer's own at the time -- and the old settings are left as they were.
export type MemoryPart = "yesterday" | "month" | "kept" | "for" | "game";
const PART_KEY: Record<MemoryPart, string> = { yesterday: "self.yesterday", month: "self.month", kept: "self.kept", for: "self.memoryFor", game: "memory.game" };
export const memoryKey = (part: MemoryPart, daemon: number) => `${PART_KEY[part]}.${daemon >>> 0}`;
export type Remembered = { yesterday: string | null; month: string | null; kept: string[]; day: string | null };
type Get = (k: string) => string | null;
type Put = (k: string, v: string | null) => void;
export const ADOPTED = "memory.adopted";

/** the memory made before memory was kept apart, given once to `daemon`; true when it was given now */
export function adoptMemory(get: Get, set: Put, daemon: number): boolean {
  if (get(ADOPTED) !== null) return false;
  set(ADOPTED, String(daemon >>> 0));
  let any = false;
  for (const part of Object.keys(PART_KEY) as MemoryPart[]) {
    const old = get(PART_KEY[part]);
    if (old !== null && get(memoryKey(part, daemon)) === null) { set(memoryKey(part, daemon), old); any = true; }
  }
  return any;
}

/** what a daemon remembers */
export function rememberedOf(get: Get, daemon: number): Remembered {
  return { yesterday: get(memoryKey("yesterday", daemon)) || null, month: get(memoryKey("month", daemon)) || null,
           kept: readKept(get(memoryKey("kept", daemon))), day: get(memoryKey("for", daemon)) };
}

/** a night's memory kept for its daemon; `game` the save as it stood, when read */
export function keepRemembered(set: Put, daemon: number, m: Memory, day: string, game?: string | null) {
  set(memoryKey("yesterday", daemon), m.yesterday); set(memoryKey("month", daemon), m.month);
  set(memoryKey("kept", daemon), JSON.stringify(m.kept)); set(memoryKey("for", daemon), day);
  if (game) set(memoryKey("game", daemon), game);
}

/** a quiet day for a daemon with nothing to remember: no yesterday to tell, the month and the shelf kept as they are */
export function quietDay(set: Put, daemon: number, day: string) {
  set(memoryKey("yesterday", daemon), null); set(memoryKey("for", daemon), day);
}

/** FORGET (C-254), for one daemon: a kept moment, or its yesterday or month */
export function forgetRemembered(get: Get, set: Put, daemon: number, f: { kept?: string; what?: "yesterday" | "month" }) {
  if (f.kept !== undefined) set(memoryKey("kept", daemon), JSON.stringify(readKept(get(memoryKey("kept", daemon))).filter((k) => k !== f.kept)));
  else if (f.what) set(memoryKey(f.what, daemon), "");
}

// A daemon held in the game and not carried has no cares or dreams of the companion's: its day is its texts, and the
// game's own day, nothing more (TEXTING)
export function heldDayMaterial(extra: Extra = {}): string {
  return [extra.dayName ? `The day was a ${extra.dayName}.` : "", extra.game ?? "", textsSaid(extra.texts, extra.guestTexts)]
    .filter(Boolean).join("\n");
}

export const readKept = (raw: string | null | undefined): string[] => {
  try { const l = JSON.parse(raw ?? "[]"); return Array.isArray(l) ? l.filter((x) => typeof x === "string") : []; } catch { return []; }
};
