// C-837: where each of the four games is kept on this device (server/src/game/games.ts names them) -- its ROM, what the
// ROM is, its save, and the save it last agreed with the companion -- which one is playing here, and, once the player has
// said which game the one save there used to be is, that answer. Files only: no network, so hosting alone reads it too.
//   game/<key>.gba, <key>.json    a game made here
//   game/original-<edition>.gba   the player's own ROM, untouched
//   game/playing.json             the one this device plays
//   saves/<key>.sav               each game's save (before it was said: the one daemons.sav, for all)
//   game/mirror-<key>.json        the save agreed with the companion (before: game/mirror.json)
//   game/placed.json              { placed, follow }: the answer, and the game the companion follows -- kept twice
//   game/placed-spare.json        (a write cut short leaves half a file), written one after the other
import { Directory, File, Paths } from "expo-file-system";
import { editionOf, GAMES, isGame, isTesting, type GameId } from "../../server/src/game/games";

export const gameDir = () => new Directory(Paths.document, "game");
const savesDir = () => new Directory(Paths.document, "saves");
export const inGame = (name: string) => new File(gameDir(), name);
export function put(f: File, what: Uint8Array | string, dir = gameDir()) { if (!dir.exists) dir.create(); if (!f.exists) f.create(); f.write(what); }
export function readJson<T>(f: File): T | null { try { return f.exists ? JSON.parse(f.textSync()) as T : null; } catch { return null; } }

export type Placed = { placed: GameId; follow: GameId };
const answerFile = () => inGame("placed.json"), spareFile = () => inGame("placed-spare.json");
function answerIn(f: File): Placed | null {
  const p = readJson<Placed>(f);
  return p && isGame(p.placed) && isGame(p.follow) && !isTesting(p.follow) ? p : null;
}
export const placed = (): Placed | null => answerIn(answerFile()) ?? answerIn(spareFile());
export const heldKeys = () => GAMES.filter((g) => inGame(`${g}.gba`).exists && inGame(`${g}.json`).exists);
export function playingKey(): GameId | null {
  const g = readJson<{ game: unknown }>(inGame("playing.json"))?.game, held = heldKeys();
  return isGame(g) && held.includes(g) ? g : held[0] ?? null;
}
export function choosePlaying(g: GameId) { put(inGame("playing.json"), JSON.stringify({ game: g })); }

export const oneSave = () => new File(Paths.document, "daemons.sav");
// A game's save: its own once the one save has its place, and until then the one save, whichever is playing
export function saveFile(g: GameId | null = playingKey()): File {
  return placed() && g ? new File(savesDir(), `${g}.sav`) : oneSave();
}
// The save hosting alone reads: the followed game's
export const followedSave = () => saveFile(placed()?.follow ?? null);
// C-837: a game's files as they are now, for work that waits on the companion: the game changed meanwhile never moves them
export type Where = { game: GameId | null; save: File; agreed: File; keep: (bytes: Uint8Array) => void };
export function whereIs(g: GameId | null = playingKey()): Where {
  const game = placed() ? g : null, save = saveFile(g), dir = game ? savesDir() : new Directory(Paths.document);
  return { game, save, agreed: agreedFile(g), keep: (bytes) => put(save, bytes, dir) };
}
export function putSave(bytes: Uint8Array, g: GameId | null = playingKey()) { put(saveFile(g), bytes, placed() && g ? savesDir() : new Directory(Paths.document)); }
export const agreedFile = (g: GameId | null = playingKey()) => inGame(placed() && g ? `mirror-${g}.json` : "mirror.json");

// The answer: the one save copied to its place with what it last agreed, its own file left where it is; the answer is
// written last, so stopped anywhere before that, it is simply done again. Answered already, only the game followed changes
export function settlePlace(p: Placed) {
  const was = placed(), text = JSON.stringify(p);
  // the spare is written after the first answer was kept whole: once there is one, what is in saves/ has been played on
  if (!was && !spareFile().exists) {
    // before the answer, a file here is only a copy an earlier try was stopped after: never a save played on
    for (const g of GAMES) for (const f of [new File(savesDir(), `${g}.sav`), inGame(`mirror-${g}.json`)]) if (f.exists) f.delete();
    const from = oneSave(), last = inGame("mirror.json");
    if (from.exists) put(new File(savesDir(), `${p.placed}.sav`), from.bytesSync(), savesDir());
    if (last.exists) put(inGame(`mirror-${p.placed}.json`), last.textSync());
  }
  const same = (f: File) => JSON.stringify(answerIn(f)) === text;
  if (was && !answerIn(spareFile())) put(spareFile(), JSON.stringify(was));   // one whole answer always, whichever write is cut short
  if (!same(answerFile())) put(answerFile(), text);
  if (!same(spareFile())) put(spareFile(), text);
}
// A testing game begun from a copy of its edition's release save -- only where it has none: one way, never back
export function copyToTesting(g: GameId): boolean {
  const from = saveFile(editionOf(g) === "CONTENT" ? "content" : "context"), to = saveFile(g);
  if (!placed() || !isTesting(g) || to.exists || !from.exists) return false;
  putSave(from.bytesSync(), g);
  return true;
}
