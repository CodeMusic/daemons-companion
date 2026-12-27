// BRAIN: none -- a shelf of sung verses made at roverbyteseer's singing door
// The hub's only (it keeps files): never imported by core.ts or routes.ts.
// C-710 (the user, 2026-12-01, by multiple choice on DAEMONS T-614: a daemon's full song in the app plays with its quote
// SUNG over it, in its own voice -- "ideally rendered ahead like at night time ... but if something hasn't been rendered
// ahead it should still be able to render it on demand"; the voice heard and kept 2026-12-05). One PART of a song at a
// time -- a form's verse or a chorus run, as songs.json holds it -- is sent with the singer's voice recipe to the singing
// door (seer/singing, :4003), which answers with the voice alone, starting on the part's first note. The phone plays it
// in time over the song it already plays.
//
// A sung part is named by everything it is sung from (the part's notes and words, its bpm, the ring, the recipe): the
// same finds it made; a quote, a recipe or a shiny's notes that change make a new one. One is made at a time (the Tiiny
// speaks one line at a time). Kept beside one another past the limit, the oldest unplayed go first -- any can be made again.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHORUS, SONGS, songOf, withChorus, type SongPart } from "../damagotchi/ownsong.js";

/** What the singing door is sent for one part (its `name` is the hub's own: f<form> or c<final>.<run>). */
export type SungPart = { name: string; bpm: number; ring: number; notes: [number, number][]; sung: [string, number][] };
export type Sung = { id: string; part: string; species: number; state: "making" | "ready" | "failed"; error?: string;
                     job?: string; asked: string; made?: string; played?: string | null; seconds?: number; bytes?: number };
export type SingDoor = { base: string; key: string };
export const SUNG_LIMIT = 256 * 1024 ** 2;     // 256 MB of sung parts on the hub (a part is about 100 KB), DRAFT
const WAIT_MS = 10 * 60000;
const ID = /^[0-9a-f]{32}$/;
const FORM_OF: Record<string, string> = Object.fromEntries(Object.entries(SONGS.parts).map(([f, p]) => [p.name, f]));

/** A species' song as the parts that can be sung: its verses (each its form's), and its chorus runs between them when it
 *  has them -- the whole song, as the app plays it once every verse is known. A part with no words is left out. */
export function sungParts(species: number | string, shiny = false): SungPart[] {
  const verses = songOf(species, shiny);
  const finalForm = FORM_OF[verses[verses.length - 1]?.name ?? ""];
  const { parts } = withChorus(verses, verses.map(() => 1));
  let run = 0;
  return parts.flatMap((p: SongPart) => {
    const name = p.name === CHORUS ? `c${finalForm}.${run++}` : `f${FORM_OF[p.name]}${shiny && SONGS.shiny?.[FORM_OF[p.name]]?.length ? "s" : ""}`;
    if (!p.sung?.length) return [];
    return [{ name, bpm: p.bpm, ring: SONGS.ring ?? 2.5, notes: p.notes.map(([m, b]) => [m, b] as [number, number]), sung: p.sung }];
  });
}

/** C-491: who sings a part when a whole LINE sings together, as THE BOOK OF QUOTATIONS lights it: a verse by the form whose
 *  verse it is, a chorus run by the line's last form (whose song this is). */
export const singerOf = (p: SungPart, last: number) => Number(/^f(\d+)s?$/.exec(p.name)?.[1] ?? last);

/** A sung part's id: everything it is sung from, hashed. */
export const sungId = (p: SungPart, recipe: string) =>
  createHash("sha256").update(JSON.stringify([p.bpm, p.ring, p.notes, p.sung, recipe])).digest("hex").slice(0, 32);

export class SungVerses {
  private sung: Sung[] = [];
  private busy: Promise<unknown> = Promise.resolve();
  idle(): Promise<unknown> { return this.busy.catch(() => {}); }
  constructor(readonly dir: string, private door: () => SingDoor | null, private limit = SUNG_LIMIT,
              private wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), private pollMs = 3000) {
    mkdirSync(dir, { recursive: true });
    try { this.sung = JSON.parse(readFileSync(join(dir, "sung.json"), "utf8")); } catch { this.sung = []; }
    // one left making when the server stopped: one never sent may be asked again; one sent is waited on again
    for (const s of this.sung.filter((s) => s.state === "making")) {
      if (!s.job) { Object.assign(s, { state: "failed", error: "the server restarted" }); continue; }
      this.queue(s, () => this.finish(s, s.job!));
    }
    this.save();
  }
  private save() {
    writeFileSync(join(this.dir, "sung.json.tmp"), JSON.stringify(this.sung, null, 1));
    renameSync(join(this.dir, "sung.json.tmp"), join(this.dir, "sung.json"));
  }
  private path(id: string) { return join(this.dir, `${id}.m4a`); }
  list(): Sung[] { return [...this.sung].sort((a, b) => b.asked.localeCompare(a.asked)); }
  byId(id: string): Sung | undefined { return ID.test(id) ? this.sung.find((s) => s.id === id) : undefined; }
  /** The part as sung in this voice: made, being made, or none. */
  have(p: SungPart, recipe: string): Sung | undefined { return this.byId(sungId(p, recipe)); }
  /** A ready part's file (and it counts as played). */
  file(id: string): string | null {
    const s = this.byId(id);
    if (!s || s.state !== "ready" || !existsSync(this.path(id))) return null;
    s.played = new Date().toISOString();
    this.save();
    return this.path(id);
  }
  bytes() { return this.sung.reduce((n, s) => n + (s.state === "ready" ? s.bytes ?? 0 : 0), 0); }
  /** The part sung in this voice: kept, being made, or asked for now (one at a time). A failed one is asked again. */
  ask(p: SungPart, recipe: string, species: number): Sung {
    const id = sungId(p, recipe), have = this.byId(id);
    if (have && have.state !== "failed") return have;
    if (!this.door()) throw new Error("No singer is set up (roverbyteseer's singing door).");   // DRAFT
    const s: Sung = { id, part: p.name, species, state: "making", asked: new Date().toISOString() };
    this.sung = this.sung.filter((x) => x.id !== id).concat(s);
    this.save();
    this.queue(s, () => this.make(s, p, recipe));
    return s;
  }
  private queue(s: Sung, work: () => Promise<void>) {
    this.busy = this.busy.then(work).catch((e) => {
      Object.assign(s, { state: "failed", error: String((e as Error)?.message ?? e).slice(0, 160) });
      delete s.job;
      this.save();
    });
  }
  private headers() {
    const door = this.door();
    if (!door) throw new Error("No singer is set up.");   // DRAFT
    return { door, h: { authorization: `Bearer ${door.key}`, "content-type": "application/json" } };
  }
  private async make(s: Sung, p: SungPart, recipe: string) {
    const { door, h } = this.headers();
    const asked = await fetch(`${door.base}/v1/sing/make`, { method: "POST", headers: h,
      body: JSON.stringify({ recipe, bpm: p.bpm, ring: p.ring, notes: p.notes, sung: p.sung }) });
    if (!asked.ok) throw new Error(`roverbyteseer said ${asked.status}`);
    s.job = ((await asked.json()) as { job: string }).job;
    this.save();
    await this.finish(s, s.job);
  }
  private async finish(s: Sung, job: string) {
    const { door, h } = this.headers();
    const until = Date.now() + WAIT_MS;
    let st: { state: string; error?: string; seconds?: number } = { state: "queued" };
    while (Date.now() < until) {
      await this.wait(this.pollMs);
      const q = await fetch(`${door.base}/v1/sing/job/${job}`, { headers: h });
      if (!q.ok) throw new Error(`roverbyteseer lost the part (${q.status})`);
      st = await q.json() as typeof st;
      if (st.state === "done" || st.state === "failed") break;
    }
    if (st.state !== "done") throw new Error(st.error ?? "the part took too long");
    const got = await fetch(`${door.base}/v1/sing/file/${job}.m4a`, { headers: h });
    if (!got.ok) throw new Error(`roverbyteseer kept no file (${got.status})`);
    writeFileSync(`${this.path(s.id)}.part`, Buffer.from(await got.arrayBuffer()));
    renameSync(`${this.path(s.id)}.part`, this.path(s.id));
    await fetch(`${door.base}/v1/sing/file/${job}`, { method: "DELETE", headers: h }).catch(() => {});   // nothing kept there
    Object.assign(s, { state: "ready", made: new Date().toISOString(), seconds: st.seconds, bytes: statSync(this.path(s.id)).size, played: null });
    delete s.error; delete s.job;
    this.save();
    this.prune();
  }
  /** Past the limit, the oldest unplayed go first; any can be made again. */
  prune(): string[] {
    const gone: string[] = [];
    const ready = this.sung.filter((s) => s.state === "ready").sort((a, b) => (a.played ?? a.made ?? "").localeCompare(b.played ?? b.made ?? ""));
    for (const s of ready) {
      if (this.bytes() <= this.limit) break;
      rmSync(this.path(s.id), { force: true });
      this.sung = this.sung.filter((x) => x.id !== s.id);
      gone.push(s.id);
    }
    if (gone.length) this.save();
    return gone;
  }
}

// roverbyteseer's singing door: the setting `sing.url`, or the Tiiny's LiteLLM host on :4003; the key is LiteLLM's (tiiny.key)
export function singDoor(get: (k: string) => string | null): SingDoor | null {
  const set = (get("sing.url") ?? "").trim().replace(/\/+$/, "");
  let base = /^https?:\/\/[^\s/]+$/.test(set) ? set : "";
  if (!base) {
    try { const u = new URL(get("tiiny.url") ?? ""); if (u.port === "4000") base = `${u.protocol}//${u.hostname}:4003`; } catch { /* none */ }
  }
  return base ? { base, key: get("tiiny.key") ?? "" } : null;
}
