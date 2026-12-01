// C-434: the hub's BACKUP to THE VAULT (vault.ts), and the restore from it. Node only (api.ts runs the backup;
// restore_main.ts the restore) -- never reached by core.ts or routes.ts, so never by the phone.
//
// Every HOME and SHARED space gets a key of its own (THIS PHONE never leaves its phone; PUBLIC is THE COMMONS's). The
// keys live in backup.json beside the database (mode 600), never in it, so a copy of the database carries none. They
// travel only wrapped, under the key the household's RECOVERY CODE makes (sealing.ts), kept at the vault as a keyring
// (the next generation each time a space is added). The code is shown once, when the backup is turned on, and kept
// nowhere: with it alone a new hub gets everything back (restore()). Once a minute the hub and the vault exchange what
// the other lacks, sealed (@daemons/praxis syncSealed).
//
// What it keeps is what is on PRAXIS: GOALS and their ARETE, the journals, tending, working memory and every other space of
// reach HOME or SHARED (C-432, C-433 moved them onto it).
//
// C-662: a backup is only as good as a restore, so once a week (and on PROVE NOW) the hub PROVES it, in memory and never
// on disk: the keyring kept at the vault opens under the kept wrapping key (so the recovery code would restore), every
// space's sealed events come back and open, they reach as far as the hub held when the proof began, and the vault holds
// every file the hub's spaces name -- a few fetched back and opened whole. The last proofs are kept in the hub's settings.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  fromBase64, keyringName, local, newKey, openBlob, Praxis, sealedName, syncSealed, toBase64, unwrapKeys, wrapKeys,
  type BlobPeer, type BlobStore, type Db, type Peer, type Reach,
} from "@daemons/praxis";
import { blobsBeside } from "./shared/blobstore.js";
import { hubPeer, type Arrived } from "./shared/praxissync.js";
import { chacha, recoveryCode, wrappingKey } from "./sealing.js";
import type { Store } from "./shared/store.js";

/** where this hub's vault is, and its household's token there (config.json's `vault`) */
export interface VaultConfig { url: string; token: string }
/** backup.json: what the hub keeps to back up -- the vault it backs up to, the wrapping key its code made, each space's key */
interface Kept { vault: string; token?: string; wrapping: string; keys: Record<string, string>; generation: number; since: string }
export interface BackupStatus {
  on: boolean; vault: string | null; since?: string; spaces?: number;
  fresh?: boolean;         // C-672: off, and nothing of the household's here yet -- so a restore may be offered
  last?: string; sent?: number; taken?: number; unread?: number; blobs?: number; error?: string;
  proved?: Proof | null;   // C-662: the last proof, when the backup has been proved
}
/** C-662: one proof of the backup -- what came back from the vault and opened, and, when it did not all, what did not */
export interface Proof {
  at: string; ok: boolean;
  spaces: number;          // the spaces the keyring holds a key for
  events: number;          // events taken back from the vault and opened
  files: number;           // files the hub's spaces name that the vault holds
  opened: number;          // of those, fetched back and opened whole (a few each time)
  wrong: string[];         // what did not come back or open, in words; empty when ok
}
/** a proof's age before the next is due */
export const PROVE_EVERY_MS = 7 * 24 * 3600_000;
/** C-693: how long the hub may go without reaching the vault before TODAY says so */
export const QUIET_MS = 24 * 3600_000;
const LAST_OK = "backup.last";        // the last good exchange, kept across restarts (written at most every ten minutes)
/** C-693: what TODAY is told while the backup is on and something is wrong -- the last proof did not open everything, or
 *  the hub has not reached the vault for a day. No address, token or key: any device that shows TODAY may read it. */
export type BackupNotice =
  | { kind: "proof"; at: string; wrong: string[] }
  | { kind: "quiet"; since: string; error: string | null };
const PROOFS = "backup.proofs", KEEP_PROOFS = 12;

/** the reaches a backup keeps */
export const BACKED: readonly Reach[] = ["home", "shared"];
/** the vault set on the site (SETTINGS, BACKUP), when config.json names none: its address and the household's token,
 *  in the hub's settings beside the relay's */
export function vaultOf(store: Store): VaultConfig | null {
  const url = store.getSetting("vault.url"), token = store.getSetting("vault.token");
  return url && token ? { url, token } : null;
}
export function setVault(store: Store, url: string, token: string) {
  if (!/^https?:\/\/[^\s/]+(:\d+)?\/?$/.test(url)) throw new Error("the vault's address, e.g. http://roverbyteseer:4760");   // DRAFT
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) throw new Error("the household's token, as the vault printed it");   // DRAFT
  store.setSetting("vault.url", url.replace(/\/+$/, ""));
  store.setSetting("vault.token", token);
}

/** backup.json beside a database, or nowhere for one in memory */
export const backupFile = (database: string) => (database === ":memory:" ? null : join(dirname(database), "backup.json"));

const keysOf = (k: Record<string, string>) => new Map(Object.entries(k).map(([s, b]) => [s, fromBase64(b)!] as const));
function write(file: string, kept: Kept) {
  const passing = `${file}.${process.pid}.part`;
  writeFileSync(passing, JSON.stringify(kept, null, 2) + "\n", { mode: 0o600 });
  renameSync(passing, file);
  chmodSync(file, 0o600);
}

/** C-672: whether this hub holds nothing of the household's yet -- no item, archived or not, in any HOME or SHARED space
 *  (a new hub makes its LIFE space empty as it first starts) -- so a restore would set nothing of anyone's aside */
export function freshHub(store: Store): boolean {
  const px = store.life.px;
  return px.spaces().every((s) => !BACKED.includes(s.reach) || !px.items(s.id).length);
}

export class Backup {
  private kept: Kept | null;
  private busy = false;
  private proving: Promise<Proof> | null = null;
  private last: Omit<BackupStatus, "on" | "vault" | "since" | "spaces"> = {};
  /** C-477: told of the steps and goals a paired phone finished on its own copy that reached this hub through the vault
   *  (api.ts gives the daemon its share, core.ts finishesArrived) -- each once, as a direct exchange's are (C-666) */
  arrived?: (finished: Arrived[]) => void;

  /** `vault`: where this hub's vault is -- config.json's, or the one set on the site (vaultOf) -- read at each use */
  constructor(private readonly store: Store, private readonly blobs: BlobStore, private readonly file: string | null,
              private readonly vaultIs: VaultConfig | null | (() => VaultConfig | null), private readonly f: typeof fetch = fetch) {
    this.kept = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  }

  get on() { return !!this.kept; }
  private get vault(): VaultConfig | null { return typeof this.vaultIs === "function" ? this.vaultIs() : this.vaultIs; }

  status(): BackupStatus {
    const k = this.kept;
    return { on: !!k, vault: k?.vault ?? this.vault?.url ?? null, ...(k ? { since: k.since, spaces: Object.keys(k.keys).length } : { fresh: freshHub(this.store) }), ...this.last,
             ...(k ? { proved: this.proofs()[0] ?? null } : {}) };
  }

  /** C-662: the last proofs, newest first */
  proofs(): Proof[] {
    try { return JSON.parse(this.store.getSetting(PROOFS) ?? "[]") as Proof[]; } catch { return []; }
  }
  /** C-693: what TODAY shows, or null when all is well (or the backup is off: that is the household's choice) */
  notice(): BackupNotice | null {
    const k = this.kept;
    if (!k) return null;
    const p = this.proofs()[0];
    if (p && !p.ok) return { kind: "proof", at: p.at, wrong: p.wrong };
    const ok = [this.store.getSetting(LAST_OK), this.last.last, k.since].map((x) => Date.parse(x ?? "")).filter(Number.isFinite);
    const since = Math.max(...ok);
    return this.store.now() - since >= QUIET_MS
      ? { kind: "quiet", since: new Date(since).toISOString(), error: this.last.error ?? null } : null;
  }

  /** whether a proof is due: the backup is on and none has been made this week */
  get due(): boolean {
    const p = this.proofs()[0];
    return !!this.kept && (!p || this.store.now() - Date.parse(p.at) >= PROVE_EVERY_MS);
  }
  /** what the hub runs once a minute: an exchange, and a proof when one is due */
  async tick(): Promise<void> {
    if (!this.kept) return;
    await this.run();
    if (this.due) await this.prove().catch(() => {});
  }

  /** the vault this backup began with (and the token it was given then), or the one set now */
  private peer(): Peer & BlobPeer {
    const url = this.kept?.vault ?? this.vault?.url, token = this.kept?.token ?? this.vault?.token;
    if (!url || !token) throw new Error("no vault is set for this hub");   // DRAFT
    return hubPeer(url, token, this.f);
  }

  /** turn the backup on: a recovery code, the keyring kept at the vault, the first exchange. The code is returned once
   *  and kept nowhere; nothing is kept here unless the vault took the keyring. */
  async turnOn(): Promise<string> {
    if (this.kept) throw new Error("the backup is on already");   // DRAFT
    if (!this.vault || !this.file) throw new Error("no vault is set for this hub");   // DRAFT
    const code = recoveryCode();
    const kept: Kept = { vault: this.vault.url, token: this.vault.token, wrapping: toBase64(wrappingKey(code)), keys: {}, generation: -1, since: new Date(this.store.now()).toISOString() };
    await this.keyring(kept);                         // throws, keeping nothing, if the vault will not take it
    this.kept = kept;
    write(this.file, kept);
    await this.run();
    return code;
  }

  /** a key for every space the backup keeps that has none, and the keyring kept again when there were any -- the keys
   *  are used only once the vault holds a keyring with them in it */
  private async keyring(kept: Kept) {
    const px = this.store.life.px;
    const fresh = px.spaces().filter((s) => BACKED.includes(s.reach) && !kept.keys[s.id]);
    if (!fresh.length && kept.generation >= 0) return;
    const keys = { ...kept.keys, ...Object.fromEntries(fresh.map((s) => [s.id, toBase64(newKey())])) };
    const wrapping = fromBase64(kept.wrapping)!, generation = kept.generation + 1;
    if (!(await this.peer().putBlob(keyringName(wrapping, generation), wrapKeys(keysOf(keys), wrapping, chacha))))
      throw new Error("the vault did not keep the keyring");   // DRAFT
    kept.keys = keys;
    kept.generation = generation;
  }

  /** C-477: what a paired phone needs to exchange with the vault itself, away from home: the vault's address, the
   *  household's token there, and the key of every space the backup keeps (its generation, so the phone knows when to
   *  ask again) -- or `on: false` while the backup is off. Only ever answered to a paired phone, at home or on the
   *  tailnet (api.ts); the phone keeps the keys sealed in its documents, under a key in its keychain. */
  forPhone(): { on: false } | { on: true; vault: string; token: string; generation: number; keys: Record<string, string> } {
    const k = this.kept, token = k?.token ?? this.vault?.token;
    if (!k || !token || k.generation < 0) return { on: false };
    return { on: true, vault: k.vault, token, generation: k.generation, keys: { ...k.keys } };
  }

  /** one exchange with the vault: what it lacks sent sealed, what it holds that this hub lacks taken back */
  async run(): Promise<BackupStatus> {
    if (!this.kept || this.busy) return this.status();
    this.busy = true;
    try {
      const kept = this.kept, before = kept.generation;
      await this.keyring(kept);
      if (kept.generation !== before && this.file) write(this.file, kept);
      const px = this.store.life.px, had = this.arrived ? this.store.life.finishKeys() : null;
      const r = await syncSealed(local(px, this.blobs), this.peer(),
        { keys: keysOf(kept.keys), cipher: chacha, named: (s) => px.blobs([s]) }, { reaches: BACKED });
      const finished = had ? this.store.life.arrivedSince(had) : [];
      if (finished.length) this.arrived!(finished);
      this.last = { last: new Date(this.store.now()).toISOString(), sent: r.toB, taken: r.toA, unread: r.unread,
                    blobs: r.blobsToB + r.blobsToA };
      const was = Date.parse(this.store.getSetting(LAST_OK) ?? "");                 // C-693: kept for the notice
      if (!(this.store.now() - was < 10 * 60_000)) this.store.setSetting(LAST_OK, this.last.last!);
    } catch (e) {
      this.last = { ...this.last, error: String((e as Error)?.message ?? e) };
    } finally {
      this.busy = false;
    }
    return this.status();
  }

  /** C-662: prove the backup -- everything the vault keeps for this hub taken back into memory and opened with the keys
   *  the recovery code's keyring holds, and checked against what this hub holds. Nothing is written but the proof. `sample`:
   *  how many files are fetched back and opened whole (each one named is checked as held either way). */
  prove(sample = 3): Promise<Proof> {
    if (!this.kept) return Promise.reject(new Error("the backup is off"));   // DRAFT
    this.proving ??= this.proveNow(sample).finally(() => { this.proving = null; });
    return this.proving;
  }

  private async proveNow(sample: number): Promise<Proof> {
    await this.run();                                  // the vault brought up to now first
    const kept = this.kept!, px = this.store.life.px;
    const proof: Proof = { at: new Date(this.store.now()).toISOString(), ok: false, spaces: 0, events: 0, files: 0, opened: 0, wrong: [] };
    try {
      const vault = this.peer(), wrapping = fromBase64(kept.wrapping)!;
      // the keyring, as the recovery code alone would find it: the newest generation the vault holds
      let ring: Uint8Array | null = null;
      for (let g = kept.generation; ; g++) {
        const b = await vault.blob(keyringName(wrapping, g));
        if (!b) break;
        ring = b;
      }
      const keys = ring && unwrapKeys(ring, wrapping, chacha);
      if (!keys) { proof.wrong.push(ring ? "the keyring at the vault does not open" : "the vault holds no keyring for this hub"); return this.keep(proof); }   // DRAFT
      proof.spaces = keys.size;
      for (const [space, k] of Object.entries(kept.keys))
        if (!keys.has(space) || toBase64(keys.get(space)!) !== k) proof.wrong.push(`the keyring lacks a space's key (${space})`);   // DRAFT

      const spaces = px.spaces().filter((s) => BACKED.includes(s.reach) && keys.has(s.id)).map((s) => s.id);
      const want = px.have(spaces);                    // as far as the hub held when the proof began
      const db = new DatabaseSync(":memory:");
      try {
        const copy = new Praxis(db as unknown as Db);
        const r = await syncSealed(local(copy), vault, { keys, cipher: chacha }, { spaces, blobs: false });
        proof.events = r.toA;
        if (r.unread) proof.wrong.push(`${r.unread} sealed event(s) did not open`);   // DRAFT
        const got = copy.have(spaces);
        let behind = 0;
        for (const [space, by] of Object.entries(want))
          for (const [replica, hlc] of Object.entries(by)) if (!((got[space]?.[replica] ?? "") >= hlc)) behind++;
        if (behind) proof.wrong.push(`${behind} run(s) of events did not come back as far as this hub holds them`);   // DRAFT
      } finally {
        db.close();
      }

      // the files: every one this hub holds and its spaces name, held at the vault; a few fetched back and opened whole
      const named = spaces.flatMap((space) => px.blobs([space]).filter((h) => this.blobs.has(h))
        .map((hash) => ({ hash, key: keys.get(space)!, name: sealedName(keys.get(space)!, hash) })));
      const held = new Set(named.length ? await vault.holds(named.map((n) => n.name)) : []);
      const there = named.filter((n) => held.has(n.name));
      proof.files = new Set(there.map((n) => n.hash)).size;
      const lacking = new Set(named.filter((n) => !held.has(n.name)).map((n) => n.hash)).size;
      if (lacking) proof.wrong.push(`${lacking} file(s) are not at the vault yet`);   // DRAFT
      for (const n of [...there].sort(() => Math.random() - 0.5).slice(0, sample)) {
        const bytes = await vault.blob(n.name);
        if (bytes && openBlob(bytes, n.hash, n.key, chacha)) proof.opened++;
        else proof.wrong.push("a file fetched back from the vault did not open");   // DRAFT
      }
      proof.ok = !proof.wrong.length;
    } catch (e) {
      proof.wrong.push(String((e as Error)?.message ?? e));
    }
    return this.keep(proof);
  }

  /** a proof kept with the last few, newest first */
  private keep(proof: Proof): Proof {
    this.store.setSetting(PROOFS, JSON.stringify([proof, ...this.proofs()].slice(0, KEEP_PROOFS)));
    console.log(`backup: ${proof.ok ? "proved" : "NOT proved"} -- ${proof.spaces} space(s), ${proof.events} event(s), ${proof.files} file(s), ${proof.opened} opened${proof.wrong.length ? `; ${proof.wrong.join("; ")}` : ""}`);
    return proof;
  }
}

/** C-434: a new hub's database filled from the vault with nothing but the household's recovery code -- every space the
 *  keyring has a key for, its events and its blobs. This hub then keeps each space's numbers (the hub it restores is
 *  gone, or will number nothing more), and backup.json is written beside the database so the backup carries on. Into a
 *  database that holds no PRAXIS events only. */
export async function restore(o: { database: string; vault: VaultConfig; code: string; f?: typeof fetch; blobs?: BlobStore }):
  Promise<{ spaces: number; events: number; blobs: number; generation: number }> {
  const wrapping = wrappingKey(o.code);
  const vault = hubPeer(o.vault.url, o.vault.token, o.f ?? fetch);
  let ring: Uint8Array | null = null, generation = -1;
  for (let g = 0; ; g++) {
    const b = await vault.blob(keyringName(wrapping, g));
    if (!b) break;
    ring = b; generation = g;
  }
  if (!ring) throw new Error("the vault holds no keyring for that code");   // DRAFT
  const keys = unwrapKeys(ring, wrapping, chacha);
  if (!keys) throw new Error("that code does not open the keyring");   // DRAFT

  const db = new DatabaseSync(o.database);
  try {
    const px = new Praxis(db as unknown as Db);
    if (Object.keys(px.have()).length) throw new Error("restore into a new database only -- this one holds PRAXIS's events");   // DRAFT
    const blobs = o.blobs ?? blobsBeside(o.database);
    const r = await syncSealed(local(px, blobs), vault, { keys, cipher: chacha, named: (s) => px.blobs([s]) });
    for (const s of px.spaces()) if (keys.has(s.id) && s.keeper && s.keeper !== px.replica) px.setSpace(s.id, "keeper", px.replica);
    const file = backupFile(o.database);
    if (file) write(file, { vault: o.vault.url, token: o.vault.token, wrapping: toBase64(wrapping), generation, since: new Date().toISOString(),
                           keys: Object.fromEntries([...keys].map(([s, k]) => [s, toBase64(k)])) });
    return { spaces: keys.size, events: r.toA, blobs: r.blobsToA, generation };
  } finally {
    db.close();
  }
}

// ---- C-672: a restore asked for on the site, taken as the server starts again ----------------------------------------
// A running hub holds its database open, and a new one has made its LIFE space already, so the restore goes into a folder
// beside the database (restoreBeside) and the server, started again, takes it in place of the database it had
// (takeRestored), keeping that one aside under a name of its own -- never deleted.

/** where a restore waits beside a database for the server to start again */
export const restoredDir = (database: string) => join(dirname(database), "restored");
const READY = "READY.json";
/** what a restore says when it is taken: what came back, and the settings it carries over from the hub it replaces */
export interface Restored { at: string; spaces: number; events: number; blobs: number; generation: number; carry: Record<string, string>; aside?: string }

export async function restoreBeside(o: { database: string; vault: VaultConfig; code: string; carry?: Record<string, string>; f?: typeof fetch }):
  Promise<Restored> {
  if (o.database === ":memory:") throw new Error("this hub keeps its database in memory: there is nothing to restore into");   // DRAFT
  const dir = restoredDir(o.database);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    const r = await restore({ database: join(dir, basename(o.database)), vault: o.vault, code: o.code, f: o.f });
    const done: Restored = { ...r, at: new Date().toISOString(), carry: o.carry ?? {} };
    writeFileSync(join(dir, READY), JSON.stringify(done, null, 2) + "\n", { mode: 0o600 });
    return done;
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

/** as the server starts, before it opens its database: a restore that finished takes the database's place, its
 *  backup.json and its blobs with it; the database it replaces is kept beside it as <name>.before-restore-<when>. A restore
 *  cut short is dropped and nothing is touched. */
export function takeRestored(database: string): Restored | null {
  if (database === ":memory:") return null;
  const dir = restoredDir(database), staged = join(dir, basename(database));
  if (!existsSync(dir)) return null;
  if (!existsSync(join(dir, READY)) || !existsSync(staged)) { rmSync(dir, { recursive: true, force: true }); return null; }
  const done = JSON.parse(readFileSync(join(dir, READY), "utf8")) as Restored;
  const aside = `${database}.before-restore-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  for (const x of ["", "-wal", "-shm"]) if (existsSync(database + x)) renameSync(database + x, aside + x);
  for (const x of ["-wal", "-shm"]) if (existsSync(staged + x)) renameSync(staged + x, database + x);
  renameSync(staged, database);
  const kept = backupFile(database)!;
  if (existsSync(kept)) renameSync(kept, `${aside}.backup.json`);
  renameSync(join(dir, "backup.json"), kept);
  const from = join(dir, "blobs"), to = join(dirname(database), "blobs");
  if (existsSync(from)) for (const sub of readdirSync(from)) for (const name of readdirSync(join(from, sub))) {
    mkdirSync(join(to, sub), { recursive: true });
    if (!existsSync(join(to, sub, name))) renameSync(join(from, sub, name), join(to, sub, name));
  }
  rmSync(dir, { recursive: true, force: true });
  return { ...done, aside };
}
