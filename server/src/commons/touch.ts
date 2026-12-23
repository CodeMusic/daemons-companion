// C-222 (docs/LINKS.md): asking to be friends without typing a code. A player's board gets a short-lived NUMBER from
// THE COMMONS and shows it (a TOUCH: NFC, one use, sixty seconds), sends it (the AIR: a LoRa frame to a daemon nearby,
// one use, ten minutes), or writes it on an INVITATION card (eight letters, one use, seven days). Whoever reads it looks
// it up and, saying yes, ASKS to be friends with the one who showed it. Nothing is ever granted by a number alone:
//
//   * one home's players       the reader asks; the other accepts as they would any ask (exchange.ts befriend)
//   * a profile on either side its guardian's rules, as with a friend code (profiletrade.ts)
//   * players of two homes     the HOMES ask (commons.ts befriend): only a home's hub page or paired phone accepts
//
// The AIR reaches strangers (the user, 2026-12-21: "let LoRa ask strangers to be friends too"), so a profile takes part
// only when its guardian has turned PLAYERS NEARBY on (accounts.ts CONTROLS.lobby; off unless they do).
// Numbers are kept only as their hash. Wrong numbers are counted per reader: a pause after eight in ten minutes.
// No node: imports -- the keys are the caller's.
import type { Store } from "../shared/store.js";
import * as A from "./accounts.js";
import * as C from "./commons.js";
import * as P from "./profiletrade.js";
import * as X from "./exchange.js";

export type Kind = "touch" | "air" | "card";
export const KINDS: Kind[] = ["touch", "air", "card"];
export const LIFE_MS: Record<Kind, number> = { touch: 60_000, air: 10 * 60_000, card: 7 * 24 * 60 * 60_000 };
export const WRONG_MOST = 8, WRONG_MS = 10 * 60_000;

type Held = { hash: string; kind: Kind; player: string; until: string };
type State = { numbers: Held[]; wrong: { by: string; at: string }[] };
const KEY = "commons.touch";
const load = (store: Store): State => {
  try { const s = JSON.parse(store.getSetting(KEY) ?? "null"); if (s?.numbers) return s; } catch { /* new */ }
  return { numbers: [], wrong: [] };
};
function change<T>(store: Store, now: Date, f: (s: State) => T): T {
  return store.together(() => {
    const s = load(store), t = now.getTime();
    s.numbers = s.numbers.filter((n) => Date.parse(n.until) > t);
    s.wrong = s.wrong.filter((w) => t - Date.parse(w.at) < WRONG_MS);
    const r = f(s);
    store.setSetting(KEY, JSON.stringify(s));
    return r;
  });
}
const fail = (error: string) => ({ error });

// four bytes as eight hex digits, from a token's first six base64url letters (36 bits)
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const hex4 = (token: string) => {
  let v = 0;
  for (const ch of token.slice(0, 6)) v = v * 64 + Math.max(0, B64.indexOf(ch));
  return (v % 2 ** 32).toString(16).toUpperCase().padStart(8, "0");
};
const clean = (n: unknown) => String(n ?? "").trim().toUpperCase().replace(/[\s-]/g, "");

const nearbyOn = (store: Store, p: X.Player) => !p.profile || A.profileById(store, p.profile)?.controls.lobby === "on";

/** a fresh number for this player: their earlier one of the same kind stops working */
export function make(store: Store, keys: X.Keys, p: X.Player, kind: unknown, now = new Date()): X.Result<{ number: string; kind: Kind; until: string }> {
  const k = KINDS.find((x) => x === kind);
  if (!k) return fail("a number is for a touch, the air or a card");                                // DRAFT
  if (k === "air" && !nearbyOn(store, p)) return fail("this player's guardian keeps players nearby off");   // DRAFT
  const number = k === "card" ? keys.code() : hex4(keys.token()), until = new Date(now.getTime() + LIFE_MS[k]).toISOString();
  change(store, now, (s) => {
    s.numbers = s.numbers.filter((n) => !(n.player === p.id && n.kind === k));
    s.numbers.push({ hash: keys.hash(number), kind: k, player: p.id, until });
  });
  return { number, kind: k, until };
}

// the live number read, counted when wrong; the air's only for those who may be asked from it
function find(store: Store, keys: X.Keys, reader: X.Player, number: unknown, now: Date, take: boolean): X.Result<{ kind: Kind; from: X.Player }> {
  const r = change(store, now, (s): X.Result<Held> => {
    if (s.wrong.filter((w) => w.by === reader.id).length >= WRONG_MOST) return fail("too many wrong numbers: wait a few minutes");   // DRAFT
    const h = keys.hash(clean(number)), i = s.numbers.findIndex((n) => n.hash === h);
    const held = i >= 0 ? s.numbers[i] : null;
    const from = held ? X.playerById(store, held.player) : null;
    if (!held || !from || (held.kind === "air" && (!nearbyOn(store, reader) || !nearbyOn(store, from)))) {
      s.wrong.push({ by: reader.id, at: now.toISOString() });
      return fail("that number is not one, or has run out");                                        // DRAFT
    }
    if (held.player === reader.id) return fail("that is your own number");                          // DRAFT
    if (take) s.numbers.splice(i, 1);
    return held;
  });
  if (X.failed(r)) return r;
  return { kind: r.kind, from: X.playerById(store, r.player)! };
}

export type Between = "home" | "profile" | "homes";
function between(store: Store, a: X.Player, b: X.Player): Between {
  if (a.profile || b.profile) return "profile";
  return a.home && a.home === b.home ? "home" : !a.home && !b.home ? "home" : "homes";
}
const homeName = (store: Store, id: string | undefined) => (id ? C.homes(store).find((h) => h.id === id)?.name ?? null : null);

/** what the reader is shown before saying yes: who showed it, as the reader may see them, and who will have to accept */
export function read(store: Store, keys: X.Keys, reader: X.Player, number: unknown, now = new Date()) {
  const r = find(store, keys, reader, number, now, false);
  if (X.failed(r)) return r;
  const w = between(store, r.from, reader);
  return { kind: r.kind, name: r.from.label ?? r.from.name, home: homeName(store, r.from.home), between: w,
           friends: (reader.friends ?? []).includes(r.from.id) };
}

/** the reader says yes: the number is used, and the ask goes where the rules above send it */
export function yes(store: Store, keys: X.Keys, reader: X.Player, number: unknown, now = new Date()): X.Result<{ asked: Between; name: string }> {
  const r = find(store, keys, reader, number, now, true);
  if (X.failed(r)) return r;
  const from = r.from, w = between(store, from, reader), name = from.label ?? from.name;
  if ((reader.friends ?? []).includes(from.id)) return { asked: w, name };
  if (w === "homes") {
    const mine = C.homes(store).find((h) => h.id === reader.home), theirs = C.homes(store).find((h) => h.id === from.home);
    if (!mine || !theirs) return fail("no such player");                                            // DRAFT
    if (mine.friends.includes(theirs.id)) {                                                          // the homes are friends: the players ask
      const f = X.befriend(store, reader.id, from.id, C.reach(store));
      return X.failed(f) ? f : { asked: "home", name };
    }
    const f = C.befriend(store, mine as C.Home, theirs.code);
    return X.failed(f) ? f : { asked: "homes", name: theirs.name };
  }
  if (w === "profile") {
    if (reader.profile) {
      // a profile asks: its guardian's rules, with the other's friend code when it is a profile too
      const b = from.profile ? { code: P.codeOf(store, keys, from.profile) } : { id: from.id };
      if (!from.profile) X.befriend(store, from.id, reader.id);       // showing a number to a profile counts as asking it
      const f = P.profileRoute(store, keys, reader, "befriend", b);
      return X.failed(f) ? f : { asked: "profile", name };
    }
    const f = X.befriend(store, reader.id, from.id);                  // a profile is asked: its acceptance waits on its guardian
    return X.failed(f) ? f : { asked: "profile", name };
  }
  const f = X.befriend(store, reader.id, from.id);
  return X.failed(f) ? f : { asked: "home", name };
}

/** the three requests, for /commons/x/<name> and /accounts/x/<name>; null for any other name */
export function touchRoute(store: Store, keys: X.Keys, p: X.Player, name: string, b: any, now = new Date()): unknown {
  if (name === "touch") return make(store, keys, p, b?.kind, now);
  if (name === "touch/read") return read(store, keys, p, b?.number, now);
  if (name === "touch/yes") return yes(store, keys, p, b?.number, now);
  return null;
}
