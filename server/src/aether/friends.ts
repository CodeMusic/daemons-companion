// BRAIN: none -- storage: THE AETHER's FRIENDS, who a member may share with outside the household
// The hub's only (it makes codes and keys): never imported by core.ts or routes.ts.
// C-644 (the user, 2026-11-30, by multiple choice): FRIENDS BY INVITE CODE. A member makes a code; whoever ENTERS it, once,
// becomes their friend, and stays one until either of them REVOKES it. A friend is someone a file can be shared with by
// name (rules.ts: a share is yourself, the household, a friend's link, or NAMED FRIENDS). A friendship is one row, and
// both its sides are parties to it: the one who made the code (`of`) and the one who entered it -- a member of this
// household (`member`, their paired key's person), or someone from outside, who is handed a lasting key of their own
// (kept here only as its hash). How someone from outside reaches what is shared with them is C-613's (friendsite.ts): here
// are only who they are (`byKey`), the passkeys they make on THE AETHER's site and the sign-ins those open, each bound to
// the friendship -- so revoking it ends every one of them.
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
        key TEXT, since INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS aether_friend_passkeys (id TEXT PRIMARY KEY, friend TEXT NOT NULL, key TEXT NOT NULL, added INTEGER NOT NULL, used INTEGER);
      CREATE TABLE IF NOT EXISTS aether_friend_signins (token TEXT PRIMARY KEY, friend TEXT NOT NULL, made INTEGER NOT NULL, used INTEGER NOT NULL);`);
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
  /** either side ends it; nothing named for it opens for either any more -- and C-613, a friend from outside's passkeys
   *  and every browser they signed in with are let go with it */
  revoke(id: string, who: Asker): boolean {
    const f = this.row(String(id));
    if (!f || (f.of !== who.key && f.member !== who.key)) throw new FriendError(404, "no such friend of yours");   // DRAFT
    this.end(f.id);
    return true;
  }
  private end(id: string) {
    this.store.together(() => {
      this.store.db.prepare("DELETE FROM aether_friends WHERE id = ?").run(id);
      this.store.db.prepare("DELETE FROM aether_friend_passkeys WHERE friend = ?").run(id);
      this.store.db.prepare("DELETE FROM aether_friend_signins WHERE friend = ?").run(id);
    });
  }

  // ---- C-613: a friend from outside, on THE AETHER's site ----
  /** a code still to be entered: whose it is (it is not used up by asking) */
  peek(code: unknown): { byName: string } {
    const c = cleanCode(code);
    const inv = /^[A-Z0-9]{8}$/.test(c) ? this.store.db.prepare("SELECT by_name, until FROM aether_invites WHERE code = ?").get(sha256(c)) as { by_name: string; until: number } | undefined : undefined;
    if (!inv || inv.until <= this.now()) throw new FriendError(404, "that code opens nothing: it was used, or it has run out");   // DRAFT
    return { byName: inv.by_name };
  }
  /** the name of an outside friendship, and whose friend they are; null for one gone, or one of the household's */
  outsider(id: string): { id: string; name: string; ofName: string } | null {
    const r = this.store.db.prepare("SELECT id, name, of_name, member FROM aether_friends WHERE id = ?").get(id) as { id: string; name: string; of_name: string; member: string | null } | undefined;
    return r && r.member === null ? { id: r.id, name: r.name, ofName: r.of_name } : null;
  }
  /** a passkey kept for an outside friendship (C-613: made with the invite code, on THE AETHER's site) */
  addPasskey(friend: string, key: { id: string } & Record<string, unknown>) {
    if (!this.outsider(friend)) throw new FriendError(404, "no such friend");   // DRAFT
    this.store.db.prepare("INSERT OR REPLACE INTO aether_friend_passkeys (id, friend, key, added, used) VALUES (?, ?, ?, ?, NULL)").run(key.id, friend, JSON.stringify(key), this.now());
  }
  /** a passkey by its credential id, and the friendship it opens -- none once that friendship is revoked */
  passkey<K>(id: string): { friend: string; key: K } | null {
    const r = this.store.db.prepare("SELECT friend, key FROM aether_friend_passkeys WHERE id = ?").get(String(id)) as { friend: string; key: string } | undefined;
    return r && this.outsider(r.friend) ? { friend: r.friend, key: JSON.parse(r.key) as K } : null;
  }
  usedPasskey(id: string, key: unknown) {
    this.store.db.prepare("UPDATE aether_friend_passkeys SET key = ?, used = ? WHERE id = ?").run(JSON.stringify(key), this.now(), id);
  }
  /** a browser signed in as an outside friend: a token of its own, kept only as its hash; never a paired key */
  signIn(friend: string): string {
    if (!this.outsider(friend)) throw new FriendError(404, "no such friend");   // DRAFT
    const token = randomBytes(24).toString("base64url"), now = this.now();
    this.store.db.prepare("INSERT INTO aether_friend_signins (token, friend, made, used) VALUES (?, ?, ?, ?)").run(sha256(token), friend, now, now);
    return token;
  }
  /** who a signed-in browser is: their friendship, while it lasts */
  bySignIn(token: string | null | undefined): { id: string; name: string; ofName: string } | null {
    if (!token) return null;
    const r = this.store.db.prepare("SELECT friend FROM aether_friend_signins WHERE token = ?").get(sha256(String(token))) as { friend: string } | undefined;
    const f = r ? this.outsider(r.friend) : null;
    if (f) this.store.db.prepare("UPDATE aether_friend_signins SET used = ? WHERE token = ?").run(this.now(), sha256(String(token)));
    return f;
  }
  signOut(token: string) { this.store.db.prepare("DELETE FROM aether_friend_signins WHERE token = ?").run(sha256(String(token))); }
  /** the friend from outside ends it themselves (either side may): as a revoke */
  leave(friend: string) { if (this.outsider(friend)) this.end(friend); }
}
