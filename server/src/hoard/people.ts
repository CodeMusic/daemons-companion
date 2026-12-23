// BRAIN: none -- storage: the faces read in THE HOARD's pictures, and who may ask of them
// The hub's only: never imported by core.ts or routes.ts.
// C-577 (the user, 2026-11-26: "faces grouped across a set"): THE PEOPLE in THE HOARD's pictures. What the hub keeps of
// a reading, and who may ask of it. The arithmetic -- which faces are one person -- is faces.ts; the reader is a node
// of THE MESH (machine/procmesh.ts, the "faces" job), handed in here as THE READERS, so a test reads with a stand-in.
//
//   KEPT      for each picture that was read: that it was read, and each face in it -- its box, its mouth, how sure
//             the reader was, and its direction (its embedding). Kept by the picture's hash, so a picture two people
//             hold is read once. A direction is a measurement of a face: it stays on the hub, is never handed out by
//             any request, and is forgotten when no file of that picture is left
//   WHO ASKS  a person is shown only from pictures the asker may read (rules.ts, through the hub's own list). Groups
//             are worked out for each asker from those pictures alone, so nothing here says that a picture someone
//             cannot read exists, or who is in it
//   A NAME    is the namer's own (Ada's GRAN is Ben's NANA), given to a face, and follows it (faces.ts)
//   READING   happens when someone asks, for their own readable pictures: each is made the square the makings use
//             (render.ts), a few at a time are sent to a reader, and what it says is kept. One reading at a time
// Every word a person reads is DRAFT.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Store } from "../shared/store.js";
import type { Mouth } from "../psyche/photovoice.js";
import { group, mouthOfFaces, named, readFaces, type Face } from "./faces.js";
import { Hoard, HoardError } from "./hoard.js";
import { squareArgs } from "./render.js";
import { looksOf, type Who } from "./rules.js";

export type Readers = {
  /** an ffmpeg job, its files named only as @in:<name> and @out:<name> (THE MESH's, C-360) */
  ffmpeg: (args: string[], inputs: Record<string, string>, outputs: Record<string, string>, o: { title: string; expectMs?: number }) => Promise<void>;
  /** the faces in some pictures, read by a node that has a face reader; what it said is written to `output`. null: none is here */
  faces: ((pictures: Record<string, string>, output: string, o: { title: string }) => Promise<string>) | null;
};
export type PersonShown = { id: string; label: string; count: number; files: string[]; face: { file: string; x: number; y: number; w: number; h: number } };
export const BATCH = 8;            // pictures sent to a reader at once (DRAFT)
export const LABEL_MOST = 40;

type Picture = { id: string; sha: string };
type Kept = Omit<Face, "emb"> & { sha: string; n: number; emb: Float32Array };

export class People {
  readers: Readers;
  private H: Hoard;
  private store: Store;
  private dir: string;
  private chain: Promise<void> = Promise.resolve();
  private busy = 0;
  private error = "";

  constructor(H: Hoard, store: Store, dir: string, readers: Readers) {
    this.H = H; this.store = store; this.dir = dir; this.readers = readers;
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS hoard_faces (sha TEXT NOT NULL, n INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
        det REAL NOT NULL, mouth TEXT, emb BLOB NOT NULL, PRIMARY KEY (sha, n));
      CREATE TABLE IF NOT EXISTS hoard_faces_read (sha TEXT PRIMARY KEY, at INTEGER NOT NULL, n INTEGER NOT NULL, model TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS hoard_face_names (owner TEXT NOT NULL, sha TEXT NOT NULL, n INTEGER NOT NULL, label TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY (owner, sha, n));
      CREATE TABLE IF NOT EXISTS hoard_faces_unopened (sha TEXT PRIMARY KEY, at INTEGER NOT NULL, why TEXT NOT NULL);`);
  }

  // ---- what is kept ----
  /** the pictures this asker may read: THE HOARD's own list, as anyone it is shared with (never as a keeper) */
  private pictures(who: Who): Picture[] {
    if (!who.key) return [];
    return this.H.list({ key: who.key, name: who.name }).filter((f) => f.sha && looksOf(f.mime) === "image").map((f) => ({ id: f.id, sha: f.sha }));
  }
  wasRead(sha: string): boolean { return !!this.store.db.prepare("SELECT 1 FROM hoard_faces_read WHERE sha = ?").get(String(sha)); }
  private facesOf(shas: string[]): Kept[] {
    const out: Kept[] = [];
    for (const sha of shas)
      for (const r of this.store.db.prepare("SELECT * FROM hoard_faces WHERE sha = ? ORDER BY n").all(sha) as any[]) {
        const b = r.emb as Uint8Array;
        out.push({ sha, n: r.n, key: `${sha}:${r.n}`, x: r.x, y: r.y, w: r.w, h: r.h, det: r.det, mouth: r.mouth ? (JSON.parse(r.mouth) as Mouth) : null,
                   emb: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) });
      }
    return out;
  }
  /** what a reader said of one picture, kept: its faces, and that it was read (a picture with no face is still read) */
  private keep(sha: string, faces: Omit<Face, "key">[], model: string) {
    this.store.db.prepare("DELETE FROM hoard_faces WHERE sha = ?").run(sha);
    faces.forEach((f, n) => this.store.db.prepare("INSERT INTO hoard_faces (sha, n, x, y, w, h, det, mouth, emb) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(sha, n, f.x, f.y, f.w, f.h, f.det, f.mouth ? JSON.stringify(f.mouth) : null, new Uint8Array(f.emb.buffer, f.emb.byteOffset, f.emb.byteLength)));
    this.store.db.prepare("INSERT INTO hoard_faces_read (sha, at, n, model) VALUES (?, ?, ?, ?) ON CONFLICT (sha) DO UPDATE SET at = excluded.at, n = excluded.n, model = excluded.model")
      .run(sha, this.store.now(), faces.length, model);
    this.store.db.prepare("DELETE FROM hoard_faces_unopened WHERE sha = ?").run(sha);
  }
  /** a picture that could not be made ready for the reader (a format this machine's ffmpeg does not open, a broken file):
   *  set aside, so the rest are read; it is not read, and is tried again whenever a reading is asked for */
  private setAside(sha: string, why: string) {
    this.store.db.prepare("INSERT INTO hoard_faces_unopened (sha, at, why) VALUES (?, ?, ?) ON CONFLICT (sha) DO UPDATE SET at = excluded.at, why = excluded.why")
      .run(sha, this.store.now(), why.slice(0, 200));
  }
  private asideNow(sha: string): boolean { return !!this.store.db.prepare("SELECT 1 FROM hoard_faces_unopened WHERE sha = ?").get(sha); }
  /** a picture's mouth, from its largest face; null when it has none, or was not read */
  mouth(sha: string): Mouth | null { return mouthOfFaces(this.facesOf([String(sha)])); }
  /** faces, readings and names of pictures no file holds any more are forgotten (a file in RECENTLY DELETED still holds its) */
  tidy(): void {
    for (const t of ["hoard_faces", "hoard_faces_read", "hoard_face_names", "hoard_faces_unopened"])
      this.store.db.prepare(`DELETE FROM ${t} WHERE sha NOT IN (SELECT sha FROM hoard_files)`).run();
  }

  // ---- who may ask ----
  /** the people in the pictures this asker may read, and how far the reading is */
  people(who: Who): { people: PersonShown[]; read: number; unread: number; unopened: number; able: boolean; reading: boolean; error: string } {
    this.tidy();
    const pics = this.pictures(who), files = new Map<string, string[]>();
    for (const p of pics) files.set(p.sha, [...(files.get(p.sha) ?? []), p.id]);
    const shas = [...files.keys()], read = shas.filter((s) => this.wasRead(s));
    const faces = this.facesOf(read), by = new Map(faces.map((f) => [f.key, f]));
    const labels = Object.fromEntries((this.store.db.prepare("SELECT sha, n, label FROM hoard_face_names WHERE owner = ?").all(who.key) as { sha: string; n: number; label: string }[])
      .map((r) => [`${r.sha}:${r.n}`, r.label]));
    const people = named(group(faces), labels).map((p): PersonShown => {
      const anchor = by.get(p.id)!, of = [...new Set(p.faces.flatMap((k) => files.get(by.get(k)!.sha) ?? []))].sort();
      return { id: p.id, label: p.label, count: of.length, files: of, face: { file: files.get(anchor.sha)![0], x: anchor.x, y: anchor.y, w: anchor.w, h: anchor.h } };
    });
    const unopened = shas.filter((s) => !this.wasRead(s) && this.asideNow(s)).length;   // tried, and could not be opened
    return { people, read: read.length, unread: shas.length - read.length - unopened, unopened, able: !!this.readers.faces, reading: this.busy > 0, error: this.error };
  }
  /** a name for a person, the namer's own: given to the face, and the only name in its group. An empty name takes it back */
  name(who: Who, id: string, label: string): void {
    const p = this.people(who).people.find((x) => x.id === String(id));
    const m = /^([0-9a-f]{64}):(\d{1,3})$/.exec(String(id));
    if (!p || !m) throw new HoardError(404, "no such person in your pictures");   // DRAFT
    const mine = this.facesOf(this.pictures(who).map((x) => x.sha).filter((s, i, a) => a.indexOf(s) === i).filter((s) => this.wasRead(s)));
    const inGroup = new Set(group(mine).find((g) => g.id === p.id)?.faces ?? [p.id]);
    for (const k of inGroup) { const [sha, n] = k.split(":"); this.store.db.prepare("DELETE FROM hoard_face_names WHERE owner = ? AND sha = ? AND n = ?").run(who.key, sha, Number(n)); }
    const said = String(label ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, LABEL_MOST);
    if (said) this.store.db.prepare("INSERT INTO hoard_face_names (owner, sha, n, label, at) VALUES (?, ?, ?, ?, ?)").run(who.key, m[1], Number(m[2]), said, this.store.now());
  }

  // ---- reading ----
  /** read every picture this asker may read that has not been read; resolves when that is done (or could not be: people() says why) */
  readAll(who: Who): Promise<void> {
    if (!this.readers.faces) return Promise.reject(new HoardError(503, "no face reader is here now: a computer of the household with one must be on"));   // DRAFT
    const run = async () => {
      const todo = [...new Set(this.pictures(who).map((p) => p.sha))].filter((s) => !this.wasRead(s));
      this.error = "";
      for (let i = 0; i < todo.length; i += BATCH) {
        try { await this.readSome(todo.slice(i, i + BATCH)); }
        catch (e) { this.error = String((e as Error)?.message ?? e).slice(0, 200); return; }
      }
    };
    this.busy++;
    const mine = this.chain.then(run).finally(() => { this.busy--; });
    this.chain = mine.catch(() => {});
    return mine;
  }
  /** A picture's mouth for a making that is about to move it (makings.ts): known if the picture was read; else read
   *  now, alone, from the square the making already made, if a reader is here. null: no face in it, no reader here, or
   *  the reader failed -- a making goes on with the seeing model's guess */
  async mouthFor(sha: string, square: string): Promise<Mouth | null> {
    if (this.wasRead(sha)) return this.mouth(sha);
    if (!this.readers.faces) return null;
    this.busy++;
    const mine = this.chain.then(async () => {
      if (this.wasRead(sha)) return;
      mkdirSync(this.dir, { recursive: true });
      const work = mkdtempSync(join(this.dir, "read-"));
      try { await this.readSquares([sha], { p0: square }, work); } finally { rmSync(work, { recursive: true, force: true }); }
    }).finally(() => { this.busy--; });
    this.chain = mine.catch(() => {});
    try { await mine; } catch { return null; }
    return this.mouth(sha);
  }
  /** a few pictures: each made the square the makings use, all shown to a reader at once, what it said kept */
  private async readSome(shas: string[]): Promise<void> {
    const faces = this.readers.faces;
    if (!faces) throw new Error("the face reader has gone");
    mkdirSync(this.dir, { recursive: true });
    const work = mkdtempSync(join(this.dir, "read-"));
    try {
      const squares: Record<string, string> = {}, opened: string[] = [];
      for (const sha of shas) {
        const square = join(work, `p${opened.length}.jpg`);
        // one picture that will not open (a phone's HEIC where no ffmpeg here reads it, a broken file) is set aside; the rest go on
        try { await this.readers.ffmpeg(squareArgs(), { photo: await this.H.bring(sha, work) }, { square }, { title: "a picture, squared for the face reader", expectMs: 8000 }); }
        catch (e) { this.setAside(sha, String((e as Error)?.message ?? e)); continue; }
        squares[`p${opened.length}`] = square; opened.push(sha);
      }
      if (opened.length) await this.readSquares(opened, squares, work);
    } finally { rmSync(work, { recursive: true, force: true }); }
  }
  private async readSquares(shas: string[], squares: Record<string, string>, work: string): Promise<void> {
    const out = join(work, "faces.json");
    await this.readers.faces!(squares, out, { title: shas.length === 1 ? "a picture's faces" : `${shas.length} pictures' faces` });
    const r = readFaces(JSON.parse(readFileSync(out, "utf8")));
    shas.forEach((sha, i) => { const f = r.pictures[`p${i}`]; if (!f) throw new Error("the reader left a picture out"); this.keep(sha, f, r.model); });
  }
}
