// C-795: CHAT -- a written conversation with each daemon out of the game, in the app, thought by the hub. Kept with the
// texts (shared/texts.ts) as the rows whose sender and chat are both "app", and no other sender's are ever read here. A
// turn's id is made on the phone, so one sent twice is thought once and kept once. MIND: handed its minds, calls none.
import { safeAnswer, unsaid, UNFIT } from "../answersafe.js";
import type { ChatTurn, Texts, TextTurn } from "../shared/texts.js";
import type { Textable } from "./textself.js";

export const APP = "app";             // a chat's sender and its chat, in the texts kept
export const SAID_MOST = 2000, ANSWER_MOST = 4000;
export const BOARD_MOST = 300;        // a board reads this much of what it is asked (house.ts think), and cuts the end
const PAGE = 40, KEEP_MS = 30 * 86400_000;

/** a daemon's personality, unsigned 32-bit; null for anything else */
export const daemonId = (x: unknown): number | null => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 0xffffffff ? x : null;
/** a turn's id as it is kept: a UUID, lower case; null for anything else */
export const turnId = (x: unknown): string | null =>
  typeof x === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x) ? x.toLowerCase() : null;
/** what was said, as it is kept; "" for nothing */
export const saidOf = (x: unknown): string => typeof x === "string" ? x.trim().slice(0, SAID_MOST) : "";
/** out of the game, and so someone to talk to */
export const isOut = (d: Textable) => d.kind === "away";

/** What a board is asked: the last two turns told in a line each, if there is room, and then the new words, whole */
export function askedShort(history: Pick<TextTurn, "said" | "answer">[], said: string): string {
  const cut = (s: string) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > 60 ? `${t.slice(0, 59)}…` : t; };
  let out = said;
  for (const told = history.slice(-2).map((t) => `They said "${cut(t.said)}" and you said "${cut(t.answer)}".`); told.length; told.shift()) {
    const all = `${told.join(" ")} Now they say: ${said}`;
    if (all.length <= BOARD_MOST) { out = all; break; }
  }
  return out;
}

/** a mind to ask: its words and whose they are; null, or a throw, for none */
export type ChatMind = () => Promise<{ words: string; by: string } | null>;
/** Each mind in turn until one's words are fit to say. Words that came and were every one unfit are the written line, so
 *  someone in distress is never met with silence; null when no words came at all. */
export async function thinkChat(minds: ChatMind[], said: string): Promise<{ answer: string; by: string } | null> {
  let refused: string | null = null;
  for (const ask of minds) {
    try {
      const r = await ask();
      if (!r?.words.trim()) continue;
      const answer = safeAnswer(r.words);
      if (answer) return { answer: answer.slice(0, ANSWER_MOST), by: r.by };
      refused ||= r.words;
    } catch (e) { if ((e as Error)?.message === UNFIT) refused ??= ""; }   // a board's, refused before it came here
  }
  return refused === null ? null : { answer: unsaid(said, refused), by: "written" };
}

export type Said = { answer: string; at: string; by: string };
type Last = TextTurn | null;

export class Chats {
  private thinking = new Map<string, { daemon: number; done: Promise<Said | null> }>();
  constructor(private texts: Texts) {}

  history(daemon: number): TextTurn[] { return this.texts.window(daemon, APP, APP); }

  /** every daemon out, and any other held with a conversation; the newest said first */
  list(held: Textable[]): { daemon: number; nickname: string; species: number; level: number; out: boolean; last: Last }[] {
    return held.map((d) => {
      const t = this.texts.page(d.personality, APP, APP, undefined, 1)[0];
      return { daemon: d.personality, nickname: d.nickname, species: d.species, level: d.level, out: isOut(d),
               last: t ? { said: t.said, answer: t.answer, at: t.at } : null };
    }).filter((c) => c.out || c.last).sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
  }

  /** a page of one conversation, oldest first; `before`, the row above which to read */
  page(d: Textable, before?: number): { daemon: number; nickname: string; species: number; out: boolean; turns: ChatTurn[]; more: boolean } {
    const turns = this.texts.page(d.personality, APP, APP, before, PAGE + 1), more = turns.length > PAGE;
    return { daemon: d.personality, nickname: d.nickname, species: d.species, out: isOut(d), turns: more ? turns.slice(1) : turns, more };
  }

  /** whose a turn is, if it is kept or being thought about */
  whose(turn: string): number | null { return this.texts.turn(turn)?.daemon ?? this.thinking.get(turn)?.daemon ?? null; }
  /** a turn already kept, as it was answered */
  kept(turn: string): Said | null {
    const t = this.texts.turn(turn);
    return t && { answer: t.answer, at: t.at, by: "kept" };
  }

  /** A turn answered: as it was kept, or with the one thinking about it now, or thought here, kept, and `after` told of it.
   *  Null when no mind answered, and nothing is kept. */
  say(daemon: number, turn: string, said: string, think: () => Promise<{ answer: string; by: string } | null>, after: () => void): Promise<Said | null> {
    const had = this.kept(turn), now = this.thinking.get(turn);
    if (had) return Promise.resolve(had);
    if (now) return now.done;
    const done = (async () => {
      const r = await think();
      if (!r) return null;
      const at = new Date();
      if (!this.texts.keep(daemon, APP, APP, said, r.answer, false, at, turn)) return this.kept(turn);   // kept meanwhile, answered elsewhere
      try { after(); } catch { /* not held */ }
      return { ...r, at: at.toISOString() };
    })().finally(() => this.thinking.delete(turn));
    this.thinking.set(turn, { daemon, done });
    return done;
  }

  /** a turn answered elsewhere, kept with its own date; false when it is here already */
  keep(daemon: number, turn: string, said: string, answer: string, at: unknown, now = new Date()): boolean {
    const t = typeof at === "string" ? Date.parse(at) : NaN;
    const own = t <= now.getTime() && t >= now.getTime() - KEEP_MS ? new Date(t) : now;
    return this.texts.keep(daemon, APP, APP, said, (safeAnswer(answer) ?? unsaid(said, answer)).slice(0, ANSWER_MOST), false, own, turn, now);
  }

  forget(daemon: number): number { return this.texts.forgetChat(daemon, APP, APP); }
}
