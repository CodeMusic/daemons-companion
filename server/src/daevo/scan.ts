// BRAIN: none -- files: an offered folder walked, and each new video's facts read once with ffprobe
// A worker's only: never imported by the hub's request path, party.ts, tvs.ts or facts.ts.
// C-860: it only reads the folder, and a folder that cannot be read or is empty never empties the hub's list.
import { execFile } from "node:child_process";
import { existsSync, type Dirent } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { FACTS_VERSION, VIDEO_FILE, factsOf, type Facts } from "./facts.js";
import { FACTS_MOST, GONE_MOST, OFFER_MOST, PATH_MOST, type Held } from "./library.js";

export const FOUND_FFPROBE = ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe"].find(existsSync);
export const DEPTH_MOST = 8, PROBE_MS = 60_000;
const REST_MS = 15_000, JSON_MOST = 16 * 1024 * 1024;
const FIRST_MS = 10_000, HUB_MS = 60_000;
export const DISK_MS = 30_000, LOOK_MS = 2 * PROBE_MS + DISK_MS;

// A share that stops answering holds one of the few threads node reads disks with until it answers,
// so nothing more is asked of the disk while one call is still out.
export class Late extends Error { constructor() { super("the folder did not answer"); } }   // DRAFT
let out = 0;
export const stillOut = () => out > 0;
export function timely<T>(call: Promise<T>, ms = DISK_MS): Promise<T> {
  return new Promise<T>((done, fail) => {
    const timer = setTimeout(() => {
      out++;
      void call.catch(() => {}).finally(() => { out--; });
      fail(new Late());
    }, ms);
    call.then((v) => { clearTimeout(timer); done(v); }, (e) => { clearTimeout(timer); fail(e); });
  });
}
const late = (e: unknown) => { if (e instanceof Late) throw e; };
type Found = Omit<Held, "version">;
const EVERY_MIN = 30, EVERY_LEAST = 5, EVERY_MOST = 35_791;   // a longer timer fires at once

/** every video file under `dir`, paths relative to it with "/" between parts; null when `dir` cannot be read.
    `skipped` is given the paths inside it that could not be looked at, `empty` the folders inside it with no video
    anywhere under them.
    Throws Late when the disk stops answering. */
export async function walk(dir: string, skipped?: string[], empty?: string[]): Promise<Found[] | null> {
  const found: Found[] = [];
  const into = async (parts: string[]): Promise<boolean> => {
    let entries: Dirent[];
    try { entries = await timely(readdir(join(dir, ...parts), { withFileTypes: true })); }
    catch (e) { late(e); if (parts.length) skipped?.push(parts.join("/")); return false; }
    const before = found.length;
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const at = [...parts, e.name], path = at.join("/");
      if (e.isDirectory()) { if (parts.length < DEPTH_MOST) await into(at); else skipped?.push(path); continue; }
      if (!e.isFile() || !VIDEO_FILE.test(e.name) || path.length > PATH_MOST) continue;   // the hub refuses a longer path
      try {
        const s = await timely(stat(join(dir, ...at)));
        found.push({ path, size: s.size, mtime: Math.max(0, Math.round(s.mtimeMs)) });   // and a time before 1970
      } catch (e) { late(e); skipped?.push(path); }   // listed and then not there may be a lost drive
    }
    if (parts.length && found.length === before) empty?.push(parts.join("/"));
    return true;
  };
  return await into([]) ? found : null;
}

/** ffprobe did not get to say anything of the file: it could not be started, or was stopped */
export class Unread extends Error {}
/** null: ffprobe ran and would not read the file */
const ask = (ffprobe: string, args: string[]) => new Promise<unknown>((done, fail) =>
  execFile(ffprobe, ["-v", "error", "-print_format", "json", ...args], { timeout: PROBE_MS, killSignal: "SIGKILL", maxBuffer: JSON_MOST },
    (err, out) => {
      if (err && (typeof err.code !== "number" || err.killed || err.signal)) return fail(new Unread(String(err.code ?? err.signal)));
      try { done(err ? null : JSON.parse(out)); } catch { done(null); }
    }));

/** a file's facts from ffprobe, or null when ffprobe says it is not a video it can read. Throws Unread. */
export async function probe(file: string, ffprobe = FOUND_FFPROBE ?? "ffprobe"): Promise<Facts | null> {
  const full = resolve(file);   // a relative name with a colon would be read as a protocol
  const streams = await ask(ffprobe, ["-show_format", "-show_streams", full]);
  if (streams === null) return null;
  // V: the first video stream that is not an attached picture
  const frame = await ask(ffprobe, ["-select_streams", "V:0", "-read_intervals", "%+#1", "-show_frames",
    "-show_entries", "frame=side_data_list", full]).catch(() => null);
  return factsOf(streams, frame);
}

export type Hub = { held: () => Promise<Held[]>; offer: (add: unknown[], gone: string[]) => Promise<unknown> };
export type Scanned = { seen: number; added: number; gone: number; failed: number; skipped: string | null };

const deviceOf = async (path: string) => { try { return (await timely(stat(path))).dev; } catch (e) { late(e); return null; } };
const canList = async (dir: string) => { try { await timely(readdir(dir)); return true; } catch (e) { late(e); return false; } };

export async function scanOnce(o: { dir: string; hub: Hub; probe?: (file: string) => Promise<Facts | null>; rest?: () => boolean; log?: (line: string) => void }): Promise<Scanned> {
  const probing = o.probe ?? ((file: string) => probe(file));
  // an ffprobe held by a disk that stopped answering may never end
  const look = (file: string) => new Promise<Facts | null>((done, fail) => {
    const timer = setTimeout(() => fail(new Late()), LOOK_MS);
    probing(file).then(done, fail).finally(() => clearTimeout(timer));
  });
  const skip = (seen: number, why: string): Scanned => {
    o.log?.(`daevo: nothing sent, ${why}`);   // DRAFT
    return { seen, added: 0, gone: 0, failed: 0, skipped: why };
  };
  if (stillOut()) return skip(0, "the folder has not answered since an earlier scan");   // DRAFT
  const unseen = new Set<string>(), skipped: string[] = [], empty: string[] = [];
  let seen = 0, added = 0, failed = 0;
  let batch: (Held & { facts: Facts })[] = [];
  const send = async () => {
    if (!batch.length) return;
    const sent = batch;
    batch = [];
    const answer = await o.hub.offer(sent, []) as { kept?: unknown } | undefined;
    const kept = typeof answer?.kept === "number" ? answer.kept : sent.length;
    if (kept < sent.length) o.log?.(`daevo: the hub refused ${sent.length - kept} of ${sent.length} videos`);   // DRAFT
    added += kept; failed += sent.length - kept;
  };
  try {
    const device = await deviceOf(o.dir);
    const files = await walk(o.dir, skipped, empty);
    if (!files) return skip(0, "the folder cannot be read");   // DRAFT
    seen = files.length;
    const held = new Map((await o.hub.held()).map((h) => [h.path, h]));
    if (!files.length && held.size) return skip(0, "the folder is empty and the hub holds videos from it");   // DRAFT
    for (const path of skipped) unseen.add(path);
    const parents = (path: string) => path.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"));
    const holding = new Set([...held.keys()].flatMap(parents));
    // a drive that is not mounted leaves its folder there with no video in it
    for (const e of empty) if (holding.has(e)) {
      if (!unseen.has(e) && !parents(e).some((p) => unseen.has(p))) o.log?.(`daevo: ${e} holds no video and the hub holds videos from it, so none of them is let go`);   // DRAFT
      unseen.add(e);
    }

    const unread: string[] = [];
    for (const file of files) {
      const old = held.get(file.path);
      const same = old !== undefined && old.size === file.size && old.mtime === file.mtime;
      // a hub from before there were versions says none: its facts stay
      if (same && (old.version === undefined || old.version === FACTS_VERSION)) continue;
      while (o.rest?.()) await new Promise((later) => setTimeout(later, REST_MS));
      let facts: Facts | null;
      try { facts = await look(join(o.dir, file.path)); }
      catch (e) {
        if (!(e instanceof Unread)) throw e;
        failed++; unseen.add(file.path);
        o.log?.(`daevo: ffprobe could not look at ${file.path}`);   // DRAFT
        continue;
      }
      if (facts && JSON.stringify(facts).length <= FACTS_MOST) {
        batch.push({ ...file, facts, version: FACTS_VERSION });
        if (batch.length === OFFER_MOST) await send();
        continue;
      }
      if (!facts && await deviceOf(join(o.dir, file.path)) === null) { unseen.add(file.path); continue; }   // not looked at
      failed++;
      o.log?.(facts ? `daevo: too many facts to offer ${file.path}` : `daevo: could not read ${file.path}`);   // DRAFT
      if (old && !same) unread.push(file.path);   // the file the hub has facts of is still the one there
    }
    await send();

    const there = new Set(files.map((f) => f.path));
    const hidden = (path: string) => unseen.has(path) || parents(path).some((p) => unseen.has(p));
    const gone = [...[...held.keys()].filter((p) => !there.has(p) && !hidden(p)), ...unread];
    if (gone.length && !(await canList(o.dir) && await deviceOf(o.dir) === device)) {
      const why = "the folder was lost during the scan, so nothing was let go";   // DRAFT
      o.log?.(`daevo: ${why}`);   // DRAFT
      return { seen, added, gone: 0, failed, skipped: why };
    }
    for (let i = 0; i < gone.length; i += GONE_MOST) await o.hub.offer([], gone.slice(i, i + GONE_MOST));
    return { seen, added, gone: gone.length, failed, skipped: null };
  } catch (e) {
    if (!(e instanceof Late)) throw e;
    await send().catch(() => {});   // what was read is still true
    o.log?.(`daevo: ${e.message}, so nothing was let go`);   // DRAFT
    return { seen, added, gone: 0, failed, skipped: e.message };
  }
}

/** MESH_MEDIA_EVERY_MIN: the minutes between scans */
export function everyMinutes(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.max(n, EVERY_LEAST), EVERY_MOST) : EVERY_MIN;
}

/** the hub's library as one node asks it, with that node's paired key */
export function hubFor(o: { hub: string; key: string; node: string; name: string; fetch?: typeof fetch }): Hub {
  if (!o.node) throw new Error("daevo: a node id is needed");   // DRAFT
  const ask = async (path: string, body?: unknown): Promise<any> => {
    const auth = { authorization: `Bearer ${o.key}` };
    const r = await (o.fetch ?? fetch)(`${o.hub}/api/daevo/library/${path}`, { signal: AbortSignal.timeout(HUB_MS),
      ...(body === undefined ? { headers: auth } : { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) }) });
    if (!r.ok) throw new Error(`the hub answered ${r.status} to library/${path.split("?")[0]}`);   // DRAFT
    return r.json();
  };
  return {
    held: async () => (await ask(`held?node=${encodeURIComponent(o.node)}`)).held,
    offer: (add, gone) => ask("offer", { node: o.node, name: o.name, add, gone }),
  };
}

/** a node's scans, one after another: the next is timed from the end of the last, and one that throws is tried again */
export async function keepScanning(o: { dir: string; hub: Hub; minutes: number; ffprobe: string | undefined;
  probe?: (file: string) => Promise<Facts | null>; rest?: () => boolean; log: (line: string) => void }): Promise<void> {
  const { ffprobe } = o;
  // unread files would be let go from the hub, so without ffprobe nothing is scanned
  if (!ffprobe) return o.log("daevo: the films cannot be read without ffprobe, so nothing is scanned");   // DRAFT
  const look = o.probe ?? ((file: string) => probe(file, ffprobe));
  for (let wait = FIRST_MS; ; wait = o.minutes * 60_000) {
    await new Promise((later) => setTimeout(later, wait));
    try {
      const r = await scanOnce({ dir: o.dir, hub: o.hub, probe: look, rest: o.rest, log: o.log });
      if (!r.skipped) o.log(`daevo: ${r.seen} videos seen, added ${r.added}, gone ${r.gone}, unread ${r.failed}`);   // DRAFT
    } catch (e) { o.log(`daevo: the scan stopped, ${(e as Error).message}`); }   // DRAFT
  }
}
