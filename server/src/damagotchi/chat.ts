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
    } catch (e) {                                              // refused before it came here: a board's, or one's behind it (tiinyfirst.ts)
      if ((e as Error)?.message === UNFIT || (e as { unfit?: boolean } | null)?.unfit) refused ??= "";
    }
  }
  return refused === null ? null : { answer: unsaid(said, refused), by: "written" };
}

/** One thing asked for twice, done once: the second is given the first's, while it is done and, if it was `good`, for a little
 *  after -- the last `most` of them, since a talk's is its voice too. What was not good is done again. */
export class Once<T> {
  private had = new Map<string, Promise<T>>();
  private kept = new Map<string, ReturnType<typeof setTimeout>>();   // the good ones, oldest first, and when each is let go
  constructor(private good: (r: T) => boolean, private keepMs = 2 * 60_000, private most = 8) {}
  do(key: string, work: () => Promise<T>): Promise<T> {
    const was = this.had.get(key);
    if (was) return was;
    const p = work(), drop = (k = key) => { clearTimeout(this.kept.get(k)); this.kept.delete(k); this.had.delete(k); };
    this.had.set(key, p);
    p.then((r) => {
      if (!this.good(r)) return drop();
      const t = setTimeout(() => drop(), this.keepMs);
      (t as { unref?: () => void }).unref?.();
      this.kept.set(key, t);
      if (this.kept.size > this.most) drop(this.kept.keys().next().value);
    }, () => drop());
    return p;
  }
}

export type Said = { answer: string; at: string; by: string };
/** a daemon as a chat shows it */
export type Chatter = { daemon: number; nickname: string; species: number; level: number; out: boolean };
const shown = (d: Textable): Chatter => ({ daemon: d.personality, nickname: d.nickname, species: d.species, level: d.level, out: isOut(d) });
const MET = "chat.met";               // who has been talked to, as they were then: for when the save cannot be read
const FORGOT = "chat.forgot";         // how many conversations were ever deleted

export class Chats {
  private thinking = new Map<string, { daemon: number; done: Promise<Said | null> }>();
  constructor(private texts: Texts, private get: (k: string) => string | null, private put: (k: string, v: string | null) => void) {}

  history(daemon: number, but?: string): TextTurn[] { return this.texts.window(daemon, APP, APP, but); }

  private met(): Record<string, Omit<Chatter, "daemon" | "out">> { try { return JSON.parse(this.get(MET) ?? "{}") ?? {}; } catch { return {}; } }
  /** a daemon talked to, remembered as it is */
  meet(d: Textable) {
    const all = this.met(), me = { nickname: d.nickname, species: d.species, level: d.level };
    if (JSON.stringify(all[d.personality]) !== JSON.stringify(me)) this.put(MET, JSON.stringify({ ...all, [d.personality]: me }));
  }
  /** a daemon the save cannot be asked about now, as it was last talked to */
  unseen(daemon: number): Chatter { return { daemon, ...(this.met()[daemon] ?? { nickname: "DAEMON", species: 0, level: 0 }), out: false }; }   // DRAFT

  /** every daemon out, and any other held with a conversation; the newest said first. `read` false, the save could not be
   *  read: and every other conversation kept, since no one can be said to be gone */
  list(held: Textable[], read: boolean): (Chatter & { last: TextTurn | null })[] {
    const seen = held.map(shown);
    const lost = read ? [] : this.texts.daemons(APP, APP).filter((p) => !seen.some((c) => c.daemon === p)).map((p) => this.unseen(p));
    return [...seen, ...lost].map((c) => {
      const t = this.texts.page(c.daemon, APP, APP, undefined, 1)[0];
      return { ...c, last: t ? { said: t.said, answer: t.answer, at: t.at } : null };
    }).filter((c) => c.out || c.last).sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
  }

  /** a page of one conversation, oldest first; `before`, the row above which to read */
  page(d: Textable | number, before?: number): Omit<Chatter, "level"> & { turns: ChatTurn[]; more: boolean } {
    const { level: _l, ...c } = typeof d === "number" ? this.unseen(d) : shown(d);
    const turns = this.texts.page(c.daemon, APP, APP, before, PAGE + 1), more = turns.length > PAGE;
    return { ...c, turns: more ? turns.slice(1) : turns, more };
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
    const was = this.forgets(daemon), done = (async () => {
      const r = await think();
      if (!r) return null;
      const at = new Date();
      if (this.forgets(daemon) !== was) return { ...r, at: at.toISOString() };   // deleted while it was thought about: answered, not kept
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

  // how often each conversation was deleted, this run: one begun before is not written back after
  private forgot = new Map<number, number>();
  forgets(daemon: number): number { return this.forgot.get(daemon) ?? 0; }
  /** How many were ever deleted, kept: a phone told a different number holds talk from before one of them */
  deleted(): number { return Number(this.get(FORGOT)) || 0; }
  forget(daemon: number): number {
    this.put(FORGOT, String(this.deleted() + 1));
    this.forgot.set(daemon, this.forgets(daemon) + 1);
    const { [daemon]: was, ...rest } = this.met();
    if (was) this.put(MET, JSON.stringify(rest));
    return this.texts.forgetChat(daemon, APP, APP);
  }
}
