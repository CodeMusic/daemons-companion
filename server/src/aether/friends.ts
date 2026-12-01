// BRAIN: none -- storage: THE AETHER's FRIENDS, who a member may share with outside the household
// The hub's only (it makes codes and keys): never imported by core.ts or routes.ts.
// C-644 (the user, 2026-11-30, by multiple choice): FRIENDS BY INVITE CODE. A member makes a code; whoever ENTERS it, once,
// becomes their friend, and stays one until either of them REVOKES it. A friend is someone a file can be shared with by
// name (rules.ts: a share is yourself, the household, a friend's link, or NAMED FRIENDS). A friendship is one row, and
// both its sides are parties to it: the one who made the code (`of`) and the one who entered it -- a member of this
// household (`member`, their paired key's person), or someone from outside, who is handed a lasting key of their own
// (kept here only as its hash). How someone from outside reaches what is shared with them is C-613's, not this file's:
// it only says who they are (`byKey`).
//
//   A CODE      eight letters, no 0/O or 1/I to misread, good for seven days and for ONE entry (DRAFT)
//   A FRIEND    lasting: no expiry. Revoked by either side; then nothing named for that friendship opens for either
//
// Every word a person reads is DRAFT.
import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Store } from "../shared/store.js";

export const CODE_DAYS = 7;
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const NAME_MOST = 40, INVITES_OPEN_MOST = 20;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
/** a code as it is typed: spaces and dashes gone, upper case */
export const cleanCode = (c: unknown) => String(c ?? "").toUpperCase().replace(/[\s-]/g, "");

export class FriendError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export type Friendship = { id: string; of: string; ofName: string; member: string | null; name: string; since: number };
/** a friendship as one of its sides sees it: the other side's name, and whether they are of the household */
export type FriendShown = { id: string; name: string; since: number; household: boolean; mine: boolean };
/** the one asking: a member's person, as THE HOARD names it (hoard.ts who) */
type Asker = { key: string; name: string };

export class Friends {
  private store: Store;
  private now: () => number;
  constructor(store: Store, o: { now?: () => number } = {}) {
    this.store = store;
    this.now = o.now ?? (() => Date.now());
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS aether_invites (code TEXT PRIMARY KEY, by TEXT NOT NULL, by_name TEXT NOT NULL, made INTEGER NOT NULL, until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS aether_friends (id TEXT PRIMARY KEY, of TEXT NOT NULL, of_name TEXT NOT NULL, member TEXT, name TEXT NOT NULL,
        key TEXT, since INTEGER NOT NULL);`);
  }

  /** a new code of this member's: eight letters, a week, one entry. Their older codes stay good until they run out */
  invite(who: Asker): { code: string; until: number } {
    if (!who.key || who.key === "here") throw new FriendError(403, "a member of the household makes an invite code from their own device");   // DRAFT
    const now = this.now();
    this.store.db.prepare("DELETE FROM aether_invites WHERE until <= ?").run(now);
    const open = (this.store.db.prepare("SELECT COUNT(*) AS n FROM aether_invites WHERE by = ?").get(who.key) as { n: number }).n;
    if (open >= INVITES_OPEN_MOST) throw new FriendError(429, "you have many codes waiting already: let some be used or run out");   // DRAFT
    const code = Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
    const until = now + CODE_DAYS * 86_400_000;
    this.store.db.prepare("INSERT INTO aether_invites (code, by, by_name, made, until) VALUES (?, ?, ?, ?, ?)").run(sha256(code), who.key, who.name.slice(0, NAME_MOST), now, until);
    return { code, until };
  }
  /** the codes this member has waiting (never the codes themselves: only when each runs out) */
  waiting(who: Asker): { until: number }[] {
    return (this.store.db.prepare("SELECT until FROM aether_invites WHERE by = ? AND until > ? ORDER BY until").all(who.key, this.now()) as { until: number }[]);
  }
  /** A code ENTERED: once, and the two are friends. A member enters it as themselves; someone from outside gives a name
   *  and is handed a lasting key (shown this once; kept here only as its hash). */
  enter(code: unknown, who: Asker | null, name?: unknown): { friend: FriendShown; key?: string } {
    const c = cleanCode(code);
    if (!/^[A-Z0-9]{8}$/.test(c)) throw new FriendError(400, "an invite code is eight letters");   // DRAFT
    const now = this.now();
    return this.store.together(() => {
      const inv = this.store.db.prepare("SELECT * FROM aether_invites WHERE code = ?").get(sha256(c)) as { code: string; by: string; by_name: string; until: number } | undefined;
      if (!inv || inv.until <= now) throw new FriendError(404, "that code opens nothing: it was used, or it has run out");   // DRAFT
      const member = who && who.key && who.key !== "here" ? who.key : null;
      if (member === inv.by) throw new FriendError(400, "that is your own code: give it to a friend");   // DRAFT
      const said = String(member ? who!.name : name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, NAME_MOST);
      if (!said) throw new FriendError(400, "your name, as your friend will see it");   // DRAFT
      this.store.db.prepare("DELETE FROM aether_invites WHERE code = ?").run(inv.code);   // entered once
      if (member) {
        const had = this.rows().find((f) => (f.of === inv.by && f.member === member) || (f.of === member && f.member === inv.by));
        if (had) return { friend: this.shown(had, member) };                          // friends already: the same friendship
      }
      const id = `f${randomBytes(6).toString("hex")}`;
      const key = member ? null : randomBytes(24).toString("base64url");
      this.store.db.prepare("INSERT INTO aether_friends (id, of, of_name, member, name, key, since) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(id, inv.by, inv.by_name, member, said, key ? sha256(key) : null, now);
      const f = this.row(id)!;
      return { friend: this.shown(f, member ?? ""), ...(key ? { key } : {}) };
    });
  }
  private rows(): Friendship[] {
    return (this.store.db.prepare("SELECT id, of, of_name, member, name, since FROM aether_friends ORDER BY since").all() as any[])
      .map((r) => ({ id: r.id, of: r.of, ofName: r.of_name, member: r.member ?? null, name: r.name, since: r.since }));
  }
  private row(id: string): Friendship | null { return this.rows().find((f) => f.id === id) ?? null; }
  private shown(f: Friendship, me: string): FriendShown {
    const mine = f.of === me;                                       // I made the code; they entered it
    return { id: f.id, name: mine ? f.name : f.ofName, since: f.since, household: mine ? f.member !== null : true, mine };
  }
  /** a member's friends: those who entered their codes, and those whose codes they entered */
  of(who: Asker): FriendShown[] {
    return this.rows().filter((f) => f.of === who.key || (f.member !== null && f.member === who.key)).map((f) => this.shown(f, who.key));
  }
  /** the friendships a person is a party to, by id: what a file shared with NAMED FRIENDS is checked against */
  idsOf(key: string): string[] {
    if (!key) return [];
    return this.rows().filter((f) => f.of === key || f.member === key).map((f) => f.id);
  }
  /** someone from outside, by the lasting key they were handed: who they are to THE HOARD (C-613 decides how they ask) */
  byKey(key: string): { name: string; friends: string[] } | null {
    const r = this.store.db.prepare("SELECT id, name FROM aether_friends WHERE key = ?").get(sha256(String(key))) as { id: string; name: string } | undefined;
    return r ? { name: r.name, friends: [r.id] } : null;
  }
  /** either side ends it; nothing named for it opens for either any more */
  revoke(id: string, who: Asker): boolean {
    const f = this.row(String(id));
    if (!f || (f.of !== who.key && f.member !== who.key)) throw new FriendError(404, "no such friend of yours");   // DRAFT
    this.store.db.prepare("DELETE FROM aether_friends WHERE id = ?").run(f.id);
    return true;
  }
}
