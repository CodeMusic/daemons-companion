// TEXTING (docs/TEXTING.md 3.3): the texts a daemon has had, kept on the hub only. A history belongs to (daemon, sender,
// chat) and nothing else is ever handed with a text, so RoverCub never sees what was said to PING or to DAEMONS. Senders
// and chats are kept as HASHES, salted by a secret in this hub's settings: the table holds no number and no address.
// Not a PRAXIS space -- a space syncs to the phone, and these are not the phone's. The hub only (node:crypto).
import { createHmac, randomBytes } from "node:crypto";
import type { Store } from "./store.js";

export type TextTurn = { said: string; answer: string; at: string };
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

  /** the turns a daemon is handed: its own with this sender in this chat, newest last, within TURNS and WORDS */
  window(daemon: number, sender: string, chat: string): TextTurn[] {
    const rows = this.store.db.prepare(`SELECT said, answer, at FROM texts WHERE daemon = ? AND sender = ? AND chat = ? ORDER BY id DESC LIMIT ?`)
      .all(String(daemon >>> 0), this.hash(sender), this.hash(chat), TURNS) as TextTurn[];
    const out: TextTurn[] = [];
    let n = 0;
    for (const r of rows) { n += words(r.said) + words(r.answer); if (n > WORDS) break; out.unshift(r); }
    return out;
  }

  keep(daemon: number, sender: string, chat: string, said: string, answer: string, guest = false, at = new Date()) {
    this.store.db.prepare(`INSERT INTO texts (daemon, sender, chat, at, said, answer, guest) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(String(daemon >>> 0), this.hash(sender), this.hash(chat), at.toISOString(), said, answer, guest ? 1 : 0);
  }

  /** a day of a daemon's texts with its trainer, for the night to remember (never a guest's words); `to` the day's end */
  day(daemon: number, since: Date, to = new Date(8.64e15)): TextTurn[] {
    return this.store.db.prepare(`SELECT said, answer, at FROM texts WHERE daemon = ? AND guest = 0 AND at >= ? AND at < ? ORDER BY id`)
      .all(String(daemon >>> 0), since.toISOString(), to.toISOString()) as TextTurn[];
  }
  /** how many texts guests sent a daemon in a day -- counted, never read: their words are not the night's */
  guests(daemon: number, since: Date, to = new Date(8.64e15)): number {
    const r = this.store.db.prepare(`SELECT COUNT(*) AS n FROM texts WHERE daemon = ? AND guest = 1 AND at >= ? AND at < ?`)
      .get(String(daemon >>> 0), since.toISOString(), to.toISOString()) as { n: number };
    return Number(r?.n ?? 0);
  }

  /** forget a daemon's texts -- all of them, or one sender's */
  forget(daemon: number, sender?: string): number {
    const r = sender === undefined
      ? this.store.db.prepare(`DELETE FROM texts WHERE daemon = ?`).run(String(daemon >>> 0))
      : this.store.db.prepare(`DELETE FROM texts WHERE daemon = ? AND sender = ?`).run(String(daemon >>> 0), this.hash(sender));
    return Number(r.changes);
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
