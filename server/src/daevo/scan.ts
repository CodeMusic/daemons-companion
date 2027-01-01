// BRAIN: none -- files: an offered folder walked, and each new video's facts read once with ffprobe
// A worker's only: never imported by the hub's request path, party.ts, tvs.ts or facts.ts.
// C-860: it only reads the folder, and a folder that cannot be read or is empty never empties the hub's list.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, statSync, type Dirent } from "node:fs";
import { join, resolve } from "node:path";
import { VIDEO_FILE, factsOf, type Facts } from "./facts.js";
import { FACTS_MOST, GONE_MOST, OFFER_MOST, PATH_MOST, type Held } from "./library.js";

export const FOUND_FFPROBE = ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe"].find(existsSync);
export const DEPTH_MOST = 8, PROBE_MS = 60_000;
const REST_MS = 15_000, JSON_MOST = 16 * 1024 * 1024;

/** every video file under `dir`, paths relative to it with "/" between parts; null when `dir` cannot be read.
    `skipped` is given the paths inside it that could not be looked at. */
export function walk(dir: string, skipped?: string[]): Held[] | null {
  const found: Held[] = [];
  const into = (parts: string[]): boolean => {
    let entries: Dirent[];
    try { entries = readdirSync(join(dir, ...parts), { withFileTypes: true }); }
    catch { if (parts.length) skipped?.push(parts.join("/")); return false; }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const at = [...parts, e.name], path = at.join("/");
      if (e.isDirectory()) { if (parts.length < DEPTH_MOST) into(at); else skipped?.push(path); continue; }
      if (!e.isFile() || !VIDEO_FILE.test(e.name) || path.length > PATH_MOST) continue;   // the hub refuses a longer path
      try {
        const s = statSync(join(dir, ...at));
        found.push({ path, size: s.size, mtime: Math.max(0, Math.round(s.mtimeMs)) });   // and a time before 1970
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") skipped?.push(path);   // ENOENT: gone since it was listed
      }
    }
    return true;
  };
  return into([]) ? found : null;
}

const ask = (ffprobe: string, args: string[]) => new Promise<unknown>((done) =>
  execFile(ffprobe, ["-v", "error", "-print_format", "json", ...args], { timeout: PROBE_MS, killSignal: "SIGKILL", maxBuffer: JSON_MOST },
    (err, out) => {
      try { done(err ? null : JSON.parse(out)); } catch { done(null); }
    }));

/** a file's facts from ffprobe, or null when it cannot be read as a video */
export async function probe(file: string, ffprobe = FOUND_FFPROBE ?? "ffprobe"): Promise<Facts | null> {
  const full = resolve(file);   // a relative name with a colon would be read as a protocol
  const streams = await ask(ffprobe, ["-show_format", "-show_streams", full]);
  if (streams === null) return null;
  const frame = await ask(ffprobe, ["-select_streams", "v:0", "-read_intervals", "%+#1", "-show_frames",
    "-show_entries", "frame=side_data_list", full]);
  return factsOf(streams, frame);
}

export type Hub = { held: () => Promise<Held[]>; offer: (add: unknown[], gone: string[]) => Promise<unknown> };
export type Scanned = { seen: number; added: number; gone: number; failed: number; skipped: string | null };

export async function scanOnce(o: { dir: string; hub: Hub; probe?: (file: string) => Promise<Facts | null>; rest?: () => boolean; log?: (line: string) => void }): Promise<Scanned> {
  const look = o.probe ?? ((file: string) => probe(file));
  const skip = (seen: number, why: string): Scanned => {
    o.log?.(`daevo: nothing sent, ${why}`);   // DRAFT
    return { seen, added: 0, gone: 0, failed: 0, skipped: why };
  };
  const unseen: string[] = [];
  const files = walk(o.dir, unseen);
  if (!files) return skip(0, "the folder cannot be read");   // DRAFT
  const held = new Map((await o.hub.held()).map((h) => [h.path, h]));
  if (!files.length && held.size) return skip(0, "the folder is empty and the hub holds videos from it");   // DRAFT

  let batch: (Held & { facts: Facts })[] = [], added = 0, failed = 0;
  const unread: string[] = [];
  const send = async () => {
    if (!batch.length) return;
    await o.hub.offer(batch, []);
    added += batch.length;
    batch = [];
  };
  for (const file of files) {
    const old = held.get(file.path);
    if (old && old.size === file.size && old.mtime === file.mtime) continue;
    while (o.rest?.()) await new Promise((later) => setTimeout(later, REST_MS));
    const facts = await look(join(o.dir, file.path));
    if (facts && JSON.stringify(facts).length <= FACTS_MOST) {
      batch.push({ ...file, facts });
      if (batch.length === OFFER_MOST) await send();
      continue;
    }
    failed++;
    o.log?.(facts ? `daevo: too many facts to offer ${file.path}` : `daevo: could not read ${file.path}`);   // DRAFT
    if (old) unread.push(file.path);
  }
  await send();

  const seen = new Set(files.map((f) => f.path));
  const hidden = (path: string) => unseen.some((u) => path === u || path.startsWith(`${u}/`));
  const gone = [...[...held.keys()].filter((p) => !seen.has(p) && !hidden(p)), ...unread];
  for (let i = 0; i < gone.length; i += GONE_MOST) await o.hub.offer([], gone.slice(i, i + GONE_MOST));
  return { seen: files.length, added, gone: gone.length, failed, skipped: null };
}
