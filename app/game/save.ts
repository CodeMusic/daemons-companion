// The game's save on this device, and the companion's mirror of it (C-753: out of screens/game/Game.tsx).
import { Directory, File, Paths } from "expo-file-system";
import { sha1 } from "../../server/src/game/hash";
import { behind, mirrorChoice, savePoint, type SavePoint } from "../../server/src/game/mirror";
import { ALONE, api, TOKEN } from "../platform/net";

// the folder the game's own page and its ROM are in, which the page may read
export const gameDir = () => new Directory(Paths.document, "game");
// the page the game plays in, written beside the ROM: its address
export function writePage(html: string): string {
  const f = new File(gameDir(), "play.html");
  if (!f.exists) f.create();
  f.write(html);
  return f.uri;
}

export const saveFile = () => new File(Paths.document, "daemons.sav");
// C-188: paired with a companion (the Mac, the hub), the device's save is the real one and the companion keeps a mirror
// of it. `agreed` is the save both last held, so a SYNC the companion wrote since is taken back only while the device's
// save has not moved; when only the device's moved, it goes out (C-384); when both moved, the truth decides (C-365).
export const paired = () => !ALONE && !!TOKEN;
const agreedFile = () => new File(new Directory(Paths.document, "game"), "mirror.json");
export function agreed(): string { try { const f = agreedFile(); return f.exists ? String(JSON.parse(f.textSync()).sha1 ?? "") : ""; } catch { return ""; } }
function agree(s: string) { try { const f = agreedFile(); if (!f.exists) f.create(); f.write(JSON.stringify({ sha1: s })); } catch { /* asked again next time */ } }
// C-215: the companion refuses to mirror another game (a new game begun here, a testing build's): the device can keep it
// there as a save of its own instead, and once told to, keeps it each time it saves. `refused` hears the first refusal.
const keptFile = () => new File(new Directory(Paths.document, "game"), "kept.json");
function keeping(): boolean { try { const f = keptFile(); return f.exists && !!JSON.parse(f.textSync()).keep; } catch { return false; } }
export function keepHere(on: boolean) { try { const f = keptFile(); if (!f.exists) f.create(); f.write(JSON.stringify({ keep: on })); } catch { /* asked again */ } }
export const keepThere = (b64: string) => api("/api/saves/keep", { b64, label: "This device's other game" });   // DRAFT
// C-838: two saves of one game, one behind the other, where going on would lose play: nothing is replaced until the player
// has been shown both and chosen (Game.tsx asks). While it is open the mirror waits; a choice, or the app opened again, ends it
export type TwoSaves = { mine: SavePoint; theirs: SavePoint };
let open: TwoSaves | null = null;
const hearers = new Set<(t: TwoSaves | null) => void>();
const ask = (t: TwoSaves | null) => { open = t; hearers.forEach((h) => h(t)); };
export const twoSaves = () => open;
export function onTwoSaves(h: (t: TwoSaves | null) => void) { hearers.add(h); return () => { hearers.delete(h); }; }
// The companion's, onto this device -- this device's own in the companion's trail first, or it is not replaced
export async function takeTheirs() {
  const m = await api<{ sha1: string; b64: string }>("/api/save/mirror"), f = saveFile();
  if (f.exists) await api("/api/saves/history", { b64: b64Of(f.bytesSync()), note: "this device's own: the player chose the companion's" });
  else f.create();
  f.write(bytesOf(m.b64)); agree(m.sha1); ask(null);
}
// This device's, to the companion, which keeps its own in the trail
export async function sendMine() {
  const got = (await api<{ sha1?: unknown }>("/api/save/mirror", { b64: b64Of(saveFile().bytesSync()), chosen: true }))?.sha1;
  if (typeof got !== "string" || !/^[0-9a-f]{40}$/.test(got)) throw new Error("The companion did not answer. Try again.");   // DRAFT
  agree(got); ask(null);
}
// true when the companion now holds this save as its mirror (C-261: then it may SYNC it)
export async function mirrorOut(b64: string, refused?: (b64: string, why: string) => void): Promise<boolean> {
  if (!paired()) return false;
  try {
    // C-364 (2026-11-30): only a companion naming the save it now holds took it -- an answer without one (a relay
    // answering for a companion it could not reach) said "Sent" while the hub never saw the save
    const got = (await api<{ sha1?: unknown }>("/api/save/mirror", { b64, base: agreed() || undefined }))?.sha1;
    if (typeof got !== "string" || !/^[0-9a-f]{40}$/.test(got)) return false;
    agree(got); return true;
  }
  catch (e) {                                             // the companion away, or its copy moved on (base: never undo a SYNC's writes): the next look settles it
    const why = (e as Error).message;
    if ((e as { code?: string }).code === "older") {     // C-838: behind the furthest the companion knows
      const mine = savePoint(bytesOf(b64));
      try { const theirs = savePoint(bytesOf((await api<{ b64: string }>("/api/save/mirror")).b64)); if (mine && theirs) ask({ mine, theirs }); } catch { /* away again: asked at the next save */ }
      return false;
    }
    if (!/another game/.test(why)) return false;
    if (keeping()) keepThere(b64).catch(() => { /* the next save tries again */ });
    else refused?.(b64, why);
    return false;
  }
}
// C-190 (the user, 2026-11-12, by multiple choice): THE HUB card's SEND THE SAVE NOW -- this device's save out to the paired
// companion at once, rather than at the game's next save. Out only, never back: the companion's copy is taken in only where
// the game starts (a running game would save over it), and mirrorOut's base still refuses a copy a SYNC has moved on, and
// another game (C-215). Every word DRAFT.
export async function sendSaveNow(): Promise<string> {
  if (!paired()) return "Not paired with a companion.";
  const f = saveFile();
  if (!f.exists) return "No game saved on this device yet.";
  const bytes = f.bytesSync();
  if (sha1(bytes) === agreed()) return "Already in step: the companion holds this save.";
  let refusal = "";
  const ok = await mirrorOut(b64Of(bytes), (_b64, why) => { refusal = why; });
  return ok ? "Sent: the companion now holds this device's save."
    : open ? "Not sent: the companion has a newer save of this game. Open GAME to choose between them."
    : refusal ? `Not sent: ${refusal}`
    : "Not sent: the companion has a newer copy (a SYNC), or it is away. Open GAME and it settles itself.";
}
export async function mirrorIn() {
  if (!paired() || open) return;
  try {
    const m = await api<{ sha1: string; b64: string; truth?: "companion" | "device" }>("/api/save/mirror");
    const f = saveFile(), mine = f.exists ? sha1(f.bytesSync()) : "", last = agreed();
    const choice = mirrorChoice(m.sha1, mine, last, m.truth ?? "device");   // an older companion: the device's, as it was
    if (choice === "same") agree(m.sha1);
    // C-838: both moved, and this device's is further on: the companion's would take play away, so the player is asked
    const mineAt = choice === "replace" ? savePoint(f.bytesSync()) : null, theirsAt = mineAt && savePoint(bytesOf(m.b64));
    if (mineAt && theirsAt && behind(theirsAt, mineAt)) return ask({ mine: mineAt, theirs: theirsAt });
    // C-365: both moved and the companion's is the truth -- this device's own goes into the companion's trail first
    // (C-364, THE ENGINE ROOM's SAVES), and only once it is safely there is it replaced
    if (choice === "replace") await api("/api/saves/history", { b64: b64Of(f.bytesSync()), note: "this device's own, replaced by the companion's" });
    if (choice === "take" || choice === "replace") { if (!f.exists) f.create(); f.write(bytesOf(m.b64)); agree(m.sha1); }
  } catch { /* no mirror yet, or the companion away: the device's save as it is */ }
}

export function bytesOf(b64: string) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
export function b64Of(u: Uint8Array) {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
