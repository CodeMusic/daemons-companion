// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-218, C-219 (the user, 2026-10-28, by multiple choice): THE EXCHANGE -- where players with different saves trade. It
// lives on the hub, on the home network and the tailnet (never the internet, until a lobby is its own decision, C-222),
// and every companion trades through it: the hub's own, and any other a player runs (tradelink.ts).
//
// PLAYERS (C-218): a name and the devices that joined as it -- no email, nothing to remember (kids may play). A
// password is optional, and only for joining as the same player from a second device or after losing one; it is kept
// as the hub's own slow hash (api.ts: scrypt), never the password. A device joins with an invite code made on the hub's
// site or a paired phone, so being on the tailnet is not enough.
//
// TRADES (C-219): a player OFFERS a daemon that is AWAY (its whole record, save/trade.ts), FULL or ON LOAN, to anyone or
// to one player; another ACCEPTS with one of theirs, and the swap is agreed at once, both sides together (one write of
// the exchange). Each side's next SYNC writes what it receives into the slot its own left (writer.ts `trade`) and says
// so (`written`). A LOAN is the owner's to call home: then each side hands back the daemon it borrowed, as it is now
// (its next SYNC sends it), and once both are in, each gets its own back the same way.
//
// FAIRNESS: an offered daemon is in one offer at a time; once a daemon has left a game in a trade, that game cannot
// offer it again (a restored save still holding it is refused: the LEDGER). The game itself will not bring a daemon on
// offer home (DAEMONS T-467); until then the writer refuses a trade whose daemon came home, and it waits.
//
// THE HOARD'S DAEMONS (C-641; the user, 2026-11-30, by multiple choice): a daemon PUT in the household's hoard MOVES
// there -- it leaves its game as a GIFT does (C-223: the giver's next SYNC takes it out of the party or the PC), so there
// is never a copy -- and anyone of the household TAKES it into their own game, where it arrives as a gift's does (the
// first empty box slot). One daemon is in exactly one place at a time, and each step waits for the one before:
//   LEAVING   put in; still in its game, held there (TRADING), until that game's SYNC lets it go. Its owner may CALL IT OFF
//   HELD      in the household's hoard only: in no game at all. The LEDGER says it left its game (a restored save is refused)
//   ARRIVING  taken by one player (no one else may take it now); written into their game at their next SYNC
//   ARRIVED   in that game. It is that game's again, as a trade's arrival is
// On a home hub every player is the household; on THE COMMONS, only the players of its own home.
//
// No node: imports: the keys (tokens, password hashes) are the caller's to make.
import type { Store } from "../shared/store.js";
import { blankNames, describe, fromB64, gameId, ownNames, toB64, type GameKey } from "../game/save/trade.js";

export interface Keys { token(): string; hash(token: string): string; password(pw: string): string; check(pw: string, kept: string): boolean; code(): string }
export interface Player { id: string; name: string; at: string; tokens: string[]; password: string | null;
                          home?: string; label?: string;    // THE COMMONS (below)
                          friends?: string[]; asks?: string[];
                          profile?: string; was?: string }   // C-226 piece 4: the ACCOUNTS profile this player is, and its label before it was claimed   // C-223: friends at home (both ways), and the asks this one has made (commons.ts): the home that vouches for it, and "KIT · ITS HOME"
// THE COMMONS: whether two players may see and trade with each other -- on a home hub, everyone; on the commons, the
// same home or homes that are friends
export type Reach = (a: string, b: string) => boolean;
const everyone: Reach = () => true;
export type Kind = "full" | "loan" | "gift" | "item";   // gift: C-223, nothing given back; item: C-223, an item given, nothing back
export interface Side { player: string; game: GameKey; edition: string; personality: number; species: number; nickname: string; level: number; record: string }
export type OfferState = "open" | "agreed" | "done" | "withdrawn" | "returning" | "returned";   // done: a full trade both SYNCs wrote
export interface Offer { id: string; at: string; kind: Kind; to: string | null; friends?: boolean; state: OfferState; from: Side; with: Side | null;
                         item?: { id: number; count: number; name: string };   // C-223: an item given (kind "item"); the Side then names no daemon
                         agreedAt: string | null; written: string[];        // which deliveries a SYNC has written ("<player>:swap" / ":return")
                         handback: Record<string, string> }                 // a loan's return: each player's borrowed daemon, as it is now
// C-641: a daemon in the household's hoard -- where it came from (its whole record), and where it is going
// C-679: DELETED -- taken out of the household's hoard by the one who put it in, kept thirty days to be restored
export type HoardState = "leaving" | "held" | "arriving" | "arrived" | "withdrawn" | "deleted";
export interface Hoarded { id: string; at: string; from: Side; state: HoardState; to: { player: string; game: GameKey; edition: string } | null;
                           written: string[]; heldAt: string | null;
                           deletedAt?: string | null;              // C-679
                           left?: Left | null }                    // C-676: left at a place
// C-676: a daemon LEFT AT A PLACE -- where, for whom (the household, or the friends of the one who left it too), and when
export type LeftFor = "household" | "friends";
export interface Left { lat: number; lon: number; for: LeftFor; at: string }
interface State { players: Player[]; offers: Offer[]; ledger: Record<string, number[]>; invites: { code: string; until: string }[]; next: number;
                  hoard?: Hoarded[] }

const KEY = "exchange", INVITE_MS = 15 * 60 * 1000, NAME = /^[A-Z0-9][A-Z0-9 .'-]{1,11}$/;
const load = (store: Store): State => {
  try { const s = JSON.parse(store.getSetting(KEY) ?? "null"); if (s?.players) return s; } catch { /* a new exchange */ }
  return { players: [], offers: [], ledger: {}, invites: [], next: 1 };
};
// every change is one read and one write of the whole exchange, inside the store's transaction: two accepts of one
// offer cannot both succeed
function change<T>(store: Store, f: (s: State) => T): T {
  return store.together(() => { const s = load(store); const r = f(s); store.setSetting(KEY, JSON.stringify(s)); return r; });
}
const fail = (error: string) => ({ error });
export type Result<T> = T | { error: string };
export const failed = <T>(r: Result<T>): r is { error: string } => typeof r === "object" && r !== null && "error" in r;

// ---- players ----
export function invite(store: Store, keys: Keys, now = new Date()): { code: string; until: string } {
  return change(store, (s) => {
    s.invites = s.invites.filter((i) => new Date(i.until) > now);
    const inv = { code: keys.code(), until: new Date(now.getTime() + INVITE_MS).toISOString() };
    s.invites.push(inv);
    return inv;
  });
}
// a new player (with an invite), or the same player from another device (with its password); `local` is the hub's own
// companion, which needs no invite
export function join(store: Store, keys: Keys, b: { name?: unknown; code?: unknown; password?: unknown }, local = false, now = new Date(),
                     home?: { id: string; name: string }): Result<{ token: string; player: PlayerView; created: boolean }> {
  const name = typeof b.name === "string" ? b.name.trim().toUpperCase() : "";
  if (!NAME.test(name)) return fail("a player's name is 2 to 12 letters or numbers");       // DRAFT
  const pw = typeof b.password === "string" && b.password ? b.password : null;
  if (pw && pw.length < 6) return fail("a password is at least 6 letters");                  // DRAFT
  return change(store, (s) => {
    const was = s.players.find((p) => p.name === name && p.home === home?.id);   // on the commons a name is its home's
    if (was && home) {                               // the commons: its home vouches for it -- a token, no password
      const token = keys.token(); was.tokens.push(keys.hash(token));
      return { token, player: view(was), created: false };
    }
    if (was) {
      if (!pw || !was.password || !keys.check(pw, was.password)) return fail("that name is taken -- its password joins it from another device");   // DRAFT
      const token = keys.token(); was.tokens.push(keys.hash(token));
      return { token, player: view(was), created: false };
    }
    s.invites = s.invites.filter((i) => new Date(i.until) > now);
    const inv = s.invites.findIndex((i) => i.code === b.code);
    if (!local && inv < 0) return fail("that invite code is not right, or has run out -- ask for a new one on the hub");   // DRAFT
    if (inv >= 0) s.invites.splice(inv, 1);
    const token = keys.token();
    const p: Player = { id: `p${s.next++}`, name, at: now.toISOString(), tokens: [keys.hash(token)], password: pw ? keys.password(pw) : null,
                        ...(home ? { home: home.id, label: `${name} · ${home.name}` } : {}) };
    s.players.push(p);
    return { token, player: view(p), created: true };
  });
}
export function playerFor(store: Store, keys: Keys, token: string): Player | null {
  if (!token) return null;
  const h = keys.hash(token);
  return load(store).players.find((p) => p.tokens.includes(h)) ?? null;
}
export function setPassword(store: Store, keys: Keys, player: string, pw: unknown): Result<PlayerView> {
  if (typeof pw !== "string" || pw.length < 6) return fail("a password is at least 6 letters");   // DRAFT
  return change(store, (s) => { const p = s.players.find((x) => x.id === player); if (!p) return fail("no such player"); p.password = keys.password(pw); return view(p); });
}
export type PlayerView = { id: string; name: string; at: string; password: boolean };
const view = (p: Player): PlayerView => ({ id: p.id, name: p.label ?? p.name, at: p.at, password: !!p.password });
export const homeOf = (store: Store, player: string) => load(store).players.find((p) => p.id === player)?.home ?? null;
export const players = (store: Store) => load(store).players.map(view);

// ---- C-226 piece 4: players that are ACCOUNTS profiles (profiletrade.ts) ----
export const playerById = (store: Store, id: string): Player | null => load(store).players.find((p) => p.id === id) ?? null;
export const playerOfProfile = (store: Store, profile: string): Player | null => load(store).players.find((p) => p.profile === profile) ?? null;
// a profile's own player on the commons (one made for it, with no home and no token: its devices are the accounts')
export function profilePlayer(store: Store, profile: string, label: string, now = new Date()): Player {
  return change(store, (s) => {
    const was = s.players.find((p) => p.profile === profile);
    if (was) { was.label = label; return was; }
    const p: Player = { id: `p${s.next++}`, name: label, label, at: now.toISOString(), tokens: [], password: null, profile };
    s.players.push(p);
    return p;
  });
}
// a home's player claimed into a profile: it keeps its offers, ledger and friends and takes the profile's name
export function claim(store: Store, player: string, profile: string, label: string): Result<Player> {
  return change(store, (s) => {
    const p = s.players.find((x) => x.id === player);
    if (!p) return fail("no such player");
    if (p.profile && p.profile !== profile) return fail("that player is another profile's already");    // DRAFT
    if (s.players.some((x) => x.profile === profile && x.id !== player)) return fail("that profile plays as another player already");   // DRAFT
    if (!p.profile) p.was = p.label ?? p.name;
    p.profile = profile; p.label = label;
    return p;
  });
}
// a profile gone (removed, or its guardian deleted): its open offers withdrawn, its loans called home, its friends
// forgotten; a claimed home player goes back to its home, one made for the profile is left with no way in
export function unclaim(store: Store, profile: string): string | null {
  return change(store, (s) => {
    const p = s.players.find((x) => x.profile === profile);
    if (!p) return null;
    for (const o of s.offers) {
      if (o.from.player === p.id && o.state === "open") o.state = "withdrawn";
      if (o.kind === "loan" && o.state === "agreed" && (o.from.player === p.id || o.with?.player === p.id)) o.state = "returning";
    }
    for (const x of s.players) { x.friends = (x.friends ?? []).filter((f) => f !== p.id); x.asks = (x.asks ?? []).filter((f) => f !== p.id); }
    p.friends = []; p.asks = [];
    delete p.profile;
    if (p.home) { p.label = p.was ?? p.label; delete p.was; } else { p.label = "A PLAYER WHO LEFT"; p.tokens = []; }   // DRAFT
    return p.id;
  });
}
export const friendsNow = (store: Store, player: string) => friendsView(load(store), player);
// every offer a player is in, as that player sees it -- a guardian's LEDGER of a profile
export function offersOf(store: Store, player: string) {
  const s = load(store);
  return s.offers.filter((o) => o.from.player === player || o.with?.player === player).map((o) => shown(store, player, o, s)).reverse();
}
// whether two players have traded, lent or given (an offer between them that was taken)
export function traded(store: Store): (a: string, b: string) => boolean {
  const pairs = new Set(load(store).offers.filter((o) => o.with && o.state !== "open" && o.state !== "withdrawn").flatMap((o) => [`${o.from.player}|${o.with!.player}`, `${o.with!.player}|${o.from.player}`]));
  return (a, b) => pairs.has(`${a}|${b}`);
}

// ---- C-223: friends at home -- one asks, the other asks back (or accepts), and both are friends; either can forget ----
const friendsOf = (s: State, id: string) => s.players.find((p) => p.id === id)?.friends ?? [];
export function befriend(store: Store, player: string, other: unknown, reach: Reach = everyone): Result<ReturnType<typeof friendsView>> {
  return change(store, (s) => {
    const me = s.players.find((p) => p.id === player), them = s.players.find((p) => p.id === other);
    if (!me || !them || them.id === player || !reach(player, them.id)) return fail("no such player");   // DRAFT
    if ((me.friends ?? []).includes(them.id)) return friendsView(s, player);
    if ((them.asks ?? []).includes(player)) {                       // they asked first: friends, both ways
      me.friends = [...(me.friends ?? []), them.id]; them.friends = [...(them.friends ?? []), player];
      them.asks = (them.asks ?? []).filter((x) => x !== player); me.asks = (me.asks ?? []).filter((x) => x !== them.id);
    } else if (!(me.asks ?? []).includes(them.id)) me.asks = [...(me.asks ?? []), them.id];
    return friendsView(s, player);
  });
}
export function unfriend(store: Store, player: string, other: unknown): Result<ReturnType<typeof friendsView>> {
  return change(store, (s) => {
    const me = s.players.find((p) => p.id === player), them = s.players.find((p) => p.id === other);
    if (!me) return fail("no such player");
    me.friends = (me.friends ?? []).filter((x) => x !== other); me.asks = (me.asks ?? []).filter((x) => x !== other);
    if (them) { them.friends = (them.friends ?? []).filter((x) => x !== player); them.asks = (them.asks ?? []).filter((x) => x !== player); }
    return friendsView(s, player);
  });
}
function friendsView(s: State, player: string) {
  const name = (id: string) => { const p = s.players.find((x) => x.id === id); return { id, name: p?.label ?? p?.name ?? "?" }; };
  return { friends: friendsOf(s, player).map(name), asked: (s.players.find((p) => p.id === player)?.asks ?? []).map(name),
           asks: s.players.filter((p) => (p.asks ?? []).includes(player)).map((p) => name(p.id)) };
}

// ---- trades ----
// a side, from what a companion sent: its game, its edition and its daemon's record (checked whole here too)
function side(player: string, game: GameKey, edition: string, record: string): Result<Side> {
  const bytes = fromB64(record), d = bytes && describe(bytes);
  if (!d) return fail("that daemon's record is damaged");                                       // DRAFT
  if (edition !== "CONTENT" && edition !== "CONTEXT") return fail("which edition?");
  return { player, game, edition, personality: d.personality, species: d.species, nickname: d.nickname, level: d.level, record };
}
const live = (o: Offer) => o.state === "open" || o.state === "agreed" || o.state === "returning";
const holds = (s: State, game: GameKey, personality: number) =>
  s.offers.some((o) => live(o) && [o.from, o.with].some((x) => x && gameId(x.game) === gameId(game) && x.personality === personality))
  || (s.hoard ?? []).some((h) => h.state === "leaving" && gameId(h.from.game) === gameId(game) && h.from.personality === personality);   // C-641
// a daemon on loan, held by the game that borrowed it, is not that game's to offer
const borrowed = (s: State, game: GameKey, personality: number) =>
  s.offers.some((o) => o.kind === "loan" && (o.state === "agreed" || o.state === "returning") && o.with &&
    ((gameId(o.with.game) === gameId(game) && o.from.personality === personality) || (gameId(o.from.game) === gameId(game) && o.with.personality === personality)));
const gone = (s: State, game: GameKey, personality: number) => (s.ledger[gameId(game)] ?? []).includes(personality >>> 0);

export function offer(store: Store, player: string, b: { game: GameKey; edition: string; record: string; kind?: unknown; to?: unknown; friends?: unknown }, now = new Date(),
                      reach: Reach = everyone): Result<Offer> {
  const kind: Kind = b.kind === "loan" ? "loan" : b.kind === "gift" ? "gift" : "full";
  return change(store, (s) => {
    const sd = side(player, b.game, b.edition, b.record);
    if (failed(sd)) return sd;
    if (gone(s, b.game, sd.personality)) return fail(`${sd.nickname} was traded away from this game already`);   // DRAFT
    if (holds(s, b.game, sd.personality)) return fail(`${sd.nickname} is already in a trade`);                  // DRAFT
    if (borrowed(s, b.game, sd.personality)) return fail(`${sd.nickname} is on loan -- it goes home before it can be traded`);   // DRAFT
    const to = typeof b.to === "string" && b.to ? b.to : null;
    if (to && (to === player || !s.players.some((p) => p.id === to) || !reach(player, to))) return fail("no such player to offer to");
    const friends = b.friends === true && !to;                    // C-223: for this player's friends only
    if (friends && !(s.players.find((p) => p.id === player)?.friends ?? []).length) return fail("you have no friends here yet -- ask someone first");   // DRAFT
    const o: Offer = { id: `t${s.next++}`, at: now.toISOString(), kind, to, ...(friends ? { friends } : {}), state: "open", from: sd, with: null, agreedAt: null, written: [], handback: {} };
    s.offers.push(o);
    return o;
  });
}
// C-223: an ITEM given, nothing back -- from the bag's ITEMS, BALLS or BERRIES pockets or the PC (the companion reads
// which: save/items.ts), never a key item or a PLUGIN. The giver's next SYNC takes it out of the save; only then does the
// receiver's put it in their PC. One live offer of an item per game, so the same few are never offered twice.
export function offerItem(store: Store, player: string, b: { game: GameKey; edition: string; item?: unknown; count?: unknown; name?: unknown; to?: unknown; friends?: unknown },
                          now = new Date(), reach: Reach = everyone): Result<Offer> {
  const id = Number(b.item), count = Number(b.count), name = typeof b.name === "string" ? b.name.trim().toUpperCase().slice(0, 16) : "";
  if (!Number.isInteger(id) || id < 1 || id > 0xffff || !name) return fail("which item?");                  // DRAFT
  if (!Number.isInteger(count) || count < 1 || count > 99) return fail("give 1 to 99 of an item");           // DRAFT
  if (!b.game || (b.edition !== "CONTENT" && b.edition !== "CONTEXT")) return fail("which edition?");
  return change(store, (s) => {
    if (s.offers.some((o) => o.kind === "item" && o.item?.id === id && gameId(o.from.game) === gameId(b.game) &&
                             (o.state === "open" || (o.state === "agreed" && !o.written.includes(`${o.from.player}:give`)))))
      return fail(`${name} is already on offer`);                                                            // DRAFT
    const to = typeof b.to === "string" && b.to ? b.to : null;
    if (to && (to === player || !s.players.some((p) => p.id === to) || !reach(player, to))) return fail("no such player to offer to");
    const friends = b.friends === true && !to;
    if (friends && !(s.players.find((p) => p.id === player)?.friends ?? []).length) return fail("you have no friends here yet -- ask someone first");   // DRAFT
    const from: Side = { player, game: b.game, edition: b.edition, personality: 0, species: 0, nickname: name, level: count, record: "" };
    const o: Offer = { id: `t${s.next++}`, at: now.toISOString(), kind: "item", to, ...(friends ? { friends } : {}), state: "open", from, with: null,
                       item: { id, count, name }, agreedAt: null, written: [], handback: {} };
    s.offers.push(o);
    return o;
  });
}
// the swap, agreed at once: both daemons leave their games' hands together
export function accept(store: Store, player: string, id: string, b: { game: GameKey; edition: string; record: string }, now = new Date(),
                       reach: Reach = everyone): Result<Offer> {
  return change(store, (s) => {
    const o = s.offers.find((x) => x.id === id);
    if (!o || o.state !== "open" || !reach(player, o.from.player)) return fail("that offer is not open any more");   // DRAFT
    if (o.from.player === player) return fail("that is your own offer");                        // DRAFT
    if (o.to && o.to !== player) return fail("that offer is for someone else");                 // DRAFT
    if (o.friends && !friendsOf(s, o.from.player).includes(player)) return fail("that offer is for their friends");   // DRAFT
    // C-223: a gift is taken with nothing given -- only the game it goes to
    if (o.kind === "gift" || o.kind === "item") {
      if (!b.game || gameId(b.game) === gameId(o.from.game)) return fail("a game cannot give to itself");   // DRAFT
      if (b.edition !== "CONTENT" && b.edition !== "CONTEXT") return fail("which edition?");
      o.with = { player, game: b.game, edition: b.edition, personality: 0, species: 0, nickname: "", level: 0, record: "" };
      o.state = "agreed"; o.agreedAt = now.toISOString();
      if (o.kind === "gift") (s.ledger[gameId(o.from.game)] ??= []).push(o.from.personality >>> 0);
      return o;
    }
    const sd = side(player, b.game, b.edition, b.record);
    if (failed(sd)) return sd;
    if (gameId(sd.game) === gameId(o.from.game)) return fail("a game cannot trade with itself");   // DRAFT
    if (gone(s, b.game, sd.personality)) return fail(`${sd.nickname} was traded away from this game already`);
    if (holds(s, b.game, sd.personality)) return fail(`${sd.nickname} is already in a trade`);
    if (borrowed(s, b.game, sd.personality)) return fail(`${sd.nickname} is on loan -- it goes home before it can be traded`);
    o.with = sd; o.state = "agreed"; o.agreedAt = now.toISOString();
    for (const x of [o.from, sd]) (s.ledger[gameId(x.game)] ??= []).push(x.personality >>> 0);   // gone from its game, for good or until it is lent back
    return o;
  });
}
export function withdraw(store: Store, player: string, id: string): Result<Offer> {
  return change(store, (s) => {
    const o = s.offers.find((x) => x.id === id);
    if (!o || o.from.player !== player) return fail("no such offer of yours");
    // C-223: an item taken but not yet out of the giver's save (it was not there at SYNC, say) can still be called off
    if (o.kind === "item" && o.state === "agreed" && !o.written.includes(`${player}:give`)) { o.state = "withdrawn"; return o; }
    if (o.state !== "open") return fail("that offer was taken already -- a loan is called home instead");   // DRAFT
    o.state = "withdrawn";
    return o;
  });
}
// a loan, called home by its owner (the one who offered or the one who accepted -- each lent theirs)
export function recall(store: Store, player: string, id: string): Result<Offer> {
  return change(store, (s) => {
    const o = s.offers.find((x) => x.id === id);
    if (!o || (o.from.player !== player && o.with?.player !== player)) return fail("no such trade of yours");
    if (o.kind !== "loan") return fail(o.kind === "gift" || o.kind === "item" ? "a gift does not come back" : "a full trade does not come back");   // DRAFT
    if (o.state !== "agreed") return fail(o.state === "returning" ? "it is on its way home already" : "that loan has not begun");   // DRAFT
    o.state = "returning";
    return o;
  });
}

// ---- what a companion does at SYNC (tradelink.ts) ----
// what this player's game receives now (each once it is written), and which borrowed daemons it is asked to hand back
export interface Delivery { id: string; out: number; record: string; from: string; kind: Kind; phase: "swap" | "return" | "give"; ot?: number;   // give: C-223, the giver's
                           item?: { id: number; count: number };   // C-223: an item given (out 0, no record)
                           own?: boolean }                          // C-641: one's own daemon back from THE HOARD -- no trade
// `locked`: this game's daemons in a trade now -- one on offer, one agreed and not yet gone, one borrowed that is on its
// way home -- which the game must not bring home (TRADING, DAEMONS T-473)
export function inbox(store: Store, player: string, game: GameKey): { deliveries: Delivery[]; handbacks: { id: string; personality: number }[]; locked: number[] } {
  const s = load(store), me = gameId(game);
  const deliveries: Delivery[] = [], handbacks: { id: string; personality: number }[] = [], locked: number[] = [];
  for (const o of s.offers) {
    if (o.kind === "item") continue;                               // an item locks no daemon
    const mine = [o.from, o.with].find((x) => x && x.player === player && gameId(x.game) === me);
    if (!mine) continue;
    const theirs = mine === o.from ? o.with : o.from;
    if (o.state === "open" || ((o.state === "agreed" || o.state === "returning") && !o.written.includes(`${player}:swap`))) locked.push(mine.personality);
    else if (o.state === "returning" && theirs && !o.written.includes(`${player}:return`)) locked.push(theirs.personality);
  }
  for (const h of s.hoard ?? [])                                     // C-641: one leaving for the household's hoard stays AWAY
    if (h.state === "leaving" && h.from.player === player && gameId(h.from.game) === me) locked.push(h.from.personality);
  const name = (id: string) => { const p = s.players.find((x) => x.id === id); return p?.label ?? p?.name ?? "?"; };
  // C-346: a profile's daemon going to a player who is not its friend arrives without the names its child typed --
  // the species' name, and the profile's first word for its trainer; a loan coming home gets its own names back
  const sent = (record: string, giver: string) => {
    const g = s.players.find((x) => x.id === giver);
    if (!g?.profile || (g.friends ?? []).includes(player)) return record;
    const b = fromB64(record);
    return b ? toB64(blankNames(b, (g.label ?? g.name).split(" ")[0])) : record;
  };
  const home = (record: string, original: string) => { const b = fromB64(record), o = fromB64(original); return b && o ? toB64(ownNames(b, o)) : record; };
  for (const o of s.offers) {
    if (!o.with || (o.state !== "agreed" && o.state !== "returning")) continue;
    // C-223: an item -- out of the giver's save first; into the receiver's PC only once that is written
    if (o.kind === "item" && o.item) {
      const item = { id: o.item.id, count: o.item.count };
      if (o.from.player === player && gameId(o.from.game) === me && !o.written.includes(`${player}:give`))
        deliveries.push({ id: `${o.id}:give`, out: 0, record: "", from: name(o.with.player), kind: "item", phase: "give", item });
      if (o.with.player === player && gameId(o.with.game) === me && o.written.includes(`${o.from.player}:give`) && !o.written.includes(`${player}:swap`))
        deliveries.push({ id: `${o.id}:swap`, out: 0, record: "", from: name(o.from.player), kind: "item", phase: "swap", item });
      continue;
    }
    // C-223: a gift -- the giver's game lets it go, the receiver's takes it into a box (out 0: nothing leaves)
    if (o.kind === "gift") {
      if (o.from.player === player && gameId(o.from.game) === me && !o.written.includes(`${player}:give`))
        deliveries.push({ id: `${o.id}:give`, out: o.from.personality, record: "", from: name(o.with.player), kind: "gift", phase: "give",
                          ot: (() => { const b = fromB64(o.from.record), d = b && describe(b); return d ? d.otId : undefined; })() });
      if (o.with.player === player && gameId(o.with.game) === me && !o.written.includes(`${player}:swap`))
        deliveries.push({ id: `${o.id}:swap`, out: 0, record: sent(o.from.record, o.from.player), from: name(o.from.player), kind: "gift", phase: "swap" });
      continue;
    }
    const mine = [o.from, o.with].find((x) => x.player === player && gameId(x.game) === me);
    if (!mine) continue;
    const theirs = mine === o.from ? o.with : o.from;
    if (!o.written.includes(`${player}:swap`)) {
      deliveries.push({ id: `${o.id}:swap`, out: mine.personality, record: sent(theirs.record, theirs.player), from: name(theirs.player), kind: o.kind, phase: "swap" });
      continue;
    }
    if (o.state !== "returning") continue;
    // both sides must have the borrowed daemon in hand before either is given its own back
    if (!o.written.includes(`${theirs.player}:swap`)) continue;
    if (!o.written.includes(`${player}:return`)) {
      if (o.handback[theirs.player]) deliveries.push({ id: `${o.id}:return`, out: theirs.personality, record: home(o.handback[theirs.player], mine.record), from: name(theirs.player), kind: o.kind, phase: "return" });
      if (!o.handback[player]) handbacks.push({ id: o.id, personality: theirs.personality });
    }
  }
  // C-641: the household's hoard -- out of the game that put it in, as a gift given; into the game that took it, as a gift received
  for (const h of s.hoard ?? []) {
    if (h.state === "leaving" && h.from.player === player && gameId(h.from.game) === me && !h.written.includes(`${player}:give`))
      deliveries.push({ id: `${h.id}:give`, out: h.from.personality, record: "", from: "THE HOARD", kind: "gift", phase: "give",
                        ot: (() => { const b = fromB64(h.from.record), d = b && describe(b); return d ? d.otId : undefined; })() });
    // C-641 (the user, 2026-12-01, by multiple choice): it is a trade only ACROSS players. Taken by another member it
    // arrives as a gift received (TRADED_IN and GIFTED: it may trade-evolve); taken back by the one who put it in, it is
    // their own coming home -- its names and trainer as they were, no trade mark, no trade evolution
    if (h.state === "arriving" && h.to && h.to.player === player && gameId(h.to.game) === me && !h.written.includes(`${player}:swap`))
      deliveries.push(h.to.player === h.from.player
        ? { id: `${h.id}:swap`, out: 0, record: h.from.record, from: "THE HOARD", kind: "gift", phase: "swap", own: true }   // DRAFT
        : { id: `${h.id}:swap`, out: 0, record: sent(h.from.record, h.from.player), from: `THE HOARD (${name(h.from.player)}'s)`, kind: "gift", phase: "swap" });
  }
  return { deliveries, handbacks, locked };
}
// a borrowed daemon handed back, as it is now in the borrower's save (AWAY: save/trade.ts tradeRecord)
export function handback(store: Store, player: string, id: string, record: string): Result<Offer> {
  return change(store, (s) => {
    const o = s.offers.find((x) => x.id === id);
    if (!o || o.state !== "returning" || !o.with) return fail("that loan is not coming home");
    const mine = o.from.player === player ? o.from : o.with.player === player ? o.with : null;
    if (!mine) return fail("no such trade of yours");
    const theirs = mine === o.from ? o.with : o.from;
    const d = fromB64(record), dd = d && describe(d);
    if (!dd || dd.personality !== theirs.personality) return fail("that is not the daemon you borrowed");   // DRAFT
    if (!o.handback[player]) o.handback[player] = record;   // once: the other side may already have its own back from this one
    return o;
  });
}
// a SYNC wrote these deliveries; a loan whose two returns are written is over, and both daemons are their games' again
export function written(store: Store, player: string, ids: string[]) {
  return change(store, (s) => {
    for (const full of ids) {
      const [id, phase] = full.split(":"), o = s.offers.find((x) => x.id === id);
      const h = id.startsWith("h") ? (s.hoard ?? []).find((x) => x.id === id) : undefined;
      if (h) {                                                     // C-641: the household's hoard
        if (phase === "give" && h.state === "leaving" && h.from.player === player) {
          h.written.push(`${player}:give`); h.state = "held"; h.heldAt = new Date().toISOString();
          (s.ledger[gameId(h.from.game)] ??= []).push(h.from.personality >>> 0);   // gone from that game: a restored save cannot offer it again
        }
        if (phase === "swap" && h.state === "arriving" && h.to?.player === player) {
          h.written.push(`${player}:swap`); h.state = "arrived";
          s.ledger[gameId(h.to.game)] = (s.ledger[gameId(h.to.game)] ?? []).filter((p) => p !== h.from.personality >>> 0);   // that game's again
        }
        continue;
      }
      if (o && o.with && (o.kind === "gift" || o.kind === "item") && (phase === "give" || phase === "swap")) {   // C-223
        const k = `${player}:${phase}`;
        if (!o.written.includes(k)) o.written.push(k);
        if (phase === "swap" && o.kind === "gift") s.ledger[gameId(o.with.game)] = (s.ledger[gameId(o.with.game)] ?? []).filter((p) => p !== o.from.personality >>> 0);
        if (o.written.includes(`${o.from.player}:give`) && o.written.includes(`${o.with.player}:swap`)) o.state = "done";
        continue;
      }
      if (!o || !o.with || (phase !== "swap" && phase !== "return")) continue;
      const k = `${player}:${phase}`;
      if (!o.written.includes(k)) o.written.push(k);
      // a daemon that has just arrived in a game is that game's again (one traded away and traded back, say)
      const mine = o.from.player === player ? o.from : o.with, arrived = phase === "swap" ? (mine === o.from ? o.with : o.from) : mine;
      s.ledger[gameId(mine.game)] = (s.ledger[gameId(mine.game)] ?? []).filter((p) => p !== arrived.personality >>> 0);
      if (o.state === "agreed" && o.kind === "full" && o.written.includes(`${o.from.player}:swap`) && o.written.includes(`${o.with.player}:swap`)) o.state = "done";
      if (o.state === "returning" && o.written.includes(`${o.from.player}:return`) && o.written.includes(`${o.with.player}:return`)) {
        o.state = "returned";
        for (const x of [o.from, o.with]) s.ledger[gameId(x.game)] = (s.ledger[gameId(x.game)] ?? []).filter((p) => p !== x.personality >>> 0);
      }
    }
    return true;
  });
}

// ---- C-641: THE HOARD's daemons ----
// the household, as the exchange knows it: on a home hub everyone; on THE COMMONS, the players of one home
const household = (s: State, a: string, b: string) => {
  const pa = s.players.find((p) => p.id === a), pb = s.players.find((p) => p.id === b);
  return !!pa && !!pb && (pa.home ?? "") === (pb.home ?? "");
};
const hoardLive = (h: Hoarded) => h.state === "leaving" || h.state === "held" || h.state === "arriving";
/** a daemon AWAY put in the household's hoard: it leaves its game at that game's next SYNC */
export function toHoard(store: Store, player: string, b: { game: GameKey; edition: string; record: string }, now = new Date()): Result<Hoarded> {
  return change(store, (s) => {
    const sd = side(player, b.game, b.edition, b.record);
    if (failed(sd)) return sd;
    if (gone(s, b.game, sd.personality)) return fail(`${sd.nickname} has left this game already`);                     // DRAFT
    if (holds(s, b.game, sd.personality)) return fail(`${sd.nickname} is already in a trade, or on its way to THE HOARD`);   // DRAFT
    if (borrowed(s, b.game, sd.personality)) return fail(`${sd.nickname} is on loan -- it goes home before it can be put anywhere`);   // DRAFT
    const h: Hoarded = { id: `h${s.next++}`, at: now.toISOString(), from: sd, state: "leaving", to: null, written: [], heldAt: null };
    (s.hoard ??= []).push(h);
    return h;
  });
}
// ---- C-676: DAEMONS LEFT AT A PLACE (the user, 2026-12-01) ----
// A daemon HELD in the household's hoard is LEFT at a place by the one who put it in, for the household or for their
// friends too. It is found by being there: whoever says they are within NEAR_M of it (the app, from where it is) sees it
// and may TAKE it -- a move, as any take from the hoard is, never a copy. Until then only its owner sees where it is; they
// CALL IT BACK into the household's hoard whenever they like. Every word DRAFT.
export const NEAR_M = 50;
const R_EARTH = 6_371_000;
/** metres between two places (haversine): plain arithmetic, the same on the phone and the hub */
export function metresBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** a place as a device said it, checked: a latitude and a longitude, not the empty 0,0 */
export function placeOf(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
  const a = Number(lat), o = Number(lon);
  if (lat === undefined || lat === null || lon === undefined || lon === null || !Number.isFinite(a) || !Number.isFinite(o) || Math.abs(a) > 90 || Math.abs(o) > 180 || (a === 0 && o === 0)) return null;
  return { lat: Math.round(a * 1e6) / 1e6, lon: Math.round(o * 1e6) / 1e6 };
}
/** may this player find and take a daemon left at a place: the household, and with "friends" the leaver's friends too */
const mayFind = (s: State, player: string, h: Hoarded) =>
  !!h.left && h.from.player !== player && (household(s, player, h.from.player) || (h.left.for === "friends" && friendsOf(s, h.from.player).includes(player)));
/** LEFT at a place: only one HELD, only by the one who put it in */
export function hoardLeave(store: Store, player: string, id: string, b: { lat?: unknown; lon?: unknown; for?: unknown }, now = new Date()): Result<Hoarded> {
  const at = placeOf(b.lat, b.lon);
  if (!at) return fail("where? a latitude and a longitude");                                                                 // DRAFT
  return change(store, (s) => {
    const h = (s.hoard ?? []).find((x) => x.id === id);
    if (!h || h.from.player !== player || h.state !== "held") return fail("only a daemon you put in, in the hoard and taken by no one, is left somewhere");   // DRAFT
    h.left = { ...at, for: b.for === "friends" ? "friends" : "household", at: now.toISOString() };
    return h;
  });
}
/** CALLED BACK: no longer at its place, in the household's hoard as before */
export function hoardCallBack(store: Store, player: string, id: string): Result<Hoarded> {
  return change(store, (s) => {
    const h = (s.hoard ?? []).find((x) => x.id === id);
    if (!h || h.from.player !== player || !h.left || h.state !== "held") return fail("that daemon is not left anywhere");   // DRAFT
    h.left = null;
    return h;
  });
}
/** what is left near where this player says they are: within NEAR_M, theirs to find, the nearest first. Never where
 *  else anything is left */
export function hoardNear(store: Store, player: string, b: { lat?: unknown; lon?: unknown }) {
  const here = placeOf(b.lat, b.lon);
  if (!here) return fail("where are you? a latitude and a longitude");                                                       // DRAFT
  const s = load(store);
  const name = (id: string) => { const p = s.players.find((x) => x.id === id); return p?.label ?? p?.name ?? "?"; };
  return { near: (s.hoard ?? []).filter((h) => h.state === "held" && mayFind(s, player, h))
    .map((h) => ({ h, m: metresBetween(here, h.left!) })).filter((x) => x.m <= NEAR_M).sort((a, b) => a.m - b.m)
    .map(({ h, m }) => ({ id: h.id, species: h.from.species, nickname: h.from.nickname, level: h.from.level, edition: h.from.edition,
                          by: name(h.from.player), for: h.left!.for, leftAt: h.left!.at, metres: Math.round(m) })) };
}
/** a daemon in the household's hoard taken into this player's game: it arrives at their next SYNC. Only one that has
 *  left its game already (HELD) is taken, so it is never in two games at once. C-676: one LEFT AT A PLACE is taken only
 *  there -- within NEAR_M of it -- by the household, or by the leaver's friends if it was left for them */
export function fromHoard(store: Store, player: string, id: string, b: { game?: GameKey; edition?: string; lat?: unknown; lon?: unknown }): Result<Hoarded> {
  return change(store, (s) => {
    const h = (s.hoard ?? []).find((x) => x.id === id);
    if (h?.left && h.state === "held") {
      const here = placeOf(b.lat, b.lon);
      if (!mayFind(s, player, h) && h.from.player !== player) return fail("no such daemon in the household's hoard");     // DRAFT
      if (h.from.player !== player && (!here || metresBetween(here, h.left) > NEAR_M)) return fail(`${h.from.nickname} is taken where it was left: go there`);   // DRAFT
    } else if (!h || !household(s, player, h.from.player)) return fail("no such daemon in the household's hoard");             // DRAFT
    if (h.state === "leaving") return fail(`${h.from.nickname} has not left its game yet: it goes at that game's next SYNC`);   // DRAFT
    if (h.state !== "held") return fail(`${h.from.nickname} has been taken already`);                                    // DRAFT
    if (!b.game || typeof b.game.name !== "string") return fail("which game?");
    if (b.edition !== "CONTENT" && b.edition !== "CONTEXT") return fail("which edition?");
    h.to = { player, game: b.game, edition: b.edition }; h.state = "arriving"; h.left = null;   // C-676: taken from its place
    return h;
  });
}
/** changed one's mind: a daemon still LEAVING stays in its game; one ARRIVING and not yet written goes back to the hoard */
export function hoardCallOff(store: Store, player: string, id: string): Result<Hoarded> {
  return change(store, (s) => {
    const h = (s.hoard ?? []).find((x) => x.id === id);
    if (h && h.state === "leaving" && h.from.player === player && !h.written.includes(`${player}:give`)) { h.state = "withdrawn"; return h; }
    if (h && h.state === "arriving" && h.to?.player === player && !h.written.includes(`${player}:swap`)) { h.state = "held"; h.to = null; return h; }
    return fail("that cannot be called off now");                                                                        // DRAFT
  });
}
// ---- C-679: RECENTLY DELETED -- a daemon deleted from the household's hoard is kept thirty days (DRAFT), then let go ----
export const HOARD_KEEP_DELETED_MS = 30 * 86_400_000;
const purgeAt = (h: Hoarded) => new Date(h.deletedAt ?? h.at).getTime() + HOARD_KEEP_DELETED_MS;
/** deleted: only one HELD (in no game, taken by no one), and only by the one who put it in (DRAFT) */
export function hoardDelete(store: Store, player: string, id: string, now = new Date()): Result<Hoarded> {
  return change(store, (s) => {
    const h = (s.hoard ?? []).find((x) => x.id === id);
    if (!h || h.from.player !== player || (h.state !== "held" && h.state !== "deleted")) return fail("only a daemon you put in, and no one is taking, is deleted");   // DRAFT
    if (h.state === "held") { h.state = "deleted"; h.deletedAt = now.toISOString(); h.left = null; }
    return h;
  });
}
/** brought back from RECENTLY DELETED: in the household's hoard again, as it was */
export function hoardRestore(store: Store, player: string, id: string, now = new Date()): Result<Hoarded> {
  return change(store, (s) => {
    const h = (s.hoard ?? []).find((x) => x.id === id);
    if (!h || h.state !== "deleted" || h.from.player !== player || now.getTime() >= purgeAt(h)) return fail("it is not in RECENTLY DELETED");   // DRAFT
    h.state = "held"; h.deletedAt = null;
    return h;
  });
}
/** deleted now: its record let go, never to come back. The LEDGER still says it left its game */
export function hoardPurge(store: Store, player: string, id: string): Result<{ id: string }> {
  return change(store, (s) => {
    const h = (s.hoard ?? []).find((x) => x.id === id);
    if (!h || h.state !== "deleted" || h.from.player !== player) return fail("it is not in RECENTLY DELETED");   // DRAFT
    s.hoard = (s.hoard ?? []).filter((x) => x !== h);
    return { id };
  });
}
/** THE SWEEP: every daemon deleted more than thirty days ago is let go. How many went */
export function hoardSweep(store: Store, now = new Date()): number {
  const s = load(store), gone = (s.hoard ?? []).filter((h) => h.state === "deleted" && now.getTime() >= purgeAt(h));
  if (!gone.length) return 0;
  return change(store, (t) => { const before = (t.hoard ?? []).length; t.hoard = (t.hoard ?? []).filter((h) => !(h.state === "deleted" && now.getTime() >= purgeAt(h))); return before - t.hoard.length; });
}
/** what a player sees of the household's hoard: every daemon in it or on its way, never a record; and C-679 their own
 *  RECENTLY DELETED */
export function hoardView(store: Store, player: string, now = new Date()) {
  const s = load(store);
  const name = (id: string) => { const p = s.players.find((x) => x.id === id); return p?.label ?? p?.name ?? "?"; };
  // C-676: one left at a place is found by being there -- listed only to its owner, with where it is
  return { daemons: (s.hoard ?? []).filter((h) => hoardLive(h) && household(s, player, h.from.player) && (!h.left || h.from.player === player)).map((h) => ({
    id: h.id, at: h.at, state: h.state, heldAt: h.heldAt, species: h.from.species, nickname: h.from.nickname, level: h.from.level, edition: h.from.edition,
    personality: h.from.personality, by: name(h.from.player), mine: h.from.player === player, taking: h.to?.player === player,
    takenBy: h.to ? name(h.to.player) : null, left: h.left && h.from.player === player ? h.left : null })),
    deleted: (s.hoard ?? []).filter((h) => h.state === "deleted" && h.from.player === player && now.getTime() < purgeAt(h)).map((h) => ({   // C-679
      id: h.id, species: h.from.species, nickname: h.from.nickname, level: h.from.level, edition: h.from.edition, personality: h.from.personality,
      deletedAt: h.deletedAt ?? h.at, purgeAt: new Date(purgeAt(h)).toISOString() })) };
}

// what a player sees: every open offer (theirs, to everyone, or to them) and their own trades, without records
// an offer as a player may see it: names, never a record or a game's secret id
export function shown(store: Store, player: string, o: Offer, s = load(store)) {
  const name = (id: string | null) => { const p = id ? s.players.find((x) => x.id === id) : null; return id ? p?.label ?? p?.name ?? "?" : null; };
  const brief = (x: Side | null) => x && { player: name(x.player), personality: x.personality, species: x.species, nickname: x.nickname, level: x.level, edition: x.edition };
  return { id: o.id, at: o.at, kind: o.kind, state: o.state, to: name(o.to), mine: o.from.player === player || o.with?.player === player,
           side: o.from.player === player ? "from" : o.with?.player === player ? "with" : null,   // which of the two is this player's
           from: brief(o.from), with: brief(o.with), agreedAt: o.agreedAt, done: o.state === "returned" || o.state === "done",
           held: o.written.filter((w) => w.endsWith(":swap")).length === 2,
           ...(o.item ? { item: o.item, given: o.written.includes(`${o.from.player}:give`) } : {}) };   // C-223: an item, and whether it has left the giver's save   // both SYNCs wrote the swap
}
export function board(store: Store, player: string, reach: Reach = everyone) {
  const s = load(store), show = (o: Offer) => shown(store, player, o, s);
  return {
    open: s.offers.filter((o) => o.state === "open" && (o.from.player === player || ((!o.to || o.to === player) && reach(player, o.from.player)
                                   && (!o.friends || friendsOf(s, o.from.player).includes(player))))).map(show),
    trades: s.offers.filter((o) => o.state !== "open" && o.state !== "withdrawn" && (o.from.player === player || o.with?.player === player)).map(show),
    players: s.players.filter((p) => p.id === player || reach(player, p.id)).map(view),
    friends: friendsView(s, player),                                                       // C-223
  };
}
