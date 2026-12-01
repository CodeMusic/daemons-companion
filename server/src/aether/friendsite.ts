// BRAIN: none -- storage: a friend from outside the household, signed into THE AETHER's site (C-613)
// The hub's only: never imported by core.ts or routes.ts.
// C-613 (the user, 2026-12-01, by multiple choice): a friend outside the household reaches what is shared with them
// through THE AETHER's site (aether.daemons.codemusic.ca, hoard-site/). They are given an invite code (C-644,
// friends.ts); on the site they type it once with their name and make a PASSKEY, and that code makes them a lasting
// friend with the passkey bound to the friendship. Every sign-in after is the passkey alone -- the same SIGN IN button a
// member uses (signin.ts hands a passkey that is not a member's to `in` here). Signed in, they see only what is shared
// with them (rules.ts canRead: NAMED FRIENDS naming their friendship; a time capsule's name and day only, C-677) and
// download it. A friend's browser is never handed a paired key: its token opens these requests and nothing else, and
// revoking the friendship (either side) ends the passkey and every sign-in with it.
//
//   GET  /api/aether-friend                  who this browser is, if a friend
//   POST /api/aether-friend/code             an invite code and a name: the question a new passkey answers
//   POST /api/aether-friend/made             the new passkey: the friend made, the code used up, this browser signed in
//   POST /api/aether-friend/out              this browser forgotten
//   POST /api/aether-friend/leave            the friend ends the friendship themselves
//   GET  /api/aether-friend/files            what is shared with them
//   GET  /api/aether-friend/files/<id>/file  one of those, downloaded
//
// The token travels as `x-aether-friend`. Every word a person reads is DRAFT.
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { check, register, type Passkey } from "../commons/webauthn.js";
import type { Hoard } from "../hoard/hoard.js";
import { handFile, type Ctx } from "../hoard/http.js";
import type { Who } from "../hoard/rules.js";
import { FriendError, type Friends } from "./friends.js";

export const isAetherFriend = (path: string) => path === "/api/aether-friend" || path.startsWith("/api/aether-friend/");
export const FRIEND_HEADER = "x-aether-friend";
type Key = Passkey & { added?: number };
type Asked = { code: string; name: string; ends: number; rpId: string; origin: string };
const ASKED_MS = 5 * 60_000, TRIES_MOST = 8, TRIES_MS = 10 * 60_000;

/** a friend as THE HOARD asks about them: no key of the household's, their one friendship */
export const friendWho = (f: { id: string; name: string }): Who => ({ key: "", name: f.name, friends: [f.id] });

export class FriendSignIn {
  private asked = new Map<string, Asked>();
  private tries = new Map<string, number[]>();
  constructor(private F: Friends, private now = () => Date.now()) {}

  private guard(from: string) {
    const now = this.now(), t = (this.tries.get(from) ?? []).filter((x) => now - x < TRIES_MS);
    this.tries.set(from, t);
    if (t.length >= TRIES_MOST) throw new FriendError(429, "too many tries -- wait ten minutes");   // DRAFT
  }
  private tried(from: string, ok: boolean) { if (!ok) this.tries.set(from, [...(this.tries.get(from) ?? []), this.now()]); }

  /** a code and a name: whose code it is, and the question a new passkey answers. The code is not used up yet */
  begin(code: unknown, name: unknown, site: { rpId: string; origin: string }, from: string) {
    this.guard(from);
    let by: { byName: string };
    try { by = this.F.peek(code); } catch (e) { this.tried(from, false); throw e; }
    const said = String(name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
    if (!said) throw new FriendError(400, "your name, as your friend will see it");   // DRAFT
    const now = this.now();
    for (const [k, v] of this.asked) if (v.ends <= now) this.asked.delete(k);
    const challenge = randomBytes(32).toString("base64url");
    this.asked.set(challenge, { code: String(code), name: said, ends: now + ASKED_MS, ...site });
    const user = `friend-${randomBytes(8).toString("hex")}`;
    return { of: by.byName, name: said, challenge, rp: { id: site.rpId, name: "THE AETHER" }, user: { id: Buffer.from(user).toString("base64url"), name: said } };
  }
  /** the new passkey: checked, then the code entered (once: a second browser racing it is refused), the passkey bound to
   *  the friendship it made, and this browser signed in */
  made(challenge: unknown, credential: unknown, from: string): { token: string; name: string; of: string; friend: true } {
    this.guard(from);
    const a = typeof challenge === "string" ? this.asked.get(challenge) : undefined;
    if (typeof challenge === "string") this.asked.delete(challenge);
    if (!a || a.ends <= this.now()) throw new FriendError(400, "that question has run out -- try again");   // DRAFT
    const k = register((credential ?? {}) as never, { challenge: String(challenge), origins: [a.origin], rpId: a.rpId });
    this.tried(from, typeof k !== "string");
    if (typeof k === "string") throw new FriendError(400, `the passkey was not taken: ${k}`);   // DRAFT
    const r = this.F.enter(a.code, null, a.name);
    this.F.addPasskey(r.friend.id, { ...k, added: this.now() });
    return { token: this.F.signIn(r.friend.id), name: a.name, of: r.friend.name, friend: true };
  }
  /** a passkey that is not a member's, answering THE HOARD's sign-in question (signin.ts): a friend's, signed in -- or
   *  null, it is no one's */
  in(credential: { credentialId?: unknown } & Record<string, unknown>, a: { challenge: string; origin: string; rpId: string }):
      { token: string; name: string; of: string; friend: true } | null {
    const id = typeof credential?.credentialId === "string" ? credential.credentialId : "";
    const p = id ? this.F.passkey<Key>(id) : null;
    if (!p) return null;
    const r = check(credential as never, p.key, { challenge: a.challenge, origins: [a.origin], rpId: a.rpId });
    if (typeof r === "string") throw new FriendError(403, `not signed in: ${r}`);   // DRAFT
    this.F.usedPasskey(id, { ...p.key, count: r.count });
    const f = this.F.outsider(p.friend)!;
    return { token: this.F.signIn(f.id), name: f.name, of: f.ofName, friend: true };
  }
}

type FriendCtx = Pick<Ctx, "method" | "path" | "send" | "body" | "relayed"> & { token: string | null; asker: string; site: { rpId: string; origin: string } };

/** what a friend is shown of a file: what it is and whose, never its owner's key, its hash or who else it is for */
const forFriend = (f: any) => f.sealed
  ? { id: f.id, name: f.name, ownerName: f.ownerName, added: f.added, sealed: true, opensAt: f.opensAt }
  : { id: f.id, name: f.name, ownerName: f.ownerName, added: f.added, mime: f.mime, size: f.size, kind: f.kind, once: f.once, until: f.until, sealed: false };

/** a friend's requests. true: answered */
export async function friendSiteApi(F: Friends, FS: FriendSignIn, H: Hoard, req: IncomingMessage, res: ServerResponse, c: FriendCtx): Promise<boolean> {
  if (!isAetherFriend(c.path)) return false;
  const { method, path, send } = c;
  try {
    if (c.relayed) { send(res, 403, { error: "THE AETHER's site is reached by its own name" }); return true; }   // DRAFT
    const me = F.bySignIn(c.token);
    if (method === "GET" && path === "/api/aether-friend") {
      send(res, 200, { signedIn: !!me, name: me?.name ?? null, of: me?.ofName ?? null, friend: !!me }); return true;
    }
    if (method === "POST" && path === "/api/aether-friend/code") { const b = await c.body(req); send(res, 200, FS.begin(b?.code, b?.name, c.site, c.asker)); return true; }
    if (method === "POST" && path === "/api/aether-friend/made") { const b = await c.body(req); send(res, 200, FS.made(b?.challenge, b?.credential, c.asker)); return true; }
    if (method === "POST" && path === "/api/aether-friend/out") { if (c.token) F.signOut(c.token); send(res, 200, { ok: true }); return true; }
    if (!me) { send(res, 401, { error: "sign in with your passkey first" }); return true; }   // DRAFT
    const who = friendWho(me);
    if (method === "POST" && path === "/api/aether-friend/leave") { F.leave(me.id); send(res, 200, { ok: true }); return true; }
    if (method === "GET" && path === "/api/aether-friend/files") { send(res, 200, { files: H.list(who).map(forFriend) }); return true; }
    const d = /^\/api\/aether-friend\/files\/([0-9a-f]{16})\/file$/.exec(path);
    if (d && (method === "GET" || method === "HEAD")) { await handFile(H, req, res, H.file(d[1], who), who, send); return true; }
    send(res, 404, { error: "not found" });
  } catch (e) { if (!res.headersSent) send(res, (e as { status?: number }).status ?? 500, { error: (e as Error).message }); }
  return true;
}
