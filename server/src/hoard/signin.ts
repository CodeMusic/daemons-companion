// BRAIN: none -- storage: THE HOARD's own sign-in, for its site (C-648)
// The hub's only: never imported by core.ts or routes.ts.
// The user, 2026-11-30, by multiple choice: the household's HOARD has a site of its own that is signed into directly,
// with no app and no pairing code -- a NAME and a PASSKEY. A keeper makes each MEMBER (a name, and the person a
// paired key already is, if they have one) and is handed a one-time CODE; on the site the member types it once and
// makes a passkey (Face ID, Touch ID, a security key). Every sign-in after is the passkey alone. Signing in hands the
// browser the same thing pairing hands a phone -- a key of its own in the phones table, set together with the
// member's person (hoard.ts setPerson) -- so everything THE HOARD already decides by person holds for the site too,
// and signing out forgets that one key. A passkey needs a secure page (https, or localhost): at home over plain http
// the site pairs with a code instead, as the app's site does. Every word a person reads is DRAFT.
import { randomBytes } from "node:crypto";
import { check, register, type Passkey } from "../commons/webauthn.js";
import { Hoard, HoardError } from "./hoard.js";

type Settings = { getSetting(k: string): string | null; setSetting(k: string, v: string | null): void;
                  addPhone(token: string, name: string): void; forgetToken(token: string): void; forgetPhone(name: string): void };
type Key = Passkey & { added: number; used: number | null };
export type Member = { id: string; name: string; person: string | null; passkeys: Key[]; webs: string[]; added: number };
type Invite = { code: string; member: string; ends: number };
type Asked = { purpose: "make" | "in"; member?: string; ends: number; rpId: string; origin: string };

export const CODE_MS = 15 * 60_000;       // an invite code lasts fifteen minutes, as a pairing code and an exchange invite do
const ASKED_MS = 5 * 60_000;              // a passkey question is answered within five
const TRIES_MOST = 8, TRIES_MS = 10 * 60_000;
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // no I or O: read aloud, written down

/** the site a passkey belongs to, from the address the page was asked by: its name without the port */
export function siteOf(host: string, secure: boolean): { rpId: string; origin: string } {
  const h = host.trim().toLowerCase(), rpId = h.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return { rpId, origin: `${secure ? "https" : "http"}://${h}` };
}

export class SignIn {
  private asked = new Map<string, Asked>();
  private tries = new Map<string, number[]>();
  constructor(private store: Settings, private hoard: Pick<Hoard, "setPerson" | "prunePeople">, private now = () => Date.now()) {}
  /** C-613: a passkey that is not a member's may be a friend's from outside (aether/friendsite.ts), signed in there:
   *  the same SIGN IN, the same question, and never a paired key for them. null: it is no one's */
  outsider: ((credential: { credentialId?: unknown } & Record<string, unknown>, asked: { challenge: string; origin: string; rpId: string }) =>
             { token: string; name: string; friend: true } | null) | null = null;

  // ---- the members, kept as one setting ----
  members(): Member[] { try { return JSON.parse(this.store.getSetting("hoard.members") ?? "[]"); } catch { return []; } }
  private save(all: Member[]) { this.store.setSetting("hoard.members", all.length ? JSON.stringify(all) : null); }
  private invites(): Invite[] {
    let all: Invite[] = [];
    try { all = JSON.parse(this.store.getSetting("hoard.invites") ?? "[]"); } catch { all = []; }
    return all.filter((i) => i.ends > this.now());
  }
  private saveInvites(all: Invite[]) { this.store.setSetting("hoard.invites", all.length ? JSON.stringify(all) : null); }
  /** what THE ENGINE ROOM shows: never a passkey's key, never a code but the one just made */
  shown(m: Member) {
    return { id: m.id, name: m.name, person: m.person, added: m.added, browsers: m.webs.length,
             passkeys: m.passkeys.map((k) => ({ id: k.id.slice(0, 8), added: k.added, used: k.used })),
             waiting: this.invites().some((i) => i.member === m.id) };
  }

  /** a keeper makes a member: a name, and the person (a paired key) they already are, if any. Answers its first code */
  make(name: unknown, person?: unknown): { member: Member; code: string; minutes: number } {
    const n = typeof name === "string" ? name.trim().replace(/\s+/g, " ").slice(0, 40) : "";
    if (!n) throw new HoardError(400, "a member needs a name");   // DRAFT
    const all = this.members();
    if (all.some((m) => m.name.toLowerCase() === n.toLowerCase())) throw new HoardError(409, "there is a member by that name already");   // DRAFT
    const p = typeof person === "string" && person ? person : null;
    if (p && !/^k[0-9a-f]{12}$/.test(p)) throw new HoardError(400, "name the person by their first key");   // DRAFT
    if (p && all.some((m) => m.person === p)) throw new HoardError(409, "that person is a member already");   // DRAFT
    const member: Member = { id: randomBytes(6).toString("hex"), name: n, person: p, passkeys: [], webs: [], added: this.now() };
    this.save([...all, member]);
    return { member, ...this.code(member.id) };
  }
  /** a new one-time code for a member: their first passkey, or one more on another device */
  code(id: string): { code: string; minutes: number } {
    if (!this.members().some((m) => m.id === id)) throw new HoardError(404, "no such member");   // DRAFT
    const b = randomBytes(8), code = [...b].map((x) => LETTERS[x % LETTERS.length]).join("");
    this.saveInvites([...this.invites().filter((i) => i.member !== id), { code, member: id, ends: this.now() + CODE_MS }]);
    return { code, minutes: CODE_MS / 60_000 };
  }
  /** a member taken away: their passkeys, their codes and every browser they signed in with */
  remove(id: string) {
    const all = this.members(), m = all.find((x) => x.id === id);
    if (!m) throw new HoardError(404, "no such member");   // DRAFT
    for (const w of m.webs) this.store.forgetPhone(w);
    this.save(all.filter((x) => x !== m));
    this.saveInvites(this.invites().filter((i) => i.member !== id));
    this.hoard.prunePeople();
  }
  /** the member a person is, if any (the site's "who am I") */
  memberOf(person: string | null | undefined): Member | null { return person ? this.members().find((m) => m.person === person) ?? null : null; }
  /** a member makes a code for themselves, from a device they are already signed in on */
  ownCode(person: string): { code: string; minutes: number } {
    const m = this.memberOf(person);
    if (!m) throw new HoardError(403, "only a member of the household makes a code here");   // DRAFT
    return this.code(m.id);
  }

  // ---- a few wrong tries from one address, then a pause ----
  private tried(from: string, ok: boolean) {
    const now = this.now(), t = (this.tries.get(from) ?? []).filter((x) => now - x < TRIES_MS);
    if (!ok) t.push(now);
    this.tries.set(from, t);
  }
  private guard(from: string) {
    const now = this.now(), t = (this.tries.get(from) ?? []).filter((x) => now - x < TRIES_MS);
    if (t.length >= TRIES_MOST) throw new HoardError(429, "too many tries -- wait ten minutes");   // DRAFT
  }
  private question(a: Omit<Asked, "ends">): string {
    const now = this.now();
    for (const [k, v] of this.asked) if (v.ends <= now) this.asked.delete(k);
    const c = randomBytes(32).toString("base64url");
    this.asked.set(c, { ...a, ends: now + ASKED_MS });
    return c;
  }
  private answer(challenge: unknown, purpose: Asked["purpose"]): Asked {
    const a = typeof challenge === "string" ? this.asked.get(challenge) : undefined;
    if (challenge && typeof challenge === "string") this.asked.delete(challenge);
    if (!a || a.purpose !== purpose || a.ends <= this.now()) throw new HoardError(400, "that question has run out -- try again");   // DRAFT
    return a;
  }

  /** the first step with a code: whose it is, and the question a new passkey answers */
  begin(code: unknown, site: { rpId: string; origin: string }, from: string) {
    this.guard(from);
    const c = typeof code === "string" ? code.trim().toUpperCase().replace(/[^A-Z]/g, "") : "";
    const inv = this.invites().find((i) => i.code === c), m = inv && this.members().find((x) => x.id === inv.member);
    this.tried(from, !!m);
    if (!m) throw new HoardError(403, "that code is not right, or has run out -- ask a keeper for a new one");   // DRAFT
    const challenge = this.question({ purpose: "make", member: m.id, ...site });
    return { name: m.name, challenge, rp: { id: site.rpId, name: "THE AETHER" }, user: { id: Buffer.from(m.id).toString("base64url"), name: m.name },
             exclude: m.passkeys.map((k) => k.id) };
  }
  /** the new passkey: kept, the code used up, and the browser signed in */
  made(challenge: unknown, credential: unknown, from: string): { token: string; name: string } {
    this.guard(from);
    const a = this.answer(challenge, "make");
    const all = this.members(), m = all.find((x) => x.id === a.member);
    if (!m) throw new HoardError(404, "no such member");   // DRAFT
    const k = register((credential ?? {}) as never, { challenge: String(challenge), origins: [a.origin], rpId: a.rpId });
    this.tried(from, typeof k !== "string");
    if (typeof k === "string") throw new HoardError(400, `the passkey was not taken: ${k}`);   // DRAFT
    m.passkeys = [...m.passkeys.filter((x) => x.id !== k.id), { ...k, added: this.now(), used: null }];
    this.saveInvites(this.invites().filter((i) => i.member !== m.id));
    return this.signIn(all, m);
  }
  /** the first step of signing in: a question any of the household's passkeys can answer */
  ask(site: { rpId: string; origin: string }, from: string) {
    this.guard(from);
    return { challenge: this.question({ purpose: "in", ...site }), rpId: site.rpId };
  }
  /** a passkey's answer: the member it belongs to, signed in */
  in(challenge: unknown, credential: { credentialId?: unknown } & Record<string, unknown>, from: string): { token: string; name: string; friend?: true } {
    this.guard(from);
    const a = this.answer(challenge, "in");
    const all = this.members(), id = typeof credential?.credentialId === "string" ? credential.credentialId : "";
    const m = all.find((x) => x.passkeys.some((k) => k.id === id)), k = m?.passkeys.find((x) => x.id === id);
    if (!m || !k) {
      let friend: { token: string; name: string; friend: true } | null = null;
      try { friend = this.outsider?.(credential, { challenge: String(challenge), origin: a.origin, rpId: a.rpId }) ?? null; }
      catch (e) { this.tried(from, false); throw e; }
      if (friend) { this.tried(from, true); return friend; }                                       // C-613: a friend's
      this.tried(from, false); throw new HoardError(403, "that passkey is not one of this household's");   // DRAFT
    }
    const r = check(credential as never, k, { challenge: String(challenge), origins: [a.origin], rpId: a.rpId });
    this.tried(from, typeof r !== "string");
    if (typeof r === "string") throw new HoardError(403, `not signed in: ${r}`);   // DRAFT
    k.count = r.count; k.used = this.now();
    return this.signIn(all, m);
  }
  /** a key of the browser's own, set together with the member's person: what pairing hands a phone */
  private signIn(all: Member[], m: Member): { token: string; name: string } {
    const token = randomBytes(24).toString("base64url"), key = Hoard.keyOf(token);
    const label = `${m.name} on the web ${randomBytes(2).toString("hex")}`;   // DRAFT; unique, so it can be forgotten by name
    this.store.addPhone(token, label);
    // a member with no paired key yet is a person of their own: a name everything after is set together with
    m.person ??= `k${randomBytes(6).toString("hex")}`;
    this.hoard.setPerson(key, m.person, m.name);
    m.webs = [...m.webs, label].slice(-20);
    this.save(all);
    return { token, name: m.name };
  }
  /** signing out: this browser's key forgotten, nothing else */
  out(token: string, label: string | null | undefined) {
    this.store.forgetToken(token);
    const all = this.members();
    for (const m of all) m.webs = m.webs.filter((w) => w !== label);
    this.save(all);
    this.hoard.prunePeople();
  }
}
