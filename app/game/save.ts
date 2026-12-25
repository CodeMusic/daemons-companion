// The game's save on this device, and the companion's mirror of it (C-753: out of screens/game/Game.tsx).
import { Directory, File, Paths } from "expo-file-system";
import { type GameId, isTesting } from "../../server/src/game/games";
import { sha1 } from "../../server/src/game/hash";
import { readSave } from "../../server/src/game/save/reader";
import { behind, mirrorChoice, savePoint, whose, type SavePoint } from "../../server/src/game/mirror";
import { ALONE, api, TOKEN } from "../platform/net";
import { inGame, oneSave, placed, playingKey, put, saveFile, settlePlace, whereIs, type Where } from "./slots";   // C-837
export { gameDir, saveFile } from "./slots";

// the page the game plays in, written beside the ROM: its address. Each game's page asks for its own ROM by its own name,
// so nothing EmulatorJS keeps by itself is shared between two games (C-837)
export function writePage(html: string, game: GameId): string {
  const f = inGame("play.html");
  put(f, html.replace('EJS_gameUrl = "daemons.gba"', `EJS_gameUrl = "${game}.gba"`).replace('EJS_gameName = "daemons"', `EJS_gameName = "daemons-${game}"`));
  return f.uri;
}

// C-188: paired with a companion (the Mac, the hub), the device's save is the real one and the companion keeps a mirror
// of it. `agreed` is the save both last held, so a SYNC the companion wrote since is taken back only while the device's
// save has not moved; when only the device's moved, it goes out (C-384); when both moved, the truth decides (C-365).
export const paired = () => !ALONE && !!TOKEN;
// C-837: every word to the companion is at the game's own address once the one save has its place (a companion older than
// that has no such address, so it never takes one game's save for another's); before, the one save's. Each function here
// is told its game, or takes the one playing, ONCE at its start: a game changed while the companion answers gets nothing
const urlOf = (w: Where) => (w.game ? `/api/save/games/${w.game}` : "/api/save/mirror");
const named = (w: Where) => (w.game ? { game: w.game } : {});
// true when this game is the one the companion follows: only its saves are SYNCed
export const followed = (game = playingKey()) => { const p = placed(); return !p || p.follow === game; };
const lastOf = (w: Where): string => { try { return w.agreed.exists ? String(JSON.parse(w.agreed.textSync()).sha1 ?? "") : ""; } catch { return ""; } };
export const agreed = (game = playingKey()) => lastOf(whereIs(game));
function agree(w: Where, s: string) { try { put(w.agreed, JSON.stringify({ sha1: s })); } catch { /* asked again next time */ } }
// C-215: the companion refuses to mirror another game (a new game begun here, a testing build's): the device can keep it
// there as a save of its own instead, and once told to, keeps it each time it saves. `refused` hears the first refusal.
const keptFile = () => new File(new Directory(Paths.document, "game"), "kept.json");
function keeping(): boolean { try { const f = keptFile(); return f.exists && !!JSON.parse(f.textSync()).keep; } catch { return false; } }
export function keepHere(on: boolean) { try { const f = keptFile(); if (!f.exists) f.create(); f.write(JSON.stringify({ keep: on })); } catch { /* asked again */ } }
export const keepThere = (b64: string) => api("/api/saves/keep", { b64, label: "This device's other game" });   // DRAFT
// C-838: two saves of one game, one behind the other, where going on would lose play: nothing is replaced until the player
// has been shown both and chosen (Game.tsx asks). While it is open the mirror waits; a choice, or the app opened again, ends it
// C-837: of one game, kept by it, and answered for it alone. `apart`: not one behind the other but two adventures
export type TwoSaves = { mine: SavePoint; theirs: SavePoint; apart?: true };
const open = new Map<GameId | null, TwoSaves>();
const hearers = new Set<() => void>();
const ask = (w: Where, t: TwoSaves | null) => { if (t) open.set(w.game, t); else open.delete(w.game); hearers.forEach((h) => h()); };
export const twoSaves = (game = playingKey()): TwoSaves | null => open.get(whereIs(game).game) ?? null;
export function onTwoSaves(h: () => void) { hearers.add(h); return () => { hearers.delete(h); }; }
// The companion's, onto this device -- this device's own in the companion's trail first, or it is not replaced
export async function takeTheirs(game = playingKey()) {
  const w = whereIs(game), m = await api<{ sha1: string; b64: string }>(urlOf(w));
  if (w.save.exists) await api("/api/saves/history", { b64: b64Of(w.save.bytesSync()), note: "this device's own: the player chose the companion's", ...named(w) });
  w.keep(bytesOf(m.b64)); agree(w, m.sha1); ask(w, null);
}
// This device's, to the companion, which keeps its own in the trail
export async function sendMine(game = playingKey()) {
  const w = whereIs(game), over = open.get(w.game)?.apart ? { startOver: true } : {};
  const got = (await api<{ sha1?: unknown }>(urlOf(w), { b64: b64Of(w.save.bytesSync()), chosen: true, ...over }))?.sha1;
  if (typeof got !== "string" || !/^[0-9a-f]{40}$/.test(got)) throw new Error("The companion did not answer. Try again.");   // DRAFT
  agree(w, got); ask(w, null);
}
// true when the companion now holds this save as its mirror (C-261: then it may SYNC it)
export async function mirrorOut(b64: string, refused?: (b64: string, why: string) => void, game = playingKey()): Promise<boolean> {
  if (!paired()) return false;
  const w = whereIs(game);
  try {
    // C-364 (2026-11-30): only a companion naming the save it now holds took it -- an answer without one (a relay
    // answering for a companion it could not reach) said "Sent" while the hub never saw the save
    const got = (await api<{ sha1?: unknown }>(urlOf(w), { b64, base: lastOf(w) || undefined }))?.sha1;
    if (typeof got !== "string" || !/^[0-9a-f]{40}$/.test(got)) return false;
    agree(w, got); return true;
  }
  catch (e) {                                             // the companion away, or its copy moved on (base: never undo a SYNC's writes): the next look settles it
    const why = (e as Error).message;
    if ((e as { code?: string }).code === "older") {     // C-838: behind the furthest the companion knows
      const mine = savePoint(bytesOf(b64));
      try { const theirs = savePoint(bytesOf((await api<{ b64: string }>(urlOf(w))).b64)); if (mine && theirs) ask(w, { mine, theirs }); } catch { /* away again: asked at the next save */ }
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
  const game = playingKey(), f = saveFile(game);
  if (!f.exists) return "No game saved on this device yet.";
  const bytes = f.bytesSync();
  if (sha1(bytes) === agreed(game)) return "Already in step: the companion holds this save.";
  let refusal = "";
  const ok = await mirrorOut(b64Of(bytes), (_b64, why) => { refusal = why; }, game);
  return ok ? "Sent: the companion now holds this device's save."
    : twoSaves(game) ? "Not sent: the companion has a newer save of this game. Open GAME to choose between them."
    : refusal ? `Not sent: ${refusal}`
    : "Not sent: the companion has a newer copy (a SYNC), or it is away. Open GAME and it settles itself.";
}
// C-837: before a testing game is begun from a copy: the companion's own testing save taken in first when it has one, and
// no copy made while it cannot be asked -- the copy would go out over it
export async function noneThere(game: GameId) {
  if (!paired()) return;
  try { await api(urlOf(whereIs(game))); }
  catch (e) {
    if (/no mirror here/.test((e as Error).message)) return;   // the companion's own word, never a relay's 404
    if ((e as { code?: string }).code === "old hub") throw e;
    throw new Error("Your companion is away, so it can't say whether it has a save of this game. Try again when it answers.");   // DRAFT
  }
  await mirrorIn(game);
  if (!saveFile(game).exists) throw new Error("Your companion has a save of this game, and it did not come. Try again.");   // DRAFT
}
export async function mirrorIn(game = playingKey()) {
  const w = whereIs(game);
  if (!paired() || open.has(w.game)) return;
  try {
    const m = await api<{ sha1: string; b64: string; truth?: "companion" | "device" }>(urlOf(w));
    const own = w.save.exists ? w.save.bytesSync() : null, mine = own ? sha1(own) : "", theirs = bytesOf(m.b64);
    const choice = mirrorChoice(m.sha1, mine, lastOf(w), m.truth ?? "device");   // an older companion: the device's, as it was
    if (choice === "same") return agree(w, m.sha1);
    if (choice === "keep") return;
    // C-837: this device's has not moved, but the companion's is another adventure now, begun on another device: asked too
    if (choice === "take" && own && w.game && whose(own) && whose(own) !== whose(theirs)) {
      const a = savePoint(own), b = savePoint(theirs);
      if (a && b) return ask(w, { mine: a, theirs: b, apart: true });
    }
    if (choice === "replace" && own) {
      // C-838: both moved, and this device's is further on: the companion's would take play away, so the player is asked --
      // and C-837: so are they when the two are not one adventure at all
      const mineAt = savePoint(own), theirsAt = savePoint(theirs), apart = whose(own) !== whose(theirs);
      if (mineAt && theirsAt && (apart || behind(theirsAt, mineAt))) return ask(w, { mine: mineAt, theirs: theirsAt, ...(apart ? { apart } : {}) });
      // C-365: both moved and the companion's is the truth -- this device's own goes into the companion's trail first
      // (C-364, THE ENGINE ROOM's SAVES), and only once it is safely there is it replaced
      await api("/api/saves/history", { b64: b64Of(own), note: "this device's own, replaced by the companion's", ...named(w) });
      if (sha1(w.save.bytesSync()) !== mine) return;           // saved again meanwhile: settled at the next look
    }
    w.keep(theirs); agree(w, m.sha1);
  } catch { /* no mirror yet, or the companion away: the device's save as it is */ }
}

// ---- C-837: the one save, given its place among the four ------------------------------------------------------------------
type Games = { placed: GameId | null; followed: GameId | null; games: { game: GameId; name: string; playTime: string; marks: number }[] };
// `of`: whose save the player is asked about -- the one save both hold, or, where the two are different adventures, the
// companion's or this device's by itself: one answer never files another adventure's save
export type Of = "both" | "companion" | "device";
export type Moving = { state: "ready" | "one" } | { state: "ask"; save: SavePoint | null; game: GameId; of: Of };
const release = (g: GameId): GameId => g.replace("-testing", "") as GameId;
const bytesIn = (f: File) => (f.exists ? f.bytesSync() : null);
const alike = (a: Uint8Array, b: Uint8Array) => { const x = whose(a); return !!x && x === whose(b); };
// Where this device is: "ready", each game has its own save; "ask", the player says which game a save is of; "one",
// one save as before (the companion away, or older than this). Only on the title: `still` is asked again after every wait,
// since a game begun meanwhile is playing on the one save, which must not be moved from under it.
export async function moving(still: () => boolean = () => true): Promise<Moving> {
  const game = playingKey(), here = placed();
  if (!game) return { state: "one" };
  const mine = here ? null : bytesIn(oneSave());
  if (ALONE || !paired()) {
    if (here) return { state: "ready" };
    if (mine) return { state: "ask", save: savePoint(mine), game, of: "both" };
    settlePlace({ placed: game, follow: release(game) });
    return { state: "ready" };
  }
  try {
    const g = await api<Games>("/api/save/games");
    if (!g || !("placed" in g)) return { state: here ? "ready" : "one" };
    if (!still()) return { state: "one" };
    if (isGameAnswer(g)) {
      if (here) { settlePlace({ placed: here.placed, follow: g.followed! }); return { state: "ready" }; }
      if (mine) {
        const its = g.games.some((x) => x.game === g.placed) ? bytesOf((await api<{ b64: string }>(`/api/save/games/${g.placed}`)).b64) : null;
        // one trainer's release and testing saves look alike: silently one only when they are the same save, or the same kind
        const one = !!its && alike(mine, its) && (isTesting(game) === isTesting(g.placed!) || [sha1(mine), agreed()].includes(sha1(its)));
        if (!one) return { state: "ask", save: savePoint(mine), game, of: "device" };
        if (!still()) return { state: "one" };
      }
      settlePlace({ placed: g.placed!, follow: g.followed! });
      return { state: "ready" };
    }
    let its: Uint8Array | null = null;
    try { its = bytesOf((await api<{ b64: string }>("/api/save/mirror")).b64); }
    catch (e) { if (!/no mirror here/.test((e as Error).message)) throw e; }
    if (!still()) return { state: "one" };
    const ours = here ? bytesIn(saveFile(here.placed)) : mine;
    // answered here already: the companion's is filed as this one's only when it is the very save, or the last both held
    const one = !!its && !!ours && alike(ours, its) && (!here || [sha1(ours), agreed(here.placed)].includes(sha1(its)));
    if (its && (here || ours) && !one) return { state: "ask", save: savePoint(its), game, of: "companion" };
    if (here) { await place(here.placed, "both", here.follow, still); return { state: "ready" }; }   // hosted alone before, and answered there
    const a = mine && savePoint(mine), b = its && savePoint(its);
    if (mine || its) return { state: "ask", save: a && b ? (behind(a, b) ? b : a) : a ?? b, game, of: "both" };
    await place(game, "both", release(game), still);
    return { state: "ready" };
  } catch { return { state: here ? "ready" : "one" }; }
}
// The player's answer. Another device's may have come first: then that one stands, and this says so ("" when it is this one)
export async function place(game: GameId, of: Of = "both", follow: GameId = release(game), still: () => boolean = () => true): Promise<string> {
  const here = placed();
  if (ALONE || !paired()) {
    const f = saveFile(), out = isTesting(game) && f.exists ? readSave(f.bytesSync()).party.filter((d) => d.away).map((d) => d.nickname) : [];
    if (out.length) throw new Error(`${out.join(", ")} must come home first.`);   // DRAFT
    settlePlace({ placed: game, follow });
    return "";
  }
  if (of === "device") {                                    // the companion's has its place already: this device's gets its own
    const g = await api<Games>("/api/save/games");
    if (!isGameAnswer(g)) throw new Error("The companion did not answer. Try again.");   // DRAFT
    settlePlace({ placed: game, follow: g.followed! });
    return "";
  }
  try {
    const g = await api<Games>("/api/save/games/place", { game, follow });
    if (!isGameAnswer(g)) throw new Error("The companion did not answer. Try again.");   // DRAFT
    // only the companion's save was asked about: this device's is asked about next
    if (still() && (here || of === "both")) settlePlace({ placed: here?.placed ?? g.placed!, follow: g.followed! });
    return "";
  } catch (e) {
    if ((e as { code?: string }).code !== "placed") throw e;
    const g = await api<Games>("/api/save/games");
    if (!isGameAnswer(g)) throw e;
    await moving(still);                                    // settled here too where it is the same adventure's save
    return `Another device already said: that save is ${titleOf(g.placed!)}.`;   // DRAFT
  }
}
const isGameAnswer = (g: Games | null) => !!g?.placed && !!g.followed;
export const titleOf = (g: GameId) => `${g.startsWith("content") ? "CONTENT" : "CONTEXT"}${isTesting(g) ? " TESTING" : ""}`;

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
