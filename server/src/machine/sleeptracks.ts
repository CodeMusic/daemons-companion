// BRAIN: none -- a shelf of sleep pieces made at the music door, three files each
// The hub's only (it runs ffmpeg and keeps files): never imported by core.ts or routes.ts.
// C-334: sleep sounds, made and kept. A recipe (sleepsound.ts, from the daemon's context) is sent to roverbyteseer's
// keyed door to ACE-Step (seer/sleep-sounds, :4002), which answers with a piece already made to loop without
// a seam. The hub keeps each piece in three files, each for one player:
//
//   phone.m4a        AAC, 44.1 kHz stereo, ~96 kb/s -- the app loops it for thirty minutes, fading over the last ten
//   watch.wav        PCM, 16 kHz mono, 16-bit -- the T-Watch Ultra copies it to its card and plays it from there
//   watch-adpcm.wav  IMA ADPCM, 16 kHz mono, a quarter the size -- for a watch that would rather decode than store
//
// A piece is named by its recipe's KEY: the same context finds the piece already made; a changed one makes a new piece.
// At most KEEP pieces a daemon are kept, the oldest let go. One piece is made at a time (ACE-Step has one queue).
// Ids are random (a file is fetched by an id nobody can guess, as a voice is: api.ts DEVICE_DOOR).
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ffmpeg } from "./sleepexport.js";   // C-360: through THE MESH
import type { SleepRecipe } from "../psyche/sleepsound.js";
import { SONGGEN, type Lanes, type Turn } from "./musicsets.js";

export type SleepTrack = {
  id: string; key: string; species: number; nickname: string;
  caption: string; bpm: number; keyscale: string; said: string;
  state: "waiting" | "making" | "ready" | "failed"; error?: string;
  method?: "sunlight" | "twilight";               // C-843: twilight waits for the night set and is made by SongGeneration
  length?: number; seed?: number;                 // what a waiting piece is asked with again after a restart
  job?: string;                                     // roverbyteseer's job, while it is being made (a restart waits on it again)
  asked: string; made?: string; seconds?: number;
  bytes?: { phone: number; watch: number; watchAdpcm: number };
  // C-358: who asked for it (a phone's own name, or the device's id), and its cover -- a title and a painting the daemon
  // made of it (THE EASEL's pipeline), kept as cover.png beside the piece
  by?: string; device?: string; title?: string; about?: string; cover?: "painting" | "ready" | "failed";
  types?: string[]; category?: string;
  under?: boolean;                                  // C-849: an ambient piece, its voice softened under the mix
  where?: string;                                   // where the door made it (the Tiiny, its night model, roverbyteseer)
};
export const SLEEP_FILES = { "phone.m4a": "audio/mp4", "watch.wav": "audio/wav", "watch-adpcm.wav": "audio/wav" } as const;
export type SleepFile = keyof typeof SLEEP_FILES;
export type SleepDoor = { base: string; key: string };   // roverbyteseer's sleep door and a key LiteLLM takes
const KEEP = 40;   // C-358: the hub keeps every piece (the user: "stored and served from the hub"); forty a daemon at most
const WAIT_MS = 30 * 60000;


export class SleepTracks {
  private tracks: SleepTrack[] = [];
  private busy: Promise<unknown> = Promise.resolve();
  private making = new Set<Promise<unknown>>();   // C-843: twilight pieces being made (not those waiting for the night)
  // C-360: told when a piece is made (its cover is painted then, never while the music maker works); and the queue's
  // end, so other heavy work on the same machine can wait for it
  ready: ((t: SleepTrack) => void) | null = null;
  idle(): Promise<unknown> { return Promise.all([this.busy, ...this.making]).catch(() => {}); }
  constructor(readonly dir: string, private door: () => SleepDoor | null,
              private wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), private pollMs = 5000,
              private lanes: Lanes | null = null, readonly keep = KEEP) {
    mkdirSync(dir, { recursive: true });
    try { this.tracks = JSON.parse(readFileSync(join(dir, "tracks.json"), "utf8")); } catch { this.tracks = []; }
    // a piece left making when the server stopped: wait on its job again (a deploy restarts the hub often); one never
    // sent to roverbyteseer is not coming, so it may be asked again
    for (const t of this.tracks.filter((t) => t.cover === "painting")) delete t.cover;   // C-358: painted again when next listed
    for (const t of this.tracks.filter((t) => t.state === "making")) {
      if (!t.job) { Object.assign(t, { state: "failed", error: "the server restarted" }); continue; }
      this.queue(t, () => this.finish(t, t.job!, null));
    }
    for (const t of this.tracks.filter((t) => t.state === "waiting"))
      this.twilight(t, { key: t.key, caption: t.caption, bpm: t.bpm, keyscale: t.keyscale, seconds: t.length ?? 300 } as SleepRecipe, t.seed);
    this.save();
  }
  private save() {
    writeFileSync(join(this.dir, "tracks.json.tmp"), JSON.stringify(this.tracks, null, 1));
    renameSync(join(this.dir, "tracks.json.tmp"), join(this.dir, "tracks.json"));
  }
  list(species?: number | null): SleepTrack[] {
    return this.tracks.filter((t) => species == null || t.species === species).sort((a, b) => b.asked.localeCompare(a.asked));
  }
  byId(id: string): SleepTrack | undefined { return /^[0-9a-f]{32}$/.test(id) ? this.tracks.find((t) => t.id === id) : undefined; }
  file(id: string, name: string): string | null {
    const t = this.byId(id);
    if (!t || t.state !== "ready" || !(name in SLEEP_FILES)) return null;
    const f = join(this.dir, t.id, name);
    return existsSync(f) ? f : null;
  }
  // the piece for this recipe: kept, being made, or asked for now. `again` makes a new one for the same context.
  ask(r: SleepRecipe, who: { species: number; nickname: string; said: string; by?: string; device?: string; types?: string[]; category?: string },
      again = false, method: "sunlight" | "twilight" = "sunlight"): SleepTrack {
    const have = this.tracks.find((t) => t.key === r.key && t.state !== "failed");
    if (have && !(again && have.state === "ready")) return have;
    if (!this.door()) throw new Error("No music maker is set up (roverbyteseer's sleep door).");   // DRAFT
    for (const t of this.tracks.filter((t) => t.key === r.key && t.state === "failed")) this.drop(t);
    const t: SleepTrack = { id: randomBytes(16).toString("hex"), key: r.key, species: who.species, nickname: who.nickname,
                            caption: r.caption, bpm: r.bpm, keyscale: r.keyscale, said: who.said, state: "making", asked: new Date().toISOString(),
                            ...(who.by ? { by: who.by } : {}), ...(who.device ? { device: who.device } : {}),
                            ...(who.types ? { types: who.types } : {}), ...(who.category ? { category: who.category } : {}),
                            ...(r.under ? { under: true } : {}) };
    this.tracks.push(t);
    this.save();
    const seed = again ? undefined : r.seed;
    if (method === "twilight" && this.lanes) { this.twilight(t, r, seed); return t; }
    this.queue(t, () => this.make(t, r, seed));
    return t;
  }
  // C-358: a piece's cover and words, once painted
  patch(id: string, fields: Partial<Pick<SleepTrack, "title" | "about" | "cover">>): SleepTrack | undefined {
    const t = this.byId(id);
    if (!t) return undefined;
    Object.assign(t, fields);
    this.save();
    return t;
  }
  setCover(id: string, png: Uint8Array) {
    const t = this.byId(id);
    if (!t) return;
    mkdirSync(join(this.dir, t.id), { recursive: true });
    writeFileSync(join(this.dir, t.id, "cover.png.part"), png);
    renameSync(join(this.dir, t.id, "cover.png.part"), join(this.dir, t.id, "cover.png"));
    t.cover = "ready";
    this.save();
  }
  coverFile(id: string): string | null {
    const t = this.byId(id), f = t ? join(this.dir, t.id, "cover.png") : "";
    return f && existsSync(f) ? f : null;
  }
  // C-361: a piece let go from the hub -- its files, exports and cover with it
  forget(id: string): boolean {
    const t = this.byId(id);
    if (!t || t.state === "making" || t.state === "waiting") return false;
    this.drop(t);
    this.save();
    return true;
  }
  folder(id: string): string | null { const t = this.byId(id); return t ? join(this.dir, t.id) : null; }
  private queue(t: SleepTrack, work: () => Promise<void>) {
    this.busy = this.busy.then(work).catch((e) => {
      Object.assign(t, { state: "failed", error: String((e as Error)?.message ?? e).slice(0, 160) });
      delete t.job;
      this.save();
    });
  }
  // C-843: waits its turn in the night lane, which holds the night set until the piece is made
  private twilight(t: SleepTrack, r: SleepRecipe, seed?: number) {
    Object.assign(t, { state: "waiting", method: "twilight", length: r.seconds, ...(seed != null ? { seed } : {}) });
    this.save();
    this.lanes!.turn("night", Date.parse(t.asked) || Date.now(), { stays: !!t.under }).then((turn) => {
      Object.assign(t, { state: "making", method: turn.as === "night" ? "twilight" : "sunlight" });   // made by day if the night passed
      this.save();
      const p = this.make(t, r, seed, turn).catch((e) => {
        Object.assign(t, { state: "failed", error: String((e as Error)?.message ?? e).slice(0, 160) });
        delete t.job;
        this.save();
      }).finally(() => { this.making.delete(p); turn(); });
      this.making.add(p);
    });
  }
  private drop(t: SleepTrack) {
    rmSync(join(this.dir, t.id), { recursive: true, force: true });
    this.tracks = this.tracks.filter((x) => x !== t);
  }
  private async make(t: SleepTrack, r: SleepRecipe, seed?: number, turn?: Turn) {
    const door = this.door();
    if (!door) throw new Error("No music maker is set up.");   // DRAFT
    const h = { authorization: `Bearer ${door.key}`, "content-type": "application/json" };
    const asked = await fetch(`${door.base}/v1/sleep/make`, { method: "POST", headers: h,
      body: JSON.stringify({ caption: r.caption, seconds: r.seconds, bpm: r.bpm, keyscale: r.keyscale, ...(seed != null ? { seed } : {}),
                            ...(turn?.as === "night" ? { tiiny: SONGGEN, here: false } : {}), ...(t.under ? { under: true } : {}) }) });
    if (!asked.ok) throw new Error(`roverbyteseer said ${asked.status}`);
    const { job } = await asked.json() as { job: string };
    t.job = job;
    this.save();
    await this.finish(t, job, r.seconds);
  }
  private async finish(t: SleepTrack, job: string, seconds: number | null) {
    const door = this.door();
    if (!door) throw new Error("No music maker is set up.");   // DRAFT
    const h = { authorization: `Bearer ${door.key}`, "content-type": "application/json" };
    const out = join(this.dir, t.id), src = join(out, "source.flac");
    // the piece is fetched whole (written aside, then renamed) before anything else; a restart that finds it here
    // converts it again without asking roverbyteseer, whose copy goes only once the hub's own files are made
    if (!existsSync(src)) {
      const until = Date.now() + WAIT_MS;
      let st: { state: string; error?: string; seconds?: number; where?: string } = { state: "queued" };
      while (Date.now() < until) {
        await this.wait(this.pollMs);
        const q = await fetch(`${door.base}/v1/sleep/job/${job}`, { headers: h });
        if (!q.ok) throw new Error(`roverbyteseer lost the piece (${q.status})`);
        st = await q.json() as typeof st;
        if (st.state === "done" || st.state === "failed") break;
      }
      if (st.state !== "done") throw new Error(st.error ?? "the piece took too long");
      t.seconds = st.seconds ?? seconds ?? undefined;
      if (st.where) t.where = st.where;
      const got = await fetch(`${door.base}/v1/sleep/file/${job}.flac`, { headers: h });
      if (!got.ok) throw new Error(`roverbyteseer kept no file (${got.status})`);
      mkdirSync(out, { recursive: true });
      writeFileSync(`${src}.part`, Buffer.from(await got.arrayBuffer()));
      renameSync(`${src}.part`, src);
      this.save();
    }
    // C-360: the three made on THE MESH (one job, so the piece travels once), wherever has the most potential free now
    await ffmpeg(["-i", "@in:source", "-c:a", "aac", "-b:a", "96k", "-ar", "44100", "-movflags", "+faststart", "-f", "mp4", "@out:phone",
                  "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "wav", "@out:watch",
                  "-ac", "1", "-ar", "16000", "-c:a", "adpcm_ima_wav", "-f", "wav", "@out:adpcm"],
                 { source: src }, { phone: join(out, "phone.m4a"), watch: join(out, "watch.wav"), adpcm: join(out, "watch-adpcm.wav") },
                 { title: `${t.nickname || "a daemon"}'s sleep sounds, for the phone and the watch`, expectMs: 60_000 });
    await fetch(`${door.base}/v1/sleep/file/${job}`, { method: "DELETE", headers: h }).catch(() => {});   // nothing kept there
    rmSync(src, { force: true });
    const size = (f: string) => statSync(join(out, f)).size;
    Object.assign(t, { state: "ready", made: new Date().toISOString(),
                       bytes: { phone: size("phone.m4a"), watch: size("watch.wav"), watchAdpcm: size("watch-adpcm.wav") } });
    delete t.error; delete t.job;
    // keep the newest `keep` of this daemon's
    for (const old of this.list(t.species).filter((x) => x.state === "ready").slice(this.keep)) this.drop(old);
    this.save();
    try { this.ready?.(t); } catch { /* its cover is painted when next listed */ }
  }
}

// roverbyteseer's sleep door: the setting `sleep.url`, or the Tiiny's LiteLLM host on :4002; the key is LiteLLM's (tiiny.key)
export function sleepDoor(get: (k: string) => string | null): SleepDoor | null {
  const set = (get("sleep.url") ?? "").trim().replace(/\/+$/, "");
  let base = /^https?:\/\/[^\s/]+$/.test(set) ? set : "";
  if (!base) {
    try { const u = new URL(get("tiiny.url") ?? ""); if (u.port === "4000") base = `${u.protocol}//${u.hostname}:4002`; } catch { /* none */ }
  }
  return base ? { base, key: get("tiiny.key") ?? "" } : null;
}
