// TEXTING (docs/TEXTING.md 3.3): the texts a daemon has had, kept on the hub only. A history belongs to (daemon, sender,
// chat) and nothing else is ever handed with a text, so RoverCub never sees what was said to PING or to DAEMONS. Senders
// and chats are kept as HASHES, salted by a secret in this hub's settings: the table holds no number and no address.
// Not a PRAXIS space -- a space syncs to the phone, and these are not the phone's. The hub only (node:crypto).
import { createHmac, randomBytes } from "node:crypto";
import type { Store } from "./store.js";

export type TextTurn = { said: string; answer: string; at: string };
/** a turn of the app's CHAT (C-795), as a page of it is read */
export type ChatTurn = TextTurn & { id: number; turn: string | null };
export const TURNS = 12;      // the most turns a text is handed
export const WORDS = 2000;    // and the most words, whichever is less

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** a ten-digit North American number, however punctuated, with or without its 1, as iMessage sends it (+1 and the ten) */
const phone = (raw: string): string | null => {
  const s = raw.trim(), d = s.replace(/\D/g, "");
  if (!/^\+?[0-9 ().-]+$/.test(s)) return null;
  return d.length === 11 && d[0] === "1" ? `+${d}` : d.length === 10 && s[0] !== "+" ? `+1${d}` : null;
};

export class Texts {
  constructor(private store: Store) {
    store.db.exec(`CREATE TABLE IF NOT EXISTS texts (id INTEGER PRIMARY KEY, daemon TEXT NOT NULL, sender TEXT NOT NULL, chat TEXT NOT NULL,
                     at TEXT NOT NULL, said TEXT NOT NULL, answer TEXT NOT NULL, guest INTEGER NOT NULL DEFAULT 0);
                   CREATE INDEX IF NOT EXISTS texts_by ON texts (daemon, sender, chat, id);`);
    // C-795: a chat turn's own id, made on the phone and kept once; and when it came here, if that was after it was said
    const cols = store.db.prepare("PRAGMA table_info(texts)").all() as { name: string }[];
    for (const c of ["turn", "came"]) if (!cols.some((x) => x.name === c)) store.db.exec(`ALTER TABLE texts ADD COLUMN ${c} TEXT`);
    store.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS texts_turn ON texts (turn) WHERE turn IS NOT NULL");
  }

  /** a sender's or a chat's id, as the table keeps it: an HMAC under this hub's own salt, made once */
  hash(raw: string): string { return this.hashAsTyped(phone(raw) ?? raw); }
  /** the same of exactly what was typed: how every handle was kept before a number's forms were read alike */
  hashAsTyped(raw: string): string {
    let salt = this.store.getSetting("text.salt");
    if (!salt) { salt = randomBytes(24).toString("base64url"); this.store.setSetting("text.salt", salt); }
    return createHmac("sha256", salt).update(raw.trim().toLowerCase()).digest("base64url").slice(0, 32);
  }

  /** every hash a handle may be kept under: its own, and for a number the ways it may have been typed before */
  private hashes(raw: string): string[] {
    const p = phone(raw);
    return [...new Set([this.hash(raw), this.hashAsTyped(raw), ...(p ? [p, p.slice(1), p.slice(2)].map((x) => this.hashAsTyped(x)) : [])])];
  }

  // Who may text: the trainer's own handles (a full self), the blocked (nothing), and everyone else a guest (the short self)
  private list(key: string): string[] { try { return JSON.parse(this.store.getSetting(key) ?? "[]"); } catch { return []; } }
  private setList(key: string, raw: string, on: boolean) {
    const h = this.hash(raw), all = this.hashes(raw), l = this.list(key).filter((x) => !all.includes(x));
    this.store.setSetting(key, JSON.stringify(on ? [...l, h] : l));
  }
  trust(raw: string, on = true) { this.setList("text.senders", raw, on); }
  block(raw: string, on = true) { this.setList("text.blocked", raw, on); }
  standing(raw: string): "trainer" | "guest" | "blocked" {
    const all = this.hashes(raw), on = (key: string) => this.list(key).some((x) => all.includes(x));
    return on("text.blocked") ? "blocked" : on("text.senders") ? "trainer" : "guest";
  }

  /** the turns a daemon is handed: its own with this sender in this chat, newest last, within TURNS and WORDS. C-795: never
   *  the turn `but`, the one being asked */
  window(daemon: number, sender: string, chat: string, but = ""): TextTurn[] {
    const rows = this.store.db.prepare(`SELECT said, answer, at FROM texts WHERE daemon = ? AND sender = ? AND chat = ? AND COALESCE(turn, '-') <> ? ORDER BY at DESC, id DESC LIMIT ?`)
      .all(String(daemon >>> 0), this.hash(sender), this.hash(chat), but, TURNS) as TextTurn[];
    const out: TextTurn[] = [];
    let n = 0;
    for (const r of rows) { n += words(r.said) + words(r.answer); if (n > WORDS) break; out.unshift(r); }
    return out;
  }

  /** a turn kept; false when its `turn` id (C-795) is kept already. `came`: when it reached the hub, if not when it was said */
  keep(daemon: number, sender: string, chat: string, said: string, answer: string, guest = false, at = new Date(), turn?: string, came = at): boolean {
    const r = this.store.db.prepare(`INSERT INTO texts (daemon, sender, chat, at, said, answer, guest, turn, came) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                                     ON CONFLICT DO NOTHING`)
      .run(String(daemon >>> 0), this.hash(sender), this.hash(chat), at.toISOString(), said, answer, guest ? 1 : 0, turn ?? null,
           came.getTime() === at.getTime() ? null : came.toISOString());
    return Number(r.changes) > 0;
  }

  /** C-795: the turn kept under an id, whoever's; null for none */
  turn(id: string): (TextTurn & { daemon: number }) | null {
    const r = this.store.db.prepare(`SELECT daemon, said, answer, at FROM texts WHERE turn = ?`).get(id) as (TextTurn & { daemon: string }) | undefined;
    return r ? { ...r, daemon: Number(r.daemon) } : null;
  }

  /** C-795: up to `n` turns of one conversation, oldest first: its last, or those said before the row `before` -- by when
   *  they were said, since one answered elsewhere may come after a later one */
  page(daemon: number, sender: string, chat: string, before?: number, n = 40): ChatTurn[] {
    const whose = [String(daemon >>> 0), this.hash(sender), this.hash(chat)], of = "daemon = ? AND sender = ? AND chat = ?";
    const rows = before === undefined
      ? this.store.db.prepare(`SELECT id, turn, said, answer, at FROM texts WHERE ${of} ORDER BY at DESC, id DESC LIMIT ?`).all(...whose, n)
      : this.store.db.prepare(`SELECT id, turn, said, answer, at FROM texts WHERE ${of} AND (at, id) < (SELECT at, id FROM texts WHERE ${of} AND id = ?)
                               ORDER BY at DESC, id DESC LIMIT ?`).all(...whose, ...whose, before, n);
    return (rows as ChatTurn[]).reverse();
  }

  /** a day of a daemon's texts with its trainer, for the night to remember (never a guest's words); `to` the day's end.
   *  C-795: one that came late is in the day it came, since the night of the day it was said may have been */
  day(daemon: number, since: Date, to = new Date("9999-01-01")): TextTurn[] {
    return this.store.db.prepare(`SELECT said, answer, at FROM texts WHERE daemon = ? AND guest = 0 AND COALESCE(came, at) >= ? AND COALESCE(came, at) < ? ORDER BY at, id`)
      .all(String(daemon >>> 0), since.toISOString(), to.toISOString()) as TextTurn[];
  }
  /** how many texts guests sent a daemon in a day -- counted, never read: their words are not the night's */
  guests(daemon: number, since: Date, to = new Date("9999-01-01")): number {
    const r = this.store.db.prepare(`SELECT COUNT(*) AS n FROM texts WHERE daemon = ? AND guest = 1 AND at >= ? AND at < ?`)
      .get(String(daemon >>> 0), since.toISOString(), to.toISOString()) as { n: number };
    return Number(r?.n ?? 0);
  }

  /** forget a daemon's texts -- one sender's, or all of them but `but`'s (C-795: the app's own, which is not the door's) */
  forget(daemon: number, sender: string | undefined, but: string): number {
    const r = sender === undefined
      ? this.store.db.prepare(`DELETE FROM texts WHERE daemon = ? AND sender <> ?`).run(String(daemon >>> 0), this.hash(but))
      : this.store.db.prepare(`DELETE FROM texts WHERE daemon = ? AND sender = ?`).run(String(daemon >>> 0), this.hash(sender));
    return Number(r.changes);
  }

  /** C-795: the daemons with a conversation with this sender in this chat */
  daemons(sender: string, chat: string): number[] {
    return (this.store.db.prepare(`SELECT DISTINCT daemon FROM texts WHERE sender = ? AND chat = ?`).all(this.hash(sender), this.hash(chat)) as { daemon: string }[]).map((r) => Number(r.daemon));
  }
  /** C-795: forget one conversation */
  forgetChat(daemon: number, sender: string, chat: string): number {
    return Number(this.store.db.prepare(`DELETE FROM texts WHERE daemon = ? AND sender = ? AND chat = ?`).run(String(daemon >>> 0), this.hash(sender), this.hash(chat)).changes);
  }

  // Who is in a chat (docs/TEXTING.md 4.2): the daemons brought in, and who spoke last, kept per (sender, chat) -- a
  // group chat by its chat alone, since everyone in it shares the daemons there
  room(sender: string, chat: string, group: boolean): { daemons: number[]; last: number | null } {
    try { return JSON.parse(this.store.getSetting(this.roomKey(sender, chat, group)) ?? "") ?? { daemons: [], last: null }; }
    catch { return { daemons: [], last: null }; }
  }
  setRoom(sender: string, chat: string, group: boolean, r: { daemons: number[]; last: number | null }) {
    this.store.setSetting(this.roomKey(sender, chat, group), r.daemons.length ? JSON.stringify(r) : null);
  }
  private roomKey(sender: string, chat: string, group: boolean) { return `text.room.${group ? "" : this.hash(sender) + "."}${this.hash(chat)}`; }
}
