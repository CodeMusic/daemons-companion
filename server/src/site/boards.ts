// C-475 (the user, 2026-11-22: could C-406 flash over the web browser, as other projects do): A BOARD FLASHED FROM A
// BROWSER (DRAFT) -- the hub's half. The page (server/admin/flash.js) asks the board what it is and reads its chip, its
// MAC and its flash; `decide` says what may be written to it, by the rules hub/boards.py keeps for a board on the
// computer's cable. The builds are the repository's `firmware` release (.github/workflows/firmware.yml): its manifest is
// asked for when a board is, and a build is fetched the first time it is wanted, checked by its SHA-256 and kept.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Store } from "../shared/store.js";

export const FIRMWARE_RELEASE = process.env.DAEMONS_FIRMWARE_RELEASE ?? "https://github.com/CodeMusic/daemons-companion/releases/download/firmware";

// A board's id (its HELLO, without the serial tail) -> its build, as boards.py's env_for: a longer kind is tried first
const KINDS: [string, string][] = [["t-embed", "t-embed"], ["t-watch-s3", "t-watch-s3"], ["t-watch-ultra", "t-watch-ultra"],
  ["t-glass", "t-glass"], ["t-deck", "t-deck"], ["t-display-amoled", "t-display-amoled"], ["t-display", "t-display-pro"],
  ["t5-epaper", "t5-epaper"], ["m5-sticks3", "m5-sticks3"], ["m5-stickc-pl", "m5-stickc-plus"], ["m5-cardputer", "m5-cardputer"],
  ["m5-cores3", "m5-cores3"], ["m5-dial", "m5-dial"], ["m5-core", "m5-core"], ["m5-fire", "m5-core"], ["m5go", "m5-core"], ["m5-tab5", "m5-tab5"]];
export const BUILDS = [...new Set(KINDS.map(([, env]) => env))];
export const envFor = (id: string): string | null => {
  const b = id.replace(/-[0-9a-f]{6}$/, "");
  return KINDS.find(([prefix]) => b.startsWith(prefix))?.[1] ?? null;
};

export type Build = { chip: string; flash: number; baud: number; file: string; size: number; sha256: string;
                      parts: { at: number; size: number; md5: string }[] };
export type Manifest = { commit: string; boards: Record<string, Build> };
// what the page read off the board: its MAC, its chip, its flash in MB, whether the USB is the chip's own (not a serial
// bridge's), and the id in its HELLO (null: it said nothing)
export type Board = { mac: string; chip: string; flash: number; native: boolean; said: string | null };

const norm = (serial: string) => serial.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
const isMac = (serial: string) => /^[0-9A-F]{12}$/.test(serial);

const NEVER = "engine.boards.never", KEPT = "engine.boards.flashed";
const read = <T>(s: Store, key: string): T | null => { try { return JSON.parse(s.getSetting(key) ?? "null"); } catch { return null; } };
// NEVER_FLASH is in .hub on the computer, so the hub learns it from what boards.py look prints: NEVER ["<serial>", ...]
export function learnNever(s: Store, output: string): boolean {
  const line = output.split("\n").filter((l) => l.startsWith("NEVER ")).pop();
  try {
    const list = JSON.parse(line?.slice(6) ?? "null");
    if (!Array.isArray(list) || !list.every((x) => typeof x === "string")) return false;
    s.setSetting(NEVER, JSON.stringify(list.map(norm).filter(Boolean)));
    return true;
  } catch { return false; }
}
export const never = (s: Store) => read<string[]>(s, NEVER);
export const kept = (s: Store) => read<Record<string, { id: string; env: string; at: string }>>(s, KEPT) ?? {};
export const keep = (s: Store, mac: string, id: string, env: string, now = new Date()) =>
  s.setSetting(KEPT, JSON.stringify({ ...kept(s), [norm(mac)]: { id, env, at: now.toISOString() } }));

// What to write to a board, or why not; `choose`: it says nothing, and these are the builds made for such a chip. Every word DRAFT.
export type Decision = { env: string } | { error: string; choose?: string[] };
export function decide(b: Board, asked: string | null, m: Manifest, neverSet: string[] | null, keptMap: Record<string, { env: string }>): Decision {
  const mac = norm(b.mac);
  if (!isMac(mac)) return { error: "refused: the board's MAC could not be read" };
  if (!neverSet) return { error: "refused: the hub has not heard which boards are never written to -- press LOOK in ON THE CABLE once, with THE HANDS awake" };
  if (neverSet.includes(mac)) return { error: "refused: this board is in NEVER_FLASH (.hub) -- it is never written to" };
  // behind a USB-serial chip a board's USB serial is the bridge's, which a browser cannot read: such an entry might be this one
  if (!b.native && neverSet.some((x) => !isMac(x))) return { error: "refused: NEVER_FLASH names a board by its USB chip's serial, which a browser cannot read -- flash this one ON THE CABLE" };
  if (asked && !BUILDS.includes(asked)) return { error: `refused: there is no build called ${asked}` };
  const own = b.said ? envFor(b.said) : null;
  if (b.said && !own) return { error: `refused: it says it is ${b.said}, which no build here is for` };
  if (own && asked && asked !== own) return { error: `refused: it says it is ${b.said} (build ${own}), not ${asked}` };
  const was = own ? null : keptMap[mac]?.env ?? null;
  if (was && asked && asked !== was) return { error: `refused: it says nothing, and was last flashed here as ${was}, not ${asked}` };
  const fits = (x: Build) => x.chip === b.chip && x.flash <= b.flash;
  const env = own ?? asked ?? was;
  if (!env) return { error: "it says nothing (no companion firmware yet?) -- name which board it is",
                     choose: Object.keys(m.boards).filter((e) => fits(m.boards[e])) };
  const build = m.boards[env];
  if (!build) return { error: `refused: there is no ${env} build for a browser -- flash it ON THE CABLE` };
  if (!fits(build)) return { error: `refused: ${env} is for an ${build.chip} with ${build.flash} MB, and this is an ${b.chip} with ${b.flash} MB` };
  return { env };
}

export function readBoard(x: any): Board | null {
  if (!x || typeof x.mac !== "string" || typeof x.chip !== "string" || !Number.isFinite(x.flash)) return null;
  if (x.said !== null && (typeof x.said !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(x.said))) return null;
  return { mac: x.mac, chip: x.chip, flash: x.flash, native: x.native === true, said: x.said };
}

const validBuild = (x: any): x is Build => x && typeof x.chip === "string" && Number.isFinite(x.flash) && Number.isFinite(x.baud) &&
  /^[0-9a-f]{64}$/.test(x.sha256) && /^firmware-[a-z0-9-]+\.bin$/.test(x.file) && Array.isArray(x.parts) && x.parts.length > 0 &&
  x.parts.every((p: any) => Number.isInteger(p.at) && p.at >= 0 && Number.isInteger(p.size) && p.size > 0 && /^[0-9a-f]{32}$/.test(p.md5)) &&
  x.parts.reduce((n: number, p: any) => n + p.size, 0) === x.size;

let held: { m: Manifest; at: number } | null = null;
export async function manifest(get: typeof fetch = fetch, now = Date.now()): Promise<Manifest> {
  if (held && now - held.at < 60_000) return held.m;
  const r = await get(`${FIRMWARE_RELEASE}/manifest.json`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`the firmware release said ${r.status}`);
  const m = await r.json() as Manifest;
  if (!/^[0-9a-f]{7,40}$/.test(m?.commit ?? "") || !m.boards || !Object.values(m.boards).every(validBuild)) throw new Error("the firmware release's manifest does not read");
  held = { m, at: now };
  return m;
}
export const forgetManifest = () => { held = null; };

// a build's bytes, kept in `dir` under their SHA-256; what no build in the manifest names any more is let go
export async function blob(dir: string, m: Manifest, env: string, get: typeof fetch = fetch): Promise<Buffer> {
  const b = m.boards[env], file = join(dir, `${b.sha256}.bin`);
  if (existsSync(file)) return readFileSync(file);
  const r = await get(`${FIRMWARE_RELEASE}/${b.file}`, { signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`the ${env} build said ${r.status}`);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== b.sha256) {
    forgetManifest();
    throw new Error("the build is not the one the manifest names (a new one may still be uploading) -- try again in a few minutes");
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.part`, bytes); renameSync(`${file}.part`, file);
  const wanted = new Set(Object.values(m.boards).map((x) => `${x.sha256}.bin`));
  for (const f of readdirSync(dir)) if (/^[0-9a-f]{64}\.bin$/.test(f) && !wanted.has(f)) rmSync(join(dir, f), { force: true });
  return bytes;
}
