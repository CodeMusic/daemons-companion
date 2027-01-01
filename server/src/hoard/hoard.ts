// BRAIN: none -- storage: the hub's ledger of the household's files, who holds each and who may read it
// The hub's only (it keeps files): never imported by core.ts or routes.ts.
// C-596, C-598, C-599, C-574 (the user, 2026-11-27): THE HOARD on the hub -- the household's own local cloud storage,
// the storage twin of THE MIND. The hub keeps the LEDGER: every file, its owner and its share (rules.ts); every NODE that
// offers room and what it holds (the same registry THE MESH keeps its nodes in, shared/nodes.ts); and it answers three
// questions:
//
//   WHERE DOES A NEW FILE GO   it is taken in at the hub, then kept on one EXTEND node and on every REPLICA (rules.plan).
//                              Nodes dial out, so each learns what to fetch on its next BEAT and fetches it from the hub,
//                              or from another node's door when the hub no longer holds it.
//   WHO MAY HAVE IT            the owner; the household or a friend while its share lasts (rules.canRead). The hub alone
//                              decides, and hands whoever may a TICKET a node's door will take.
//   WHERE FROM                 every node that holds it and can be reached from where the asker is, ranked by which
//                              would deliver it soonest (route.rank) -- the hub's own copy among them, and the hub
//                              passing on another node's copy as the last resort.
//
// The hub itself is a node when it has an offer of its own (a drive or folder, set in THE ENGINE ROOM); with none it only
// keeps the ledger and a STAGE, where a new file waits until a node has it. Every word a person reads is DRAFT.
import { SPELLS, spellsOf, type Spell, type SpellChange } from "./spells.js";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, existsSync, readdirSync, realpathSync, rmdirSync, rmSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { join, dirname } from "node:path";
import { Readable } from "node:stream";
import type { Store } from "../shared/store.js";
import { Nodes, marked, reliability, type NetNode } from "../shared/nodes.js";
import { DiskStore, HASH, HOARD_FRESH_MS, TICKET_S, doorPath, linkKind, type Beat, type BeatReply } from "./node.js";
import { canCarry, canChange, canKnow, canProtect, canRead, canRemove, canSee, opensOf, sealed, capacityOf, cleanName, cleanUpFor, endsShare, lastingOf, mimeOf, plan, shareEnded, shareNow,
         KINDS, OFFER_KINDS, PLACES, POLICIES, SHARES,
         type Blob, type Place, type Copy, MANIFOLD, sameSide, type FullPolicy, type Holder, type HoardFile, type Kind, type OfferKind, type Share, type Who } from "./rules.js";
import { LINKS, doorFor, isPrivate, isTailnet, learn, rank, type Link, type Near, type Source } from "./route.js";

export type StoreNode = NetNode & {
  kind: OfferKind; offer: number; used: number; diskFree: number;
  doors: string[]; link: Link; up: number | null; traffic: number; rests: string;
  ping: number | null; learned: Partial<Record<Near, number>>;
  state: "on" | "retiring" | "gone"; secret: string; owner: string; added: number;
};
type Row = HoardFile & { link: string | null; sharedAt: number | null; gone: number | null; goneWhy: GoneWhy | null; goneFor: string | null; goneBy: string | null };
/** C-679: why a row has left the lists -- removed by someone (RECENTLY DELETED), or replaced by a newer upload of the same
 *  name (an EARLIER VERSION of the file `goneFor`) */
export type GoneWhy = "deleted" | "replaced";
/** C-679: how long a removed file or an earlier version is kept before the sweep lets it go (DRAFT: thirty days) */
export const KEEP_GONE_MS = 30 * 86_400_000;
export type Scope = "mine" | "shared" | "household" | "all";
export type Ask = { opens?: unknown; place?: unknown; friends?: unknown; name?: unknown; mime?: unknown; share?: unknown; friend?: unknown; minutes?: unknown; once?: unknown; how?: unknown;
                    kind?: unknown; of?: unknown; meta?: unknown; protected?: unknown; sha?: unknown; size?: unknown };
export class HoardError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
/** C-660: the hub's own folder being moved to another drive, or how that ended */
export type Moving = { dir: string; state: "copying" | "done" | "stopped" | "failed"; files: number; bytes: number; filesDone: number; bytesDone: number; why: string };
/** what a move leaves free on the new drive */
const MOVE_KEEP_FREE = 64 * 1024 * 1024;
async function hashOf(file: string): Promise<string> { const h = createHash("sha256"); for await (const c of createReadStream(file)) h.update(c as Buffer); return h.digest("hex"); }
const TEXT_MOST = 400 * 1024;
const STAGE_KEEP_FREE = 512 * 1024 * 1024;     // the hub's own disk is never filled by what is waiting on it (DRAFT)
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const HUB = "hub";

// C-660: whether two paths are one folder, or one file -- by the disk's own numbers, and for a folder by a mark written in
// one and looked for in the other (a share mounted twice has two sets of numbers)
const idOf = (p: string) => { const s = statSync(p, { bigint: true }); return `${s.dev}:${s.ino}`; };
function sameFolder(a: string, b: string): boolean {
  if (idOf(a) === idOf(b)) return true;
  const mark = `.daemons-move-${randomBytes(8).toString("hex")}`;
  writeFileSync(join(b, mark), "");
  try { return existsSync(join(a, mark)); } finally { rmSync(join(b, mark), { force: true }); }
}
function inside(a: string, b: string): boolean {               // a is b, or somewhere in it
  const top = idOf(b);
  for (let p = realpathSync(a); ; p = dirname(p)) { if (idOf(p) === top) return true; if (p === dirname(p)) return false; }
}
async function onDisk(p: string): Promise<void> {
  const f = await open(p, "r+");
  try { await f.sync(); } finally { await f.close(); }
  try { const d = await open(dirname(p), "r"); try { await d.sync(); } finally { await d.close(); } } catch { /* some drives cannot sync a folder */ }
}

export class Hoard {
  nodes: Nodes<StoreNode>;
  stage: DiskStore;                              // where a new file waits on the hub until a node has it
  here: DiskStore | null = null;                 // the hub's own offer, when it has one
  traffic = 0;                                   // the transfers the hub's own door carries now
  private store: Store;
  private now: () => number;
  private listed = new Set<string>();            // the nodes whose whole list has been heard since this hub started
  private summoned = new Map<string, string>();  // a blob the hub asked a node to hand back: sha -> node
  private pinged = new Map<string, number>();
  private f: typeof fetch;

  constructor(store: Store, dir: string, o: { now?: () => number; fetch?: typeof fetch } = {}) {
    this.store = store;
    this.now = o.now ?? (() => store.now());
    this.f = o.fetch ?? fetch;
    this.nodes = new Nodes<StoreNode>({ now: () => this.now(), freshMs: HOARD_FRESH_MS });
    this.stage = new DiskStore(join(dir, "stage"), false).ready();
    this.stage.sweep();
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS hoard_files (id TEXT PRIMARY KEY, sha TEXT NOT NULL, size INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL,
        owner TEXT NOT NULL, owner_name TEXT NOT NULL, added INTEGER NOT NULL, share TEXT NOT NULL, friend TEXT, link TEXT, until INTEGER,
        once INTEGER NOT NULL DEFAULT 0, taken INTEGER, protected INTEGER NOT NULL DEFAULT 0, how TEXT NOT NULL DEFAULT 'copy',
        kind TEXT NOT NULL DEFAULT 'file', of TEXT, meta TEXT NOT NULL DEFAULT '{}');
      CREATE INDEX IF NOT EXISTS hoard_files_sha ON hoard_files (sha);
      CREATE TABLE IF NOT EXISTS hoard_copies (sha TEXT NOT NULL, node TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (sha, node));
      CREATE TABLE IF NOT EXISTS hoard_nodes (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, offer INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0,
        state TEXT NOT NULL, secret TEXT NOT NULL, owner TEXT NOT NULL, doors TEXT NOT NULL DEFAULT '[]', link TEXT NOT NULL DEFAULT 'other', up REAL,
        learned TEXT NOT NULL DEFAULT '{}', history TEXT NOT NULL DEFAULT '[]', seen INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL);`);
    // C-639: whose hoard a file is in -- its owner's own, or the household's (a ledger from before it is all its owners' own)
    const cols = store.db.prepare("PRAGMA table_info(hoard_files)").all() as { name: string }[];
    if (!cols.some((c) => c.name === "place")) store.db.exec("ALTER TABLE hoard_files ADD COLUMN place TEXT NOT NULL DEFAULT 'own'");
    // C-644: the friendships a file is shared with by name
    if (!cols.some((c) => c.name === "friends")) store.db.exec("ALTER TABLE hoard_files ADD COLUMN friends TEXT NOT NULL DEFAULT '[]'");
    // C-679: RECENTLY DELETED and EARLIER VERSIONS -- a row that has left the lists (when, why, for which file, by whom),
    // its bytes kept for KEEP_GONE_MS before the sweep lets them go
    if (!cols.some((c) => c.name === "gone")) store.db.exec(`ALTER TABLE hoard_files ADD COLUMN gone INTEGER; ALTER TABLE hoard_files ADD COLUMN gone_why TEXT;
      ALTER TABLE hoard_files ADD COLUMN gone_for TEXT; ALTER TABLE hoard_files ADD COLUMN gone_by TEXT;`);
    // C-680: when it was last shared beyond its owner, for LATELY
    if (!cols.some((c) => c.name === "shared_at")) store.db.exec("ALTER TABLE hoard_files ADD COLUMN shared_at INTEGER");
    // C-677: a time capsule -- the moment its share opens
    if (!cols.some((c) => c.name === "opens_at")) store.db.exec("ALTER TABLE hoard_files ADD COLUMN opens_at INTEGER");
    for (const r of store.db.prepare("SELECT * FROM hoard_nodes").all() as any[]) {
      if (r.id === HUB) continue;                // the hub's own node is made from its setting, below
      this.nodes.set(r.id, { id: r.id, name: r.name, caps: ["store"], seen: r.seen, holds: 0, history: json(r.history, []), kind: r.kind, offer: r.offer,
        used: r.used, diskFree: 0, doors: json(r.doors, []), link: r.link, up: r.up ?? null, traffic: 0, rests: "", ping: null, learned: json(r.learned, {}),
        state: r.state, secret: r.secret, owner: r.owner, added: r.added });
    }
    this.openHere();
  }

  // ---- settings ----
  private get(key: string) { return this.store.getSetting(`hoard.${key}`); }
  private set(key: string, v: string | null) { this.store.setSetting(`hoard.${key}`, v); }
  /** C-648: the spells as the keepers have named them (spells.ts) */
  spells(): Spell[] { return spellsOf(json(this.get("spells"), {})); }
  setSpells(kind: string, c: SpellChange | null) {
    if (!SPELLS.some((x) => x.kind === kind)) throw new HoardError(400, "no such spell");   // DRAFT
    const all: Record<string, SpellChange> = json(this.get("spells"), {});
    if (c) all[kind] = { name: c.name, what: c.what, off: c.off === true }; else delete all[kind];
    this.set("spells", Object.keys(all).length ? JSON.stringify(all) : null);
    return this.spells();
  }
  /** the hub's own secret: its door's tickets and nothing else */
  secret(): string { let s = this.get("secret"); if (!s) { s = randomBytes(24).toString("hex"); this.set("secret", s); } return s; }
  policy(): FullPolicy { const p = this.get("full"); return p === "oldest" ? "oldest" : "manual"; }
  setPolicy(p: unknown) { if (!POLICIES.includes(p as FullPolicy)) throw new HoardError(400, "by hand, or the oldest first"); this.set("full", p as string); }

  // ---- who is asking ----
  /** a paired key as THE HOARD names it (never the key itself) */
  static keyOf(bearer: string) { return `k${sha256(bearer).slice(0, 12)}`; }
  /** C-644: the friendships a person is a party to (aether/friends.ts, handed in by api.ts): what NAMED FRIENDS are checked against */
  friendsOf: (person: string) => string[] = () => [];
  /** the friendships named in a share, kept to those its owner is a party to; none named is refused */
  private namedFriends(v: unknown, who: Who): string[] {
    const own = new Set(this.friendsOf(who.key));
    const named = [...new Set((Array.isArray(v) ? v : String(v ?? "").split(",")).map((x) => String(x).trim()).filter((x) => own.has(x)))].slice(0, 100);
    if (!named.length) throw new HoardError(400, "name at least one of your friends");   // DRAFT
    return named;
  }
  private people(): Record<string, { person: string; name?: string }> { return json(this.get("people"), {}); }
  /** the person a paired key is: itself, or the person a keeper set it together with (one person's phone, tablet and computer) */
  who(bearer: string | null | undefined, phoneName: string | null | undefined, loopback: boolean): Who | null {
    if (bearer && phoneName) {
      const k = Hoard.keyOf(bearer), p = this.people()[k], key = p?.person ?? k;
      return { key, name: p?.name ?? phoneName, friends: this.friendsOf(key) };   // C-644
    }
    return loopback ? { key: "here", name: "this machine" } : null;            // DRAFT
  }
  /** d-Suite 4.1: MANIFOLD's key -- the site's, set by a keeper in THE ENGINE ROOM -- as THE HOARD knows it: it opens
   *  MANIFOLD's files and nothing else (rules.ts sameSide). null: not that key. */
  companyFor(bearer: string | null | undefined): Who | null {
    const k = this.get("manifold.key");
    return bearer && k && Hoard.keyOf(bearer) === k ? { key: MANIFOLD, name: "MANIFOLD", company: true } : null;
  }
  /** a new key for MANIFOLD, shown once; the one before stops opening anything */
  newCompanyKey(): string {
    const key = `mf_${randomBytes(24).toString("base64url")}`;
    this.set("manifold.key", Hoard.keyOf(key));
    return key;
  }
  /** a keeper manages THE HOARD from THE ENGINE ROOM. Until keepers are named, whoever opens THE ENGINE ROOM is one --
   *  the hub has no separate admin sign-in (C-330); once some are named, only they and the hub's own machine */
  keepers(): string[] { return json(this.get("keepers"), []); }
  keeper(who: Who | null): Who | null {
    if (!who || who.company) return null;   // d-Suite 4.1: MANIFOLD's key keeps nothing of the household's
    const k = this.keepers();
    return k.length === 0 || who.key === "here" || k.includes(who.key) ? { ...who, keeper: true } : null;
  }
  setKeepers(keys: unknown) {
    const all = Array.isArray(keys) ? [...new Set(keys.map(String).filter((k) => /^[a-z0-9]{2,40}$/.test(k)))].slice(0, 40) : [];
    this.set("keepers", all.length ? JSON.stringify(all) : null);
  }
  /** set a paired key together with a person (another key's), or apart again; a keeper's to do */
  setPerson(key: string, person: string | null, name?: string) {
    if (!/^k[0-9a-f]{12}$/.test(key)) throw new HoardError(400, "name a paired key");
    const all = this.people();
    if (!person || person === key) delete all[key];
    else { if (!/^k[0-9a-f]{12}$/.test(person)) throw new HoardError(400, "name the person's first key"); all[key] = { person, ...(name ? { name: name.slice(0, 60) } : {}) }; }
    this.set("people", Object.keys(all).length ? JSON.stringify(all) : null);
  }
  /** C-648: a key that was forgotten (a browser signed out of THE HOARD's site, a member taken away) is no one any more:
   *  its line in the people is dropped, so they do not pile up with every sign-out. A person's own first key is kept as
   *  the person others point at, whether or not its own device is still paired. */
  prunePeople() {
    const all = this.people(), paired = new Set((this.store.db.prepare("SELECT token FROM phones").all() as { token: string }[]).map((r) => Hoard.keyOf(r.token)));
    let changed = false;
    for (const k of Object.keys(all)) if (!paired.has(k)) { delete all[k]; changed = true; }
    if (changed) this.set("people", Object.keys(all).length ? JSON.stringify(all) : null);
  }
  /** C-860: the household's people, one each however many keys: by the name a keeper gave them, else their first key's */
  members(): { key: string; name: string }[] {
    const people = this.people(), keys = this.keys();
    return [...new Set(keys.map((k) => k.person))].map((person) => {
      const theirs = keys.filter((k) => k.person === person);
      const given = theirs.map((k) => people[k.key]?.name).find(Boolean);
      return { key: person, name: given ?? (theirs.find((k) => k.key === person) ?? theirs[0]).name };
    });
  }
  /** every paired key, for THE ENGINE ROOM: its name, the person it is, and whether that person keeps THE HOARD */
  keys(): { key: string; name: string; person: string; keeper: boolean }[] {
    const people = this.people(), keepers = this.keepers();
    return (this.store.db.prepare("SELECT token, name FROM phones ORDER BY paired").all() as { token: string; name: string }[]).map((r) => {
      const key = Hoard.keyOf(r.token), person = people[key]?.person ?? key;
      return { key, name: r.name, person, keeper: keepers.includes(person) };
    });
  }

  // ---- the hub's own offer ----
  hereOffer(): { dir: string; bytes: number; kind: OfferKind } | null {
    const o = json<{ dir?: string; bytes?: number; kind?: OfferKind } | null>(this.get("here"), null);
    return o && typeof o.dir === "string" && o.dir && Number(o.bytes) > 0 ? { dir: o.dir, bytes: Number(o.bytes), kind: o.kind === "replica" ? "replica" : "extend" } : null;
  }
  private openHere() {
    const o = this.hereOffer(), was = this.nodes.get(HUB);
    if (!o) {
      // its files move off before the folder is let go -- and C-783: a hub restarted meanwhile still knows where they are
      const leaving = this.get("here.leaving");
      if (was) { was.state = "retiring"; was.offer = 0; }
      else if (leaving) { this.here = new DiskStore(leaving); this.hubNode({ kind: "extend", bytes: 0 }, "retiring"); }
      else this.here = null;
      return;
    }
    this.set("here.leaving", null);
    this.here = new DiskStore(o.dir).ready();
    this.here.sweep();
    this.hubNode(o, "on");
  }
  private hubNode(o: { kind: OfferKind; bytes: number }, state: StoreNode["state"]) {
    const was = this.nodes.get(HUB), here = this.here!;
    this.nodes.set(HUB, { id: HUB, name: "the hub", caps: ["store"], seen: this.now(), holds: 0, history: was?.history ?? [], here: true,
      kind: o.kind, offer: o.bytes, used: here.used(), diskFree: here.diskFree(), doors: [], link: was?.link ?? (linkKind() as Link), up: was?.up ?? null,
      traffic: 0, rests: "", ping: 0, learned: was?.learned ?? json(this.get("hub.learned"), {}), state, secret: this.secret(), owner: "here", added: was?.added ?? this.now() });
  }
  /** a drive or folder of the hub's own, and the most it will share; null takes the offer back (its files move off first) */
  setHere(o: { dir?: unknown; bytes?: unknown; kind?: unknown } | null) {
    if (this.moveOn) throw new HoardError(409, "the hub's files are being moved to another folder: wait, or stop the move first");
    if (!o) { const was = this.hereOffer(); if (was) this.set("here.leaving", was.dir); this.set("here", null); this.openHere(); this.replan(); return; }
    const { dir, bytes, kind } = this.offered(o);
    // an offer being taken back still holds its files in the old folder: `here` says where, not the offer
    if (this.here && this.here.root !== new DiskStore(dir).root && this.hubHolds().length)
      throw new HoardError(409, "the hub's folder still holds files: MOVE IT THERE takes them to the new one, or take the offer back and let the other nodes have them");
    this.set("here", JSON.stringify({ dir, bytes, kind }));
    this.openHere(); this.replan();
  }
  private offered(o: { dir?: unknown; bytes?: unknown; kind?: unknown }): { dir: string; bytes: number; kind: OfferKind } {
    const dir = String(o.dir ?? "").trim(), bytes = Math.floor(Number(o.bytes));
    if (!dir.startsWith("/") || dir.includes("\0")) throw new HoardError(400, "name a folder by its whole path");
    if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new HoardError(400, "there is no such folder on the hub");
    if (!(bytes >= 1024 * 1024)) throw new HoardError(400, "offer at least a megabyte");
    return { dir, bytes, kind: OFFER_KINDS.includes(o.kind as OfferKind) ? (o.kind as OfferKind) : "extend" };
  }
  /** the blobs the hub's own folder holds, or is keeping until another node has them */
  private hubHolds(): string[] { return this.copies().filter((c) => c.node === HUB && c.state !== "drop" && (c.state === "have" || this.here?.has(c.sha))).map((c) => c.sha); }

  // ---- C-660: MOVE IT THERE, the hub's own folder to another drive ----
  /** the move under way, or how the last one ended. Kept in memory only: until the switch the old folder is the offer, so a
   *  hub that restarts mid-move has lost nothing, and moving again takes up where it left off */
  moving: Moving | null = null;
  /** a move is still running, one told to stop too: until it has cleared up after itself no other may start */
  private moveOn = false;
  /** Copy every blob the hub's folder holds to another folder, read each back and check it by its hash, make that folder
   *  the offer, then let go of the old one's copies. Anything that goes wrong leaves the old folder as it was */
  async moveHere(o: { dir?: unknown; bytes?: unknown; kind?: unknown }): Promise<Moving> { return this.startMove(o).done; }
  startMove(o: { dir?: unknown; bytes?: unknown; kind?: unknown }): { done: Promise<Moving> } {
    if (this.moveOn) throw new HoardError(409, this.moving?.state === "stopped" ? "the last move is still stopping: try again in a moment" : "the hub's files are already being moved");
    const from = this.here;
    if (!from) throw new HoardError(409, "the hub offers no folder yet: there is nothing to move");
    const offer = this.offered(o), to = new DiskStore(offer.dir);
    if (!existsSync(from.root)) throw new HoardError(409, "the folder the files are in now cannot be reached");
    to.ready();
    // by what the folders are, never by how they are spelled: one folder has many names (another case, a drive mounted
    // twice, macOS's own /System/Volumes/Data), and moving it onto itself would delete every file
    if (sameFolder(from.root, to.root)) throw new HoardError(400, "that is the folder it is in now");
    if (inside(from.root, to.root) || inside(to.root, from.root)) throw new HoardError(400, "pick a folder that is not inside the other");
    const sizes = new Map(this.blobs().map((x) => [x.sha, x.size]));
    const held = this.hubHolds(), total = held.reduce((s, x) => s + (sizes.get(x) ?? 0), 0);
    if (total > offer.bytes) throw new HoardError(400, "offer at least as much room as the files take");
    const need = held.reduce((s, x) => s + (to.has(x) ? 0 : sizes.get(x) ?? 0), 0);
    if (need + MOVE_KEEP_FREE > to.diskFree()) throw new HoardError(507, "that drive has not enough room free for the files");
    const m: Moving = this.moving = { dir: offer.dir, state: "copying", files: held.length, bytes: total, filesDone: 0, bytesDone: 0, why: "" };
    this.moveOn = true;
    return { done: this.runMove(m, from, to, offer).finally(() => { this.moveOn = false; }) };
  }
  /** stop a move: what it copied is removed, and the old folder is still the offer */
  stopMove() { if (this.moving?.state === "copying") this.moving.state = "stopped"; }
  private async runMove(m: Moving, from: DiskStore, to: DiskStore, offer: { dir: string; bytes: number; kind: OfferKind }): Promise<Moving> {
    // a drive pulled out leaves its mount point's path behind, or none: writing on would quietly fill the hub's own disk
    const device = statSync(offer.dir).dev;
    const present = () => { try { return statSync(offer.dir).dev === device; } catch { return false; } };
    const good = new Set<string>(), copied = new Set<string>();
    let line: string[] = [], held: string[] = [], told = 0;
    try {
      for (;;) {
        // a file that came in while the others were copied is copied too; one removed is not waited for
        if (!line.length) { held = this.hubHolds(); line = held.filter((x) => !good.has(x)); }
        const next = line.shift();
        if (m.state !== "copying") break;
        if (!present()) throw new Error("the new drive is no longer there");
        if (next === undefined) {                  // nothing is awaited between this and the switch
          if (sameFolder(from.root, to.root) || held.some((x) => from.has(x) && to.has(x) && idOf(from.path(x)) === idOf(to.path(x))))
            throw new Error("the new folder is the old one by another name");   // DRAFT
          if (held.some((x) => !to.has(x))) throw new Error("a file copied to the new folder is no longer there");
          const size = held.reduce((s, x) => s + to.size(x), 0);
          if (size > offer.bytes) throw new Error("more came in than the new folder offers: offer more and move again");
          this.set("here", JSON.stringify(offer));
          const keep = new Set(held);
          this.here = null;
          this.openHere();
          for (const x of copied) if (!keep.has(x)) to.remove(x);
          this.replan();
          for (const x of good) if (keep.has(x)) try { from.remove(x); } catch { /* moved all the same: an old copy left behind */ }
          this.tidy(from.root);
          Object.assign(m, { state: "done", files: held.length, filesDone: held.length, bytes: size, bytesDone: size });
          return m;
        }
        if (!from.has(next)) {
          if (this.hubHolds().includes(next)) throw new Error("a file could not be found in the old folder");
          continue;
        }
        if (to.has(next) && (await hashOf(to.path(next))) !== next) to.remove(next);
        if (!to.has(next)) {
          try { await to.put(createReadStream(from.path(next)), { sha: next }); }
          catch (e) { if (!this.hubHolds().includes(next)) continue; throw e; }      // removed while it was being read
          copied.add(next);
          if ((await hashOf(to.path(next))) !== next) { to.remove(next); throw new Error("the new drive did not keep a file whole"); }
        }
        await onDisk(to.path(next));               // on the drive itself, not only in memory, before any original goes
        good.add(next);
        if (line.length && Date.now() - told < 500) continue;
        told = Date.now();
        const now = this.hubHolds(), size = (x: string) => Math.max(0, from.size(x));
        Object.assign(m, { files: now.length, bytes: now.reduce((s, x) => s + size(x), 0),
                           filesDone: now.filter((x) => good.has(x)).length, bytesDone: now.filter((x) => good.has(x)).reduce((s, x) => s + size(x), 0) });
      }
      // stopped
      if (present()) { for (const x of copied) to.remove(x); this.tidy(to.root); }
    } catch (e) {
      m.state = "failed"; m.why = (e as Error).message;
    }
    return m;
  }
  /** let go of a store's own folder, where nothing is left in it */
  private tidy(root: string) {
    try {
      for (const d of readdirSync(root)) if (/^[0-9a-f]{2}$/.test(d)) { try { rmdirSync(join(root, d)); } catch { /* not empty */ } }
      rmdirSync(root);
    } catch { /* not empty, or not there */ }
  }
  /** the drives and folders the hub could offer: where a drive is mounted, and beside its own database */
  volumes(): { path: string; free: number; total: number }[] {
    const seen = new Set<string>(), out: { path: string; free: number; total: number }[] = [];
    const add = (p: string) => {
      if (seen.has(p) || !existsSync(p)) return;
      try { if (!statSync(p).isDirectory() || realpathSync(p) === "/") return; const s = statfsSync(p); seen.add(p); out.push({ path: p, free: Number(s.bavail) * Number(s.bsize), total: Number(s.blocks) * Number(s.bsize) }); } catch { /* unreadable */ }
    };
    for (const base of ["/Volumes", "/media", "/mnt", "/run/media"]) {
      let names: string[] = [];
      try { names = readdirSync(base); } catch { continue; }
      for (const n of names) {
        if (n.startsWith(".")) continue;
        const p = join(base, n); add(p);
        if (base !== "/Volumes") { try { for (const m of readdirSync(p)) if (!m.startsWith(".")) add(join(p, m)); } catch { /* not a folder */ } }
      }
    }
    add(join(this.stage.root, ".."));
    return out;
  }

  // ---- the ledger ----
  private rowOf(r: any): Row {
    return { id: r.id, sha: r.sha, size: r.size, name: r.name, mime: r.mime, owner: r.owner, ownerName: r.owner_name, added: r.added, share: r.share,
             friend: r.friend ?? null, link: r.link ?? null, until: r.until ?? null, once: !!r.once, taken: r.taken ?? null, protected: !!r.protected,
             how: r.how === "move" ? "move" : "copy", kind: r.kind, of: r.of ?? null, meta: json(r.meta, {}),
             place: r.place === "household" ? "household" : r.place === MANIFOLD ? MANIFOLD : "own", friends: json<string[]>(r.friends, []),
             sharedAt: r.shared_at ?? null, opensAt: r.opens_at ?? null,
             gone: r.gone ?? null, goneWhy: r.gone_why === "deleted" || r.gone_why === "replaced" ? r.gone_why : null, goneFor: r.gone_for ?? null, goneBy: r.gone_by ?? null };
  }
  /** the files in the lists (C-679: never one recently deleted, nor an earlier version) */
  private rows(): Row[] { return (this.store.db.prepare("SELECT * FROM hoard_files WHERE gone IS NULL ORDER BY added DESC, id").all() as any[]).map((r) => this.rowOf(r)); }
  /** every row, those that have left the lists too: what the bytes are kept for */
  private allRows(): Row[] { return (this.store.db.prepare("SELECT * FROM hoard_files ORDER BY added DESC, id").all() as any[]).map((r) => this.rowOf(r)); }
  private row(id: string): Row | null { const r = this.store.db.prepare("SELECT * FROM hoard_files WHERE id = ? AND gone IS NULL").get(String(id)); return r ? this.rowOf(r) : null; }
  private goneRow(id: string): Row | null { const r = this.store.db.prepare("SELECT * FROM hoard_files WHERE id = ? AND gone IS NOT NULL").get(String(id)); return r ? this.rowOf(r) : null; }
  private blobs(): Blob[] { return this.store.db.prepare("SELECT sha, MAX(size) AS size FROM hoard_files GROUP BY sha").all() as Blob[]; }
  copies(): Copy[] { return this.store.db.prepare("SELECT sha, node, state FROM hoard_copies").all() as Copy[]; }
  private setCopy(sha: string, node: string, state: Copy["state"] | null) {
    if (state === null) this.store.db.prepare("DELETE FROM hoard_copies WHERE sha = ? AND node = ?").run(sha, node);
    else this.store.db.prepare("INSERT INTO hoard_copies (sha, node, state, at) VALUES (?, ?, ?, ?) ON CONFLICT (sha, node) DO UPDATE SET state = excluded.state, at = excluded.at")
      .run(sha, node, state, this.now());
  }
  private holders(): Holder[] { return [...this.nodes.values()].map((n) => ({ id: n.id, kind: n.kind, offer: n.offer, state: n.state, fresh: this.nodes.fresh(n) })); }
  capacity() { return capacityOf(this.holders()); }
  used() { return this.blobs().reduce((s, b) => s + b.size, 0); }
  /** what a caller is shown of a file: never its link's hash; how it is shared NOW */
  shown(f: Row, who: Who | null) {
    const now = this.now(), { link, gone, goneWhy, goneFor, goneBy, sharedAt, ...rest } = f;
    void link; void gone; void goneWhy; void goneFor; void goneBy; void sharedAt;
    if (!who || who.key !== f.owner) rest.friends = [];            // C-644: who else it is shared with is its owner's to know
    return { ...rest, shareNow: shareNow(f, now), ended: f.share !== "me" && shareEnded(f, now), mine: !!who && who.key === f.owner, sealed: sealed(f, now) };
  }
  /** C-677: a shut capsule as one it is shared with sees it -- its name, who it is from, and the day it opens; nothing of
   *  what is in it (not its size, its kind of content or its hash) */
  capsule(f: Row) {
    return { id: f.id, name: f.name, ownerName: f.ownerName, opensAt: f.opensAt!, added: f.added, kind: f.kind, place: f.place ?? "own", share: f.share,
             shareNow: f.share, sealed: true, mine: false, sha: "", size: 0, mime: "", owner: "", friend: null, until: null, once: false, taken: null,
             protected: false, how: "copy" as const, of: null, meta: {} as Record<string, unknown>, friends: [] as string[], ended: false };
  }
  /** what a caller is shown of a file they may know of: the file, or a shut capsule */
  shownTo(f: Row, who: Who) { return f.owner !== who.key && sealed(f, this.now()) ? this.capsule(f) : this.shown(f, who); }

  /** Where everything should be, made so: the plan's changes kept, the hub's own part of them done at once */
  replan() {
    const blobs = this.blobs();
    for (const c of plan(blobs, this.holders(), this.copies())) this.setCopy(c.sha, c.node, c.state);
    const known = new Set(blobs.map((b) => b.sha));
    for (const c of this.copies()) {
      const n = this.nodes.get(c.node);
      if (!n) { this.setCopy(c.sha, c.node, null); continue; }                 // a node that was forgotten
      if (c.node !== HUB) continue;
      if (c.state === "want" && this.here && this.stage.has(c.sha)) { this.here.adopt(this.stage.path(c.sha), c.sha); this.setCopy(c.sha, HUB, "have"); }
      else if (c.state === "want" && this.here?.has(c.sha)) this.setCopy(c.sha, HUB, "have");
      else if (c.state === "drop") { this.here?.remove(c.sha); this.setCopy(c.sha, HUB, null); }
    }
    // the stage lets go of a blob no file names, and of one some node now holds (the others fetch it from that node)
    const copies = this.copies();
    for (const b of this.stage.list())
      if (!known.has(b.sha) || copies.some((c) => c.sha === b.sha && c.state === "have")) this.stage.remove(b.sha);
    const hub = this.nodes.get(HUB);
    if (hub && this.here) { hub.used = this.here.used(); hub.diskFree = this.here.diskFree(); }
    if (hub && hub.state === "retiring" && !this.copies().some((c) => c.node === HUB)) { this.nodes.delete(HUB); this.here = null; this.set("here.leaving", null); }
    if (this.here && this.copies().some((c) => c.node === HUB && c.state === "want")) void this.fillHere();
  }
  private filling = false;
  /** The hub's own folder was given a blob the hub does not hold (a node took its offer back, or the hub's offer is new):
   *  fetched from a node that holds it, as any node fetches what it is asked to keep. Tried again at the next change */
  async fillHere(): Promise<void> {
    if (this.filling || !this.here) return;
    this.filling = true;
    try {
      let got = 0;
      for (const c of this.copies().filter((x) => x.node === HUB && x.state === "want")) {
        if (this.find(c.sha)) { got++; continue; }
        try { await this.bring(c.sha, this.stage.root); got++; } catch { /* no holder can be reached now */ }
      }
      this.filling = false;
      if (got) this.replan();
    } finally { this.filling = false; }
  }

  // ---- a file comes in ----
  /** the room a new file has: what is free, and with OLDEST FIRST what cleaning up would free */
  room(): { free: number; reclaim: number } {
    const free = Math.max(0, this.capacity() - this.used());
    const reclaim = this.policy() === "oldest" ? this.rows().filter((f) => !f.protected).reduce((s, f) => s + f.size, 0) : 0;
    return { free, reclaim };
  }
  async take(body: Readable, ask: Ask, who: Who, o: { replace?: boolean } = {}): Promise<{ file: ReturnType<Hoard["shown"]>; link?: string; md5: string; same?: boolean }> {
    if (!who.key) throw new HoardError(403, "only the household puts files in THE HOARD");
    if (this.capacity() <= 0) throw new HoardError(507, "THE HOARD has no room yet: no drive or computer offers any (THE ENGINE ROOM, THE HOARD)");
    const { free, reclaim } = this.room();
    const said = Number(ask.size);
    if (Number.isFinite(said) && said > free + reclaim) throw new HoardError(507, "THE HOARD is full: there is not that much room");
    const stageRoom = Math.max(0, this.stage.diskFree() - STAGE_KEEP_FREE);
    const sha = typeof ask.sha === "string" && HASH.test(ask.sha) ? ask.sha : null;
    const put = await this.stage.put(body, { sha, most: Math.min(free + reclaim, stageRoom) });
    const known = this.blobs().some((b) => b.sha === put.sha);
    if (!known) {
      const { go, why } = this.makeRoom(put.size);
      if (go === null || (go.length && this.policy() !== "oldest")) {
        this.stage.remove(put.sha);
        throw new HoardError(507, why === "whole" ? "no one drive of THE HOARD has room for a file that large: a file is kept whole on one of them"   // DRAFT
                                                  : "THE HOARD is full: there is not that much room");
      }
      const rows = this.allRows();
      for (const id of go) this.store.db.prepare("DELETE FROM hoard_files WHERE id = ?").run(id);
      this.cleaned = [...go.map((id) => { const f = rows.find((r) => r.id === id)!; return { id, name: f.name, ownerName: f.ownerName, size: f.size, at: this.now(), for: cleanName(ask.name) }; }),
                      ...this.cleaned].slice(0, 100);
    }
    const r = this.add({ ...ask, sha: put.sha, size: put.size }, who, { replace: o.replace !== false });
    return { ...r, md5: put.md5 };
  }
  /** what OLDEST FIRST removed to make room, the latest first (kept while the hub runs) */
  cleaned: { id: string; name: string; ownerName: string; size: number; at: number; for: string }[] = [];
  /** What would have to go for `size` more bytes to be kept: nothing ([]), the oldest unprotected files in turn, or it
   *  cannot be done (null). A file is kept WHOLE on one EXTEND node, so room in the whole of THE HOARD is not enough:
   *  one node must have it ("whole"), as well as the whole having it ("full"). */
  makeRoom(size: number): { go: string[] | null; why: "" | "full" | "whole" } {
    const rows = this.allRows(), copies = this.copies().filter((c) => c.state !== "drop");
    const extend = [...this.nodes.values()].filter((n) => n.kind === "extend" && n.state === "on");
    const cap = this.capacity(), gone = new Set<string>();
    const state = () => {
      const left = new Map<string, number>();
      for (const f of rows) if (!gone.has(f.id)) left.set(f.sha, f.size);
      const used = [...left.values()].reduce((a, b) => a + b, 0);
      const room = Math.max(0, ...extend.map((n) => n.offer - copies.filter((c) => c.node === n.id && left.has(c.sha)).reduce((a, c) => a + (left.get(c.sha) ?? 0), 0)));
      return { full: cap - used < size, whole: room < size };
    };
    // C-679: what was removed or replaced goes first (its bytes are only kept in case), then the oldest unprotected file
    const queue = [...rows.filter((f) => f.gone !== null).sort((a, b) => a.gone! - b.gone! || a.id.localeCompare(b.id)),
                   ...rows.filter((f) => f.gone === null && !f.protected).sort((a, b) => a.added - b.added || a.id.localeCompare(b.id))];
    let why: "" | "full" | "whole" = "";
    for (;;) {
      const s = state();
      if (!s.full && !s.whole) return { go: [...gone], why };
      why ||= s.full ? "full" : "whole";
      const next = queue.shift();
      if (!next) return { go: null, why };
      gone.add(next.id);
    }
  }
  /** a file's row for bytes THE HOARD already has in hand (take() staged them; a making wrote them there) */
  add(ask: Ask & { sha: string; size: number }, who: Who, o: { replace?: boolean } = {}): { file: ReturnType<Hoard["shown"]>; link?: string; same?: boolean } {
    const now = this.now(), name = cleanName(ask.name);
    // d-Suite 4.1: what MANIFOLD's key puts in is MANIFOLD's, kept to itself here (the site says who opens it); nobody else's can be
    const place: Place = who.company ? MANIFOLD : ask.place === "household" ? "household" : "own";
    // C-679: a file put in again under the same name, in the same hoard, by the same person, REPLACES it -- the one before
    // becomes an EARLIER VERSION, kept KEEP_GONE_MS to be restored. The very same bytes again replace nothing.
    const before = o.replace && (ask.kind === undefined || ask.kind === "file") && !ask.of
      ? this.rows().filter((f) => f.owner === who.key && f.place === place && f.name === name && f.kind === "file" && !f.of) : [];
    const same = before.find((f) => f.sha === ask.sha);
    if (same) return { file: this.shown(same, who), same: true };
    const share: Share = place === "household" ? "household" : place === MANIFOLD ? "me" : SHARES.includes(ask.share as Share) ? (ask.share as Share) : "me";
    // C-677: a capsule opens on its day; a limited time is counted from then
    const opens = share === "me" ? null : opensOf(ask.opens, now);
    if (typeof opens === "string") throw new HoardError(400, opens);
    const { until, once } = share === "me" ? { until: null, once: false } : lastingOf({ minutes: ask.minutes as number, once: ask.once === true || ask.once === "1" }, opens ?? now);
    const token = share === "friend" ? randomBytes(18).toString("base64url") : null;
    const id = randomBytes(8).toString("hex");
    const friends = share === "friends" ? this.namedFriends(ask.friends, who) : [];   // C-644
    const kind: Kind = KINDS.includes(ask.kind as Kind) ? (ask.kind as Kind) : "file";
    const meta = ask.meta && typeof ask.meta === "object" ? JSON.stringify(ask.meta).slice(0, 8000) : "{}";
    this.store.db.prepare(`INSERT INTO hoard_files (id, sha, size, name, mime, owner, owner_name, added, share, friend, link, until, once, taken, protected, how, kind, of, meta, place, friends)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, ask.sha, ask.size, name, mimeOf(name, ask.mime), who.key, who.name.slice(0, 60), now, share,
           share === "friend" ? String(ask.friend ?? "").trim().slice(0, 60) || "a friend" : null, token ? sha256(token) : null, until, once ? 1 : 0,
           ask.protected === true ? 1 : 0, ask.how === "move" ? "move" : "copy", kind, typeof ask.of === "string" ? ask.of.slice(0, 40) : null, meta, place, JSON.stringify(friends));
    if (place === "household" || share !== "me") this.store.db.prepare("UPDATE hoard_files SET shared_at = ?, opens_at = ? WHERE id = ?").run(now, opens, id);   // C-680, C-677
    for (const b of before) {                         // C-679: the one before is an earlier version of this one now, and so are its own
      this.store.db.prepare("UPDATE hoard_files SET gone_for = ? WHERE gone_why = 'replaced' AND gone_for = ?").run(id, b.id);
      this.store.db.prepare("UPDATE hoard_files SET gone = ?, gone_why = 'replaced', gone_for = ?, gone_by = ? WHERE id = ?").run(now, id, who.key, b.id);
    }
    this.replan();
    return { file: this.shown(this.row(id)!, who), ...(token ? { link: `/hoard/s/${token}` } : {}) };
  }

  // ---- reading the ledger ----
  /** the files a caller may read; a keeper, in THE ENGINE ROOM, sees that every file is there */
  list(who: Who, scope: Scope = "all") {
    const now = this.now();
    const inScope = (f: Row) => scope === "all" || (scope === "household" ? f.place === "household"
      : f.place !== "household" && (scope === "mine") === (f.owner === who.key));            // C-639: your own, the household's, shared with you
    return this.rows().filter((f) => (who.keeper ? canSee(f, who, now) : canKnow(f, who, now))).filter(inScope)   // C-677: a shut capsule is listed, shut
      .map((f) => (who.keeper ? this.managed(f, who) : this.shownTo(f, who)));
  }
  /** C-600: what a keeper is shown of a file -- enough to manage it (its name, owner, size, share, PROTECTED). What the
   *  file holds is not theirs unless they may read it: what a making learned of it (a picture described, a recording
   *  heard, how a text opens, a question and its answer) and its hash are left out. Seeing is not reading */
  managed(f: Row, who: Who) {
    const shown = this.shown(f, who);
    return canRead(f, who, this.now()) ? shown : { ...shown, meta: {} as Record<string, unknown>, sha: "" };
  }
  /** C-639: a file COPIED or MOVED between a member's own hoard and the household's. A copy is a new row over the same
   *  bytes (a blob is kept once); a move is the one row changing hoards. From the household's it becomes the taker's own,
   *  kept to themselves until they share it; into the household's it is every member's. */
  carry(id: string, to: unknown, how: unknown, who: Who): { file: ReturnType<Hoard["shown"]> } {
    if (!PLACES.includes(to as Place)) throw new HoardError(400, "your own hoard, or the household's");   // DRAFT
    const f = this.row(id);
    if (!f) throw new HoardError(404, "no such file");
    const place = to as Place;
    if (!canRead(f, who, this.now()) || !canCarry(f, who, place))
      throw new HoardError(403, place === "household" ? "only its owner puts their file in the household's hoard" : "only a file in the household's hoard is taken into your own");   // DRAFT
    if (how === "move") {
      if (place === "household") this.store.db.prepare("UPDATE hoard_files SET place = 'household', share = 'household', friend = NULL, link = NULL, until = NULL, once = 0, taken = NULL, shared_at = ? WHERE id = ?").run(this.now(), f.id);   // C-680
      else this.store.db.prepare("UPDATE hoard_files SET place = 'own', owner = ?, owner_name = ?, share = 'me', friend = NULL, link = NULL, until = NULL, once = 0, taken = NULL WHERE id = ?")
        .run(who.key, who.name.slice(0, 60), f.id);
      return { file: this.shown(this.row(f.id)!, who) };
    }
    if (how !== "copy") throw new HoardError(400, "copy it, or move it");   // DRAFT
    return this.add({ name: f.name, mime: f.mime, sha: f.sha, size: f.size, kind: f.kind, of: f.of, meta: f.meta, place, how: "copy" }, who);
  }
  /** C-648: the hub's own door for a file, for the gallery to show it in place -- a ticket, as sources() gives, or null
   *  where the hub cannot hand it over now. Never for a once-only file to anyone but its owner: showing it would end it */
  hubDoor(id: string, who: Who): string | null {
    const f = this.file(id, who), now = this.now();
    if (f.once && who.key !== f.owner) return null;
    if (!this.find(f.sha) && !this.holding(f.sha).some((n) => n.ping !== null)) return null;
    return doorPath(this.secret(), f.sha, now, { seconds: TICKET_S, name: f.name, mime: f.mime });
  }
  /** one file, if the caller may read it (403), or it is not there (404) */
  file(id: string, who: Who): Row {
    const f = this.row(id);
    if (!f) throw new HoardError(404, "no such file");
    if (!canRead(f, who, this.now())) {
      if (sealed(f, this.now()) && canKnow(f, who, this.now())) throw new HoardError(403, `it is a time capsule: it opens ${new Date(f.opensAt!).toISOString().slice(0, 10)}`);   // DRAFT
      throw new HoardError(403, who.link ? "that link no longer opens this" : "that file is not shared with you");   // DRAFT
    }
    return f;
  }
  /** C-677: one file as a caller may know of it -- the file, or a shut capsule */
  peek(id: string, who: Who) {
    const f = this.row(id);
    if (f && sealed(f, this.now()) && f.owner !== who.key && canKnow(f, who, this.now())) return this.capsule(f);
    return this.shown(this.file(id, who), who);
  }
  /** a friend's link: the file it opens, and who the holder is to THE HOARD. C-677: a shut capsule's link says when it opens */
  byLink(token: string): { file: Row; who: Who } {
    const link = sha256(String(token));
    const r = this.store.db.prepare("SELECT * FROM hoard_files WHERE link = ? AND gone IS NULL").get(link);
    if (!r) throw new HoardError(404, "that link opens nothing");
    const f = this.rowOf(r), who: Who = { key: "", name: f.friend ?? "a friend", link };
    if (!canKnow(f, who, this.now())) throw new HoardError(403, "that link no longer opens this");   // DRAFT
    return { file: f, who };
  }
  remove(id: string, who: Who) {
    const f = this.row(id);
    if (!f) throw new HoardError(404, "no such file");
    if (!canRemove(f, who)) throw new HoardError(403, "only the one who put a file here removes it");   // DRAFT
    // C-679: it goes to RECENTLY DELETED, its bytes kept KEEP_GONE_MS, until it is restored or deleted now
    this.store.db.prepare("UPDATE hoard_files SET gone = ?, gone_why = 'deleted', gone_for = NULL, gone_by = ? WHERE id = ?").run(this.now(), who.key, f.id);
    return f;
  }

  // ---- C-678: a phone backing itself up, into its owner's own hoard ----
  /** which of these hashes the caller already holds in their own hoard (a file listed, or waiting in RECENTLY DELETED):
   *  what a phone need not send again */
  haveOf(who: Who, shas: unknown): string[] {
    const want = (Array.isArray(shas) ? shas : []).map(String).filter((x) => HASH.test(x)).slice(0, 2000);
    if (!who.key || !want.length) return [];
    const mine = new Set((this.store.db.prepare("SELECT sha FROM hoard_files WHERE owner = ? AND place = 'own'").all(who.key) as { sha: string }[]).map((r) => r.sha));
    return want.filter((x) => mine.has(x));
  }
  /** a photo (or any file) a phone backs up: into the uploader's own hoard, kept to themselves, a COPY. The same bytes
   *  already in their own hoard are not kept twice -- said beforehand by its hash, or found once it has arrived */
  async backup(body: Readable, ask: Ask & { taken?: unknown }, who: Who): Promise<{ file: ReturnType<Hoard["shown"]>; same: boolean }> {
    if (!who.key || who.key === "here" || who.link) throw new HoardError(403, "a phone backs itself up into its own person's hoard");   // DRAFT
    // before: one listed or in RECENTLY DELETED (a photo removed on purpose is not sent back); after: one listed
    const ownWith = (sha: string, not = "", listed = false) => (this.store.db.prepare(`SELECT * FROM hoard_files WHERE owner = ? AND place = 'own' AND sha = ? AND id != ?${listed ? " AND gone IS NULL" : ""} ORDER BY gone IS NOT NULL, added LIMIT 1`)
      .get(who.key, sha, not) as any) ?? null;
    const said = typeof ask.sha === "string" && HASH.test(ask.sha) ? ask.sha : null;
    const had = said ? ownWith(said) : null;
    if (had) { body.resume(); return { file: this.shown(this.rowOf(had), who), same: true }; }
    const taken = Number(ask.taken);
    const meta = { backup: true, ...(Number.isFinite(taken) && taken > 0 ? { taken: Math.floor(taken) } : {}) };
    const r = await this.take(body, { name: ask.name, mime: ask.mime, sha: said ?? undefined, size: ask.size, place: "own", share: "me", how: "copy", meta }, who, { replace: false });
    const dup = ownWith(r.file.sha, r.file.id, true);
    if (dup) { this.store.db.prepare("DELETE FROM hoard_files WHERE id = ?").run(r.file.id); this.replan(); return { file: this.shown(this.rowOf(dup), who), same: true }; }
    return { file: r.file, same: false };
  }

  // ---- C-680: ROOM and LATELY ----
  /** the hub's own disk, as api.ts reads it (only api.ts asks the machine): free and whole, in bytes, or null */
  hubDisk: () => { free: number; total: number } | null = () => null;
  /** ROOM: how much THE HOARD holds and has free, how much each member's own hoard and the household's take (a blob two
   *  of one person's files share is counted once), what RECENTLY DELETED still keeps, and the hub's own disk. Names only,
   *  never a key */
  roomOf(who: Who) {
    const rows = this.allRows(), cap = this.capacity(), used = this.used();
    const sum = (fs: Row[]) => [...new Map(fs.map((f) => [f.sha, f.size])).values()].reduce((a, b) => a + b, 0);
    const owners = new Map<string, Row[]>();
    for (const f of rows) if (f.place !== "household") owners.set(f.owner, [...(owners.get(f.owner) ?? []), f]);
    const members = [...owners].map(([key, fs]) => {
      const live = fs.filter((f) => f.gone === null);
      return { name: [...fs].sort((a, b) => b.added - a.added)[0].ownerName, bytes: sum(live), files: live.length, kept: sum(fs.filter((f) => f.gone !== null)), mine: key === who.key };
    }).sort((a, b) => Number(b.mine) - Number(a.mine) || b.bytes - a.bytes || a.name.localeCompare(b.name));
    const house = rows.filter((f) => f.place === "household");
    return { capacity: cap, used, free: Math.max(0, cap - used), kept: sum(rows.filter((f) => f.gone !== null)), hub: this.hubDisk(),
             household: { bytes: sum(house.filter((f) => f.gone === null)), files: house.filter((f) => f.gone === null).length }, members };
  }
  /** LATELY: what was put in, made or shared where someone besides its owner may open it -- the household's hoard, a
   *  share -- the latest first, each only to those who may read it. Never who opened or read what. */
  lately(who: Who, most = 50) {
    const now = this.now(), out: { at: number; what: "added" | "made" | "shared"; id: string; name: string; by: string; mine: boolean; place: Place; share: Share; mime: string }[] = [];
    for (const f of this.rows()) {
      if (!canKnow(f, who, now) || (f.place !== "household" && shareNow(f, now) === "me")) continue;   // C-677: a capsule's name is news   // kept to its owner: not news to anyone
      const e = { id: f.id, name: f.name, by: f.ownerName, mine: f.owner === who.key, place: f.place ?? "own", share: shareNow(f, now), mime: f.mime };
      out.push({ at: f.added, what: f.kind === "file" ? "added" : "made", ...e });
      if (f.sharedAt !== null && f.sharedAt > f.added) out.push({ at: f.sharedAt, what: "shared", ...e });
    }
    return out.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, Math.max(1, Math.min(200, Math.floor(most) || 50)));
  }

  // ---- C-679: RECENTLY DELETED and EARLIER VERSIONS ----
  /** what a row that has left the lists is shown as: its name, size and kind, when it went and when it is let go */
  private goneShown(f: Row) {
    return { id: f.id, name: f.name, size: f.size, mime: f.mime, kind: f.kind, place: f.place, added: f.added, ownerName: f.ownerName,
             gone: f.gone!, purgeAt: f.gone! + KEEP_GONE_MS, versions: f.goneWhy === "deleted" ? this.versionRows(f.id).length : 0 };
  }
  private versionRows(id: string): Row[] {
    return (this.store.db.prepare("SELECT * FROM hoard_files WHERE gone_why = 'replaced' AND gone_for = ? ORDER BY added DESC, id").all(String(id)) as any[]).map((r) => this.rowOf(r));
  }
  /** may this caller bring back, or delete now, a file that was removed: its owner, the one who removed it, a keeper */
  private mayUndo(f: Row, who: Who) { return !!who.key && sameSide(f, who) && (f.owner === who.key || f.goneBy === who.key || who.keeper === true); }
  /** RECENTLY DELETED: the caller's own files that were removed (or that they removed), the latest first */
  deleted(who: Who) {
    this.sweep();
    return (this.store.db.prepare("SELECT * FROM hoard_files WHERE gone_why = 'deleted' ORDER BY gone DESC, id").all() as any[])
      .map((r) => this.rowOf(r)).filter((f) => !!who.key && (f.owner === who.key || f.goneBy === who.key)).map((f) => this.goneShown(f));
  }
  /** a removed file brought back, with its earlier versions, as it was */
  restore(id: string, who: Who) {
    const f = this.goneRow(id);
    if (!f || f.goneWhy !== "deleted") throw new HoardError(404, "it is not in RECENTLY DELETED");   // DRAFT
    if (!this.mayUndo(f, who)) throw new HoardError(403, "only its owner, or the one who removed it, brings it back");   // DRAFT
    this.store.db.prepare("UPDATE hoard_files SET gone = NULL, gone_why = NULL, gone_for = NULL, gone_by = NULL WHERE id = ?").run(f.id);
    return { file: this.shown(this.row(f.id)!, who) };
  }
  /** deleted now, and not kept: a removed file with its earlier versions, or one earlier version alone */
  purge(id: string, who: Who): { ids: string[] } {
    const f = this.goneRow(id);
    if (!f) throw new HoardError(404, "it is not in RECENTLY DELETED");   // DRAFT
    if (f.goneWhy === "replaced") {
      const cur = this.row(f.goneFor ?? "");
      if (!(cur ? canChange(cur, who) : this.mayUndo(f, who))) throw new HoardError(403, "only its owner deletes an earlier version");   // DRAFT
    } else if (!this.mayUndo(f, who)) throw new HoardError(403, "only its owner, or the one who removed it, deletes it now");   // DRAFT
    const ids = [f.id, ...(f.goneWhy === "deleted" ? this.versionRows(f.id).map((v) => v.id) : [])];
    for (const x of ids) this.store.db.prepare("DELETE FROM hoard_files WHERE id = ?").run(x);
    this.replan();
    return { ids };
  }
  /** EARLIER VERSIONS of a file the caller may read: what it was before each time it was put in again */
  versions(id: string, who: Who) {
    const f = this.file(id, who);
    return this.versionRows(f.id).map((v) => ({ ...this.goneShown(v), mine: f.owner === who.key }));
  }
  /** an earlier version made the file again (its owner's): the file keeps its id, its share and its name; what it was
   *  until now becomes the newest earlier version */
  restoreVersion(id: string, vid: string, who: Who) {
    const f = this.row(id), v = this.goneRow(vid);
    if (!f) throw new HoardError(404, "no such file");
    if (!v || v.goneWhy !== "replaced" || v.goneFor !== f.id) throw new HoardError(404, "that is not an earlier version of it");   // DRAFT
    if (!canChange(f, who)) throw new HoardError(403, "only its owner brings back an earlier version");   // DRAFT
    const now = this.now();
    this.store.together(() => {
      const swap = this.store.db.prepare("UPDATE hoard_files SET sha = ?, size = ?, mime = ?, meta = ?, added = ?, how = ? WHERE id = ?");
      swap.run(v.sha, v.size, v.mime, JSON.stringify(v.meta), v.added, v.how, f.id);
      swap.run(f.sha, f.size, f.mime, JSON.stringify(f.meta), f.added, f.how, v.id);
      this.store.db.prepare("UPDATE hoard_files SET gone = ?, gone_by = ? WHERE id = ?").run(now, who.key, v.id);
    });
    return { file: this.shown(this.row(f.id)!, who) };
  }
  /** THE SWEEP: what was removed or replaced more than KEEP_GONE_MS ago is let go, bytes and all. How many went */
  sweep(): number {
    const r = this.store.db.prepare("DELETE FROM hoard_files WHERE gone IS NOT NULL AND gone <= ?").run(this.now() - KEEP_GONE_MS);
    const n = Number(r.changes ?? 0);
    if (n) this.replan();
    return n;
  }
  /** its share, its name: the owner's. PROTECTED: the owner's, or a keeper's */
  change(id: string, b: Ask, who: Who): { file: ReturnType<Hoard["shown"]>; link?: string } {
    const f = this.row(id);
    if (!f) throw new HoardError(404, "no such file");
    let link: string | undefined;
    if (b.protected !== undefined) {
      if (!canProtect(f, who)) throw new HoardError(403, "only its owner or a keeper protects a file");   // DRAFT
      this.store.db.prepare("UPDATE hoard_files SET protected = ? WHERE id = ?").run(b.protected === true ? 1 : 0, f.id);
    }
    if (b.name !== undefined || b.share !== undefined || b.how !== undefined) {
      if (!canChange(f, who)) throw new HoardError(403, "only the one who put a file here changes it");   // DRAFT
      // C-576: how it came is put right once the device has checked -- a MOVE whose local copy was kept after all is a COPY
      if (b.how === "copy" || b.how === "move") this.store.db.prepare("UPDATE hoard_files SET how = ? WHERE id = ?").run(b.how, f.id);
      if (b.name !== undefined) this.store.db.prepare("UPDATE hoard_files SET name = ? WHERE id = ?").run(cleanName(b.name), f.id);
      if (b.share !== undefined && f.place === "household") throw new HoardError(409, "a file in the household's hoard is the household's: take it into your own to share it otherwise");   // DRAFT
      if (b.share !== undefined) {
        if (!SHARES.includes(b.share as Share)) throw new HoardError(400, "yourself, the household, a friend's link or your friends");   // DRAFT
        const share = b.share as Share, now = this.now();
        const opens = share === "me" ? null : opensOf(b.opens, now);   // C-677: said again with every share; none, it opens now
        if (typeof opens === "string") throw new HoardError(400, opens);
        this.store.db.prepare("UPDATE hoard_files SET opens_at = ? WHERE id = ?").run(opens, f.id);
        const { until, once } = share === "me" ? { until: null, once: false } : lastingOf({ minutes: b.minutes as number, once: b.once === true }, opens ?? now);
        const token = share === "friend" ? randomBytes(18).toString("base64url") : null;
        const friends = share === "friends" ? this.namedFriends(b.friends, who) : [];   // C-644
        this.store.db.prepare("UPDATE hoard_files SET share = ?, friend = ?, link = ?, until = ?, once = ?, taken = NULL, friends = ?, shared_at = ? WHERE id = ?")
          .run(share, share === "friend" ? String(b.friend ?? "").trim().slice(0, 60) || "a friend" : null, token ? sha256(token) : null, until, once ? 1 : 0, JSON.stringify(friends),
               share === "me" ? f.sharedAt : now, f.id);   // C-680: when it was shared, for LATELY
        if (token) link = `/hoard/s/${token}`;
      }
    }
    return { file: this.managed(this.row(id)!, who), ...(link ? { link } : {}) };   // C-600: a keeper who PROTECTED another's file is not handed what it holds
  }
  /** a download by someone other than its owner finished whole: a once-only share ends here */
  delivered(id: string, who: Who): boolean {
    const f = this.row(id);
    if (!f || !endsShare(f, who, this.now())) return false;
    this.store.db.prepare("UPDATE hoard_files SET taken = ? WHERE id = ? AND taken IS NULL").run(this.now(), f.id);
    return true;
  }
  /** a once-only file: is its share still to be had */
  onceOpen(id: string): boolean { const f = this.row(id); return !!f && f.once && !shareEnded(f, this.now()); }
  /** make room by hand, or see what OLDEST FIRST would remove for `need` bytes (a keeper's) */
  cleanUp(need: number, o: { dry?: boolean } = {}): { ids: string[]; freed: number } | null {
    // C-679: what was removed or replaced is counted the oldest of all, so it goes first
    const rows = this.allRows().map((f) => (f.gone !== null ? { ...f, added: f.gone - 1e15, protected: false } : f)), free = Math.max(0, this.capacity() - this.used());
    const go = cleanUpFor(rows, free, free + Math.max(0, need));
    if (!go) return null;
    const before = this.used();
    if (!o.dry) { for (const id of go) this.store.db.prepare("DELETE FROM hoard_files WHERE id = ?").run(id); this.replan(); }
    const freed = o.dry ? [...new Set(go.map((id) => rows.find((r) => r.id === id)!))].reduce((s, f) => s + f.size, 0) : before - this.used();
    return { ids: go, freed };
  }

  // ---- THE BEAT: a node says it is here ----
  /** A node is known by its own paired key, whatever it says its id or name is -- as THE MESH knows a phone (C-360).
   *  So no key can speak for another's node, and a computer that is renamed is still the node it was. */
  static nodeIdOf(key: string) { return `n${key.replace(/^k/, "")}`; }
  beat(b: Beat, owner: string): BeatReply {
    if (!/^k[0-9a-f]{12}$/.test(owner)) throw new HoardError(403, "a node of THE HOARD needs a paired key");
    const id = Hoard.nodeIdOf(owner);
    const was = this.nodes.get(id);
    const offer = b.offer && OFFER_KINDS.includes(b.offer.kind) && Number(b.offer.bytes) > 0 ? { kind: b.offer.kind, bytes: Math.floor(Number(b.offer.bytes)) } : null;
    if (!was && !offer) return {};
    const before = was ? `${was.kind}/${was.offer}/${was.state}` : "";
    const n = this.nodes.hear({ id, name: b.name ?? b.id, caps: ["store"], holds: Number(b.traffic) || 0 }, (w) => ({
      kind: offer?.kind ?? w?.kind ?? "extend", offer: offer?.bytes ?? 0, used: Math.max(0, Number(b.used) || 0), diskFree: Math.max(0, Number(b.diskFree) || 0),
      doors: (Array.isArray(b.doors) ? b.doors : []).map(String).filter((d) => /^https?:\/\/[A-Za-z0-9.\-[\]:]+$/.test(d)).slice(0, 8),
      link: LINKS.includes(b.link as Link) ? (b.link as Link) : "other", up: Number(b.up) > 0 ? Math.min(100_000, Number(b.up)) : null,
      traffic: Math.max(0, Math.floor(Number(b.traffic) || 0)), rests: String(b.rests ?? "").slice(0, 80), ping: w?.ping ?? null, learned: w?.learned ?? {},
      state: offer ? "on" : "retiring", secret: w?.secret ?? randomBytes(24).toString("hex"), owner, added: w?.added ?? this.now() }));
    let changed = before !== `${n.kind}/${n.offer}/${n.state}`;

    const mine = new Map(this.copies().filter((c) => c.node === id).map((c) => [c.sha, c.state]));
    const known = new Set(this.blobs().map((x) => x.sha));
    const shas = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((s) => HASH.test(s)).slice(0, 100_000) : []);
    if (Array.isArray(b.have)) {                     // its whole list: what it lost is wanted again, what it should not hold goes
      const has = new Set(shas(b.have));
      this.listed.add(id);
      for (const [sha, state] of mine) {
        if (state === "have" && !has.has(sha)) { this.setCopy(sha, id, "want"); changed = true; }
        if (state === "drop" && !has.has(sha)) this.setCopy(sha, id, null);
      }
      for (const sha of has) {
        if (!mine.has(sha)) { this.setCopy(sha, id, known.has(sha) ? "have" : "drop"); changed = true; }
        else if (mine.get(sha) === "want") { this.setCopy(sha, id, "have"); changed = true; }
      }
    }
    for (const sha of shas(b.got)) if (known.has(sha)) { this.setCopy(sha, id, "have"); changed = true; if (this.summoned.get(sha) === id) this.summoned.delete(sha); }
    for (const sha of shas(b.gone)) {
      const state = mine.get(sha);
      if (state === "drop") this.setCopy(sha, id, null);
      else if (state === "have") { this.setCopy(sha, id, "want"); changed = true; }
    }
    if (changed) this.replan();
    this.keepNode(n);
    void this.ping(n);

    const size = new Map(this.blobs().map((x) => [x.sha, x.size]));
    const now = this.copies().filter((c) => c.node === id);
    return { secret: n.secret, list: !this.listed.has(id),
      want: now.filter((c) => c.state === "want" && size.has(c.sha)).slice(0, 8).map((c) => ({ sha: c.sha, size: size.get(c.sha)! })),
      drop: now.filter((c) => c.state === "drop").slice(0, 100).map((c) => c.sha),
      send: [...this.summoned].filter(([, node]) => node === id).map(([sha]) => sha).slice(0, 4) };
  }
  private keepNode(n: StoreNode) {
    this.store.db.prepare(`INSERT INTO hoard_nodes (id, name, kind, offer, used, state, secret, owner, doors, link, up, learned, history, seen, added)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, offer = excluded.offer,
      used = excluded.used, state = excluded.state, doors = excluded.doors, link = excluded.link, up = excluded.up, learned = excluded.learned,
      history = excluded.history, seen = excluded.seen`)
      .run(n.id, n.name, n.kind, n.offer, n.used, n.state, n.secret, n.owner, JSON.stringify(n.doors), n.link, n.up, JSON.stringify(n.learned), JSON.stringify(n.history), n.seen, n.added);
  }
  /** how long the hub waits on a node's door, measured now and then (which also says the hub can reach it) */
  async ping(n: StoreNode, again = false) {
    if (!n.doors.length || (!again && this.now() - (this.pinged.get(n.id) ?? 0) < 60_000)) return;
    this.pinged.set(n.id, this.now());
    let best: number | null = null;
    for (const d of n.doors) {
      const t0 = performance.now();
      try { const r = await this.f(`${d}/hoard/ping`, { signal: AbortSignal.timeout(3000) }); if (r.ok) { const ms = performance.now() - t0; best = best === null ? ms : Math.min(best, ms); } } catch { /* not from here */ }
    }
    n.ping = best === null ? null : Math.round(best * 10) / 10;
  }
  /** a keeper retires a node (its files move off), brings it back, or forgets one that is gone for good */
  nodeAct(id: string, act: string) {
    const n = this.nodes.get(id);
    if (!n || id === HUB) throw new HoardError(404, "no such node");
    if (act === "retire") n.state = "retiring";
    else if (act === "back") n.state = n.offer > 0 ? "on" : "retiring";
    else if (act === "forget") {
      if (this.nodes.fresh(n)) throw new HoardError(409, "it is still here: take its offer back on that computer first");   // DRAFT
      n.state = "gone"; this.replan(); this.nodes.delete(id);
      this.store.db.prepare("DELETE FROM hoard_nodes WHERE id = ?").run(id);
      this.store.db.prepare("DELETE FROM hoard_copies WHERE node = ?").run(id);
      this.replan(); return;
    } else throw new HoardError(400, "retire, back or forget");
    this.keepNode(n); this.replan();
  }

  // ---- WHERE FROM ----
  /** where a blob is on the hub itself: its own offer, or the stage */
  find(sha: string): string | null { return this.here?.has(sha) ? this.here.path(sha) : this.stage.has(sha) ? this.stage.path(sha) : null; }
  private nearOf(asker: string): Near { return /^(127\.|::1$|::ffff:127\.)/.test(asker) || isPrivate(asker) ? "here" : isTailnet(asker) ? "tailnet" : "away"; }
  private hubLearned(): Partial<Record<Near, number>> { return json(this.get("hub.learned"), {}); }
  private hubHistory(): boolean[] { return json(this.get("hub.history"), []); }
  /** the nodes that hold a blob and are here now */
  private holding(sha: string): StoreNode[] {
    return this.copies().filter((c) => c.sha === sha && c.state === "have" && c.node !== HUB).map((c) => this.nodes.get(c.node))
      .filter((n): n is StoreNode => !!n && n.state !== "gone" && this.nodes.fresh(n) && !n.rests);
  }
  /** every way a caller could get a file now, the soonest first. `asker` is the address they asked from.
   *  A once-only file, to anyone but its owner, comes only through the hub, which sees it arrive whole. */
  sources(id: string, who: Who, asker: string) {
    const f = this.file(id, who), now = this.now();
    const through = endsShare(f, who, now);
    const seconds = Math.max(60, Math.min(TICKET_S, through ? 900 : TICKET_S, f.until !== null && who.key !== f.owner ? Math.floor((f.until - now) / 1000) : TICKET_S));
    const path = (secret: string, mark = "") => doorPath(secret, f.sha, now, { seconds, mark, name: f.name, mime: f.mime });
    const mark = through ? `o:${f.id}:${who.link ? "l" : who.key}` : "";
    const out: Source[] = [];
    const holders = this.holding(f.sha);
    if (!through) for (const n of holders) {
      const d = doorFor(n.doors, asker);
      if (d) out.push({ node: n.id, name: n.name, url: d.url + path(n.secret), near: d.near, link: n.link, up: n.up, learned: n.learned[d.near] ?? null,
                        traffic: n.traffic, ping: d.near === "here" ? n.ping : null, history: n.history });
    }
    const near = this.nearOf(asker), hub = this.nodes.get(HUB);
    const hubSource = (relay: boolean): Source => ({ node: HUB, name: "the hub", url: path(this.secret(), mark), near, link: hub?.link ?? this.hubLink(), up: hub?.up ?? null,
      learned: relay ? null : this.hubLearned()[near] ?? null, traffic: this.traffic, ping: null, history: this.hubHistory(), ...(relay ? { relay: true } : {}) });
    if (this.find(f.sha)) out.push(hubSource(false));
    else if (holders.some((n) => n.ping !== null)) out.push(hubSource(true));           // the hub can reach a holder's door, and pass it on
    const coming = out.length === 0 && this.summon(f.sha);
    return { file: this.shown(f, who), sources: rank(out, f.size), coming, through };
  }
  private link_: Link | null = null;
  private hubLink(): Link { return (this.link_ ??= linkKind() as Link); }
  /** ask a node that holds a blob to hand it back to the hub's stage (no door of its can be reached) */
  summon(sha: string): boolean {
    if (this.find(sha)) return false;
    const n = this.holding(sha)[0];
    if (!n) return false;
    this.summoned.set(sha, n.id);
    return true;
  }
  /** a holder's door the hub itself can ask (to pass a blob on), the best first */
  relayFrom(sha: string): string | null {
    const able = this.holding(sha).filter((n) => n.ping !== null && n.doors.length);
    const n = this.nodes.ranked((x) => (x.learned.here ?? 50) * reliability(x) / (1 + x.traffic), (x) => able.includes(x))[0];
    if (!n) return null;
    return n.doors[0] + doorPath(n.secret, sha, this.now(), { seconds: 900 });
  }
  /** what a download measured: the node's reliability, and what it can really deliver to an asker that near */
  fetched(r: { node?: unknown; near?: unknown; bytes?: unknown; ms?: unknown; ok?: unknown }) {
    const near: Near = r.near === "tailnet" || r.near === "away" ? r.near : "here", ok = r.ok === true;
    const bytes = Number(r.bytes) || 0, ms = Number(r.ms) || 0;
    if (r.node === HUB || !this.nodes.get(String(r.node))) {
      if (r.node !== HUB) return;
      this.set("hub.history", JSON.stringify(marked(this.hubHistory(), ok)));
      if (ok) { const l = this.hubLearned(); const v = learn(l[near] ?? null, bytes, ms); if (v) { l[near] = v; this.set("hub.learned", JSON.stringify(l)); } }
      return;
    }
    const n = this.nodes.get(String(r.node))!;
    this.nodes.mark(n.id, ok);
    if (ok) { const v = learn(n.learned[near] ?? null, bytes, ms); if (v) n.learned[near] = v; }
    this.keepNode(n);
  }
  /** a blob a node was told to fetch: where the hub has it, or another holder's door it can use instead */
  forNode(sha: string, nodeId: string, asker: string): { file: string } | { redirect: string } | { coming: true } {
    if (!this.copies().some((c) => c.sha === sha && c.node === nodeId && c.state === "want")) throw new HoardError(403, "that blob is not this node's to fetch");
    const file = this.find(sha);
    if (file) return { file };
    for (const n of this.holding(sha)) { const d = doorFor(n.doors, asker); if (d) return { redirect: d.url + doorPath(n.secret, sha, this.now(), { seconds: 3600 }) }; }
    this.summon(sha);
    return { coming: true };
  }
  /** a node hands a blob back (the hub summoned it): into the stage, where whoever waits finds it */
  async handedBack(sha: string, nodeId: string, body: Readable) {
    if (this.summoned.get(sha) !== nodeId) throw new HoardError(403, "the hub did not ask for that");
    await this.stage.put(body, { sha, most: Math.max(0, this.stage.diskFree() - STAGE_KEEP_FREE) });
    this.summoned.delete(sha);
  }

  // ---- for a making (makings.ts): the hub's own reads, after it has asked rules.ts who may ----
  /** a file's row as it is, with no caller: only for work the hub does itself once the caller was checked */
  rowOf_(id: string) { return this.row(id); }
  /** facts a making learned about a file, kept with it (what a picture holds, what a recording says) */
  noteMeta(id: string, patch: Record<string, unknown>) {
    const f = this.row(id);
    if (f) this.store.db.prepare("UPDATE hoard_files SET meta = ? WHERE id = ?").run(JSON.stringify({ ...f.meta, ...patch }).slice(0, 8000), f.id);
  }
  /** a text file's words, from the hub's copy or a node's (the first 400 KB) */
  async text(sha: string, size: number): Promise<{ text: string; whole: boolean }> {
    const most = Math.min(size, TEXT_MOST), whole = size <= TEXT_MOST;
    const file = this.find(sha), chunks: Buffer[] = [];
    if (file) { if (most > 0) for await (const ch of createReadStream(file, { start: 0, end: most - 1 })) chunks.push(ch as Buffer); }
    else {
      const from = this.relayFrom(sha);
      if (!from) throw new HoardError(503, "no node that holds it is here now");
      const r = await this.f(from, { headers: { range: `bytes=0-${Math.max(0, most - 1)}` }, signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new HoardError(502, `the node answered ${r.status}`);
      chunks.push(Buffer.from(await r.arrayBuffer()));
    }
    return { text: Buffer.concat(chunks).toString("utf8"), whole };
  }
  /** a blob as a file on the hub: where it already is, or fetched from a node that holds it into `dir` */
  async bring(sha: string, dir: string): Promise<string> {
    const here = this.find(sha);
    if (here) return here;
    const from = this.relayFrom(sha);
    if (!from) throw new HoardError(503, "no node that holds it is here now");
    const r = await this.f(from, { signal: AbortSignal.timeout(3_600_000) });
    if (!r.ok || !r.body) throw new HoardError(502, `the node answered ${r.status}`);
    const store = new DiskStore(dir, false);
    await store.put(Readable.fromWeb(r.body as never), { sha });
    return store.path(sha);
  }

  // ---- what THE ENGINE ROOM and the app are shown ----
  view() {
    const copies = this.copies(), blobs = this.blobs(), cap = this.capacity(), used = this.used();
    const haveOn = (id: string) => copies.filter((c) => c.node === id && c.state === "have").length;
    const wantOn = (id: string) => copies.filter((c) => c.node === id && c.state === "want").length;
    const safe = blobs.filter((b) => copies.some((c) => c.sha === b.sha && c.state === "have")).length;
    const twice = blobs.filter((b) => copies.filter((c) => c.sha === b.sha && c.state === "have").length >= 2).length;
    return {
      capacity: cap, used, free: Math.max(0, cap - used), files: this.rows().length, blobs: blobs.length, safe, twice, waiting: this.stage.list().length,
      policy: this.policy(), here: this.hereOffer(), moving: this.moving,
      nodes: [...this.nodes.values()].map((n) => ({ id: n.id, name: n.name, kind: n.kind, offer: n.offer, used: n.used, diskFree: n.diskFree, state: n.state,
        fresh: this.nodes.fresh(n), seen: n.seen, link: n.link, up: n.up, traffic: n.traffic, rests: n.rests, ping: n.ping, learned: n.learned,
        doors: n.doors.length, reliability: Math.round(reliability(n) * 100) / 100, has: haveOn(n.id), behind: wantOn(n.id), here: !!n.here })),
    };
  }
}

function json<T>(s: string | null | undefined, otherwise: T): T { try { return s ? (JSON.parse(s) as T) : otherwise; } catch { return otherwise; } }
