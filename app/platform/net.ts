// The app's way to the companion (C-157: out of App.tsx): where it is and the key (paired), the way from away (the relay),
// what was kept for when it cannot be reached (C-62), and api() -- every request goes through it.
import { hold, keepable, NOT_KEPT } from "./press";
import { refusal } from "./refused";
import { ringKept } from "./ring";
import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { GATE } from "../game/gate";
import { devRoute, onSession } from "../state/dev";              // C-275

// bindCompanion.sh sets EXPO_PUBLIC_DAEMONS_SERVER: an Android emulator reaches this machine at 10.0.2.2, not 127.0.0.1.
// C-27, C-53: on the phone the companion's address and its key are set at runtime -- by pairing -- and kept in the
// phone's secure storage; on the site, the server is this machine and needs no key.
// C-169: on the site, ?server= names another companion -- the DAEMONS playground shows its own this way, through its
// server (http://mac:4740/companion/content). A link anyone can make chooses where the site sends what it writes, so only
// this machine's kinds of address are taken: loopback, private and the tailnet's, localhost, .local, .ts.net or a bare
// name. And it is never kept: a plain visit is back on the companion the site was built for.
function nearServer(asked: string | null): string | null {
  if (!asked) return null;
  let u: URL;
  try { u = new URL(asked); } catch { return null; }
  if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password || u.search || u.hash) return null;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  const a = Number(v4?.[1]), b = Number(v4?.[2]);
  const near = v4 ? a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
                    (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)                    // 100.64/10: the tailnet
    : h.includes(":") ? h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)   // fc00::/7, fe80::/10
    : h === "localhost" || h.endsWith(".local") || h.endsWith(".ts.net") || (!!h && !h.includes("."));
  return near ? u.origin + u.pathname.replace(/\/+$/, "") : null;
}
const linked = Platform.OS === "web" && typeof window !== "undefined" && window.location
  ? nearServer(new URLSearchParams(window.location.search).get("server")) : null;
// C-170: a site exported for the companion to serve itself (EXPO_PUBLIC_DAEMONS_SERVER=origin) asks whatever served it --
// the hub at 10.0.0.69:4730, daemons-hearth:4730 on the tailnet or daemons-hearth.local -- so one export works at every address
const built = process.env.EXPO_PUBLIC_DAEMONS_SERVER;
const served = built === "origin" && Platform.OS === "web" && typeof window !== "undefined" && window.location ? window.location.origin : null;
export let SERVER = linked ?? served ?? (built !== "origin" ? built : undefined) ?? "http://127.0.0.1:4730";

// C-111: the phone hosting on its own -- no computer; every request is answered on the phone (local.ts)
export let ALONE = false;

export let TOKEN: string | null = null;
// C-752: this device's key as a request carries it -- every fetch that is not api() asks here, not by hand
export const authHeader = (): Record<string, string> => (TOKEN ? { authorization: `Bearer ${TOKEN}` } : {});

// C-56: away from home, the phone reaches the companion through the user's n8n (docs/REMOTE.md). Home is tried first,
// briefly; whichever way answered is kept for a minute, so a walk does not pay the wait on every request.
export let AWAY: string | null = null;

export let route = { away: false, until: 0 };

// The way home on the tailnet (the user, 2026-11-16, away on another Wi-Fi with Tailscale on: the phone held only the
// home Wi-Fi's 10.0.0.69, which nothing on the tailnet routes, so every talk went through the relay and the daemon spoke
// in the phone's own voice). The hub says its tailnet address when paired and in /api/version; home is asked at the
// address paired with, then on the tailnet, and only then through the relay. Whichever answered is used for a minute --
// for the API and for what is fetched by address (a voice's stream, art, the link cable): homeBase().
export let TAILNET: string | null = null;
let near: { base: string; until: number } | null = null;
export const homeBase = () => (near && Date.now() < near.until ? near.base : SERVER);
const homeBases = () => { const b = homeBase(); return [b, ...[SERVER, TAILNET].filter((x): x is string => !!x && x !== b)]; };
let tailnetAsked = false;
export async function keepTailnet(t: unknown) {
  if (typeof t !== "string" || !/^https?:\/\/[^/?#\s]+$/.test(t) || t === TAILNET) return;
  TAILNET = t;
  if (ON_PHONE) await SecureStore.setItemAsync("tailnet", t, KEEP).catch(() => {});
}

export const isAway = () => route.away;

// C-107 (the user, 2026-10-11: six relay runs at once, each a minute long): until the relay has been seen to reach the
// companion, it is asked one request at a time and the rest wait on that answer; when the companion did not answer it,
// the relay is not asked again for RELAY_REST_MS -- the phone shows what it kept instead.
export const RELAY_REST_MS = 30000;

export let relayOkUntil = 0, relayDownUntil = 0;

export let relayTrial: Promise<unknown> | null = null;

// C-61: pairing again -- the stored address and key are dropped and the app goes back to PAIR THIS PHONE.
export let unpaired: () => void = () => {};

// C-795: what is held here of the household this phone is paired with and no one else's (CHAT's turns): `send`, what it is
// owed, home before the phone leaves; `clear`, all of it let go. And each leaving is counted: a request begun in one household
// goes no further once the phone has left it, or its words would reach the next one's hub.
export const leaving = new Set<{ send: () => Promise<unknown>; clear: () => void }>();
const SEND_HOME_MS = 4000;
let households = 0;
function leave() { households++; leaving.forEach((l) => l.clear()); }

export async function pairAgain() {
  if (ON_PHONE && TOKEN && !ALONE)
    await Promise.race([Promise.allSettled([...leaving].map((l) => l.send())), new Promise((ok) => setTimeout(ok, SEND_HOME_MS))]);
  if (ON_PHONE && LOCAL && TOKEN && !ALONE) {                // C-666: what the copy holds goes home first, then the copy goes
    await LOCAL.keepInStep(homeBase(), TOKEN, null, timedFetch).catch(() => {});
    LOCAL.dropCopy();
    await VAULT?.forgetKeys();                                 // C-477: and the household's keys with it
  }
  leave();                                                     // before the pairing goes: an app closed halfway holds nothing
  if (ON_PHONE) for (const k of ["server", "token", "away", "tailnet", "alone"]) await SecureStore.deleteItemAsync(k, KEEP).catch(() => {});
  else webStore.set(null);                                     // C-170: the site's key
  TOKEN = null; AWAY = null; route = { away: false, until: 0 }; ALONE = false;
  TAILNET = null; near = null; tailnetAsked = false;           // C-795: the old hub's other address, never the new one's words
  leave();                                                     // and what came meanwhile
  WIDGET?.shareWithWidget(null);
  unpaired();
}

// C-62: everything the companion has shown, kept on the phone -- every answer to a GET and every daemon's picture --
// so the app opens on what it last saw when the companion cannot be reached, says so, and holds a ticked step until
// the companion answers again. Each time the app opens and reaches the companion it fetches all of it at once.
export type Kept = { at: string | null; paths: Record<string, unknown>; art: Record<string, string>;
              queue: { path: string; body: unknown }[] };

export let KEPT: Kept = { at: null, paths: {}, art: {}, queue: [] };

export let OFFLINE: string | null = null;
                  // when what is on screen was kept, while the companion is away
export const offlineHeard = new Set<() => void>();

export const keptFile = () => new File(Paths.document, "kept.json");

export async function loadKept() {
  if (!ON_PHONE) return;
  try {
    const f = keptFile();
    if (f.exists) KEPT = { ...KEPT, ...JSON.parse(await f.text()) };
  } catch { /* a damaged file is only a cache: start again */ }
}

export let keepTimer: ReturnType<typeof setTimeout> | null = null;

export function saveKept(now = false) {
  if (!ON_PHONE) return;
  if (keepTimer) clearTimeout(keepTimer);
  const write = () => { try { const f = keptFile(); if (!f.exists) f.create(); f.write(JSON.stringify(KEPT)); } catch { /* next time */ } };
  if (now) write(); else keepTimer = setTimeout(write, 800);
}

// C-795: what was kept of these paths let go at once (a conversation deleted) -- and an answer already on its way when they
// were is shown, not kept, or it would bring them back
let drops = 0;
export function dropKept(which: (path: string) => boolean) {
  drops++;
  for (const p of Object.keys(KEPT.paths)) if (which(p)) delete KEPT.paths[p];
  saveKept(true);
}

export function setOffline(at: string | null) {
  if (OFFLINE === at) return;
  const back = OFFLINE !== null && at === null;
  OFFLINE = at;
  offlineHeard.forEach((f) => f());
  if (back) keepCopy(true);                                   // C-666: what was ticked on the copy away goes home
}

// C-666: the phone's own copy of the household's GOALS (local.ts), kept in step with home -- when the app opens paired,
// every few minutes while it is open, soon after a GOALS write home answered, and when home answers again after being
// away. Only at home or on the tailnet (the relay never carries PRAXIS), each request given a time limit, one at a time.
export const COPY_EVERY_MS = 3 * 60_000;
const GOALS_WRITE = /^\/api\/(steps\/\d+\/(done|undo)|goal(\/step|\/milestone|\/remove)?|goals)$/;
const CARRY_WRITE = /^\/api\/devices\/(carry|yours)$/;   // each answered with /api/devices itself
let copySoon: ReturnType<typeof setTimeout> | null = null, copyEvery: ReturnType<typeof setInterval> | null = null;
export const SITE_WAIT_MS = 60_000;   // C-802: the longest the site waits on its companion for a read
export const timedFetch: typeof fetch = async (input, init) => {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
  try { return await fetch(input, { ...init, signal: stop.signal }); } finally { clearTimeout(t); }
};
export function keepCopy(soon = false) {
  if (!ON_PHONE || ALONE || !LOCAL || !TOKEN) return;
  const go = async () => {
    if (!TOKEN || ALONE) return;
    const token = TOKEN, base = homeBase();
    if (!(route.away && Date.now() < route.until)) {           // away through the relay, home is not asked
      const device = WIDGET ? await WIDGET.widgetId().catch(() => null) : null;
      const home = await LOCAL!.keepInStep(base, token, device, timedFetch).then(() => true, () => false);
      if (home) { await VAULT?.takeKeys(base, token, timedFetch).catch(() => false); return; }   // C-477: the keys, at home
    }
    const px = LOCAL!.copyPraxis();                            // C-477: home did not answer -- the copy and THE VAULT
    if (px && VAULT) await VAULT.exchangeAway(px, timedFetch).catch(() => null);
  };
  if (!copyEvery) copyEvery = setInterval(() => { go(); }, COPY_EVERY_MS);
  if (copySoon) clearTimeout(copySoon);
  copySoon = setTimeout(() => { copySoon = null; go(); }, soon ? 1500 : 0);
}

// C-795: the companion has just answered: what waited for it goes
export function reached() {
  setOffline(null);
  if (KEPT.queue.length) sendHeld();
}

// homeOnly: C-795, home was not reached and it may not go by the relay -- which says nothing of the rest
export class Unreachable extends Error { name = "Unreachable"; constructor(m?: string, readonly homeOnly = false) { super(m); } }
     // by name too: handheld.ts tells it from a NO
export { keepable, NOT_KEPT };                                       // C-795: in press.ts, plain code a test can run

export const LATEST_ONLY = /^\/api\/(settings|talk\/settings|device\/settings|profile)$/;

export const ON_PHONE = Platform.OS !== "web";

// C-170: the site is the companion's own computer's when the server it asks is this machine (a Metro site, or the hub's
// through its tunnel) -- then it needs no key, and shows what only that machine may do (pairing codes, the network, the
// relay). Anywhere else -- the hub's site from another computer or over the tailnet -- it pairs as a phone does.
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|localhost|\[::1\]|::1)$/i;
export const SITE_HOME = !ON_PHONE && (() => { try { return LOOPBACK.test(new URL(SERVER).hostname); } catch { return false; } })();
// The review (2026-10-28, with C-169's ?server=): the site's key is kept PER SERVER, under the address it was paired
// with -- one key for the whole browser went to whatever a ?server= link named. And a site away from the companion's
// machine pairs only when its server asks for a key: one that answers without (the DAEMONS playground's companion,
// through the playground's own server) is used as it is (loadConnection), and KEYED turns false.
export let KEYED = ON_PHONE || !SITE_HOME;
const tokenKey = (server: string) => `daemons-companion-token@${server.replace(/\/+$/, "")}`;
const OLD_WEB_TOKEN = "daemons-companion-token";           // C-170's one key, before it was per server
const webStore = {
  get: () => {
    try {
      const t = window.localStorage.getItem(tokenKey(SERVER));
      if (t || linked) return t;                           // a ?server= site never inherits the old key
      const old = window.localStorage.getItem(OLD_WEB_TOKEN);   // it was paired with the site's own server: this one
      if (old) { window.localStorage.setItem(tokenKey(SERVER), old); window.localStorage.removeItem(OLD_WEB_TOKEN); }
      return old;
    } catch { return null; }
  },
  set: (t: string | null, server = SERVER) => {
    try { if (t) window.localStorage.setItem(tokenKey(server), t); else window.localStorage.removeItem(tokenKey(server)); } catch {}
  },
};
export const keepSiteToken = (t: string | null, server = SERVER) => webStore.set(t, server);
// Whether the server answers this site with no key at all -- once, at load, and briefly
async function answersWithoutKey(): Promise<boolean> {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 4000);
  try { return (await fetch(SERVER + "/api/today", { signal: stop.signal })).ok; } catch { return false; } finally { clearTimeout(t); }
}

// C-57: readable after the phone's first unlock, not only while it is unlocked -- iOS may open the app in a locked
// pocket when the handheld has something to say, and the app needs its key and the handheld's id then.
export const KEEP = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export async function keepAfterFirstUnlock() {
  if (await SecureStore.getItemAsync("keychain-after-first-unlock")) return;
  for (const k of ["server", "token", "away", "handheld", "handheld-waiting"]) {
    const v = await SecureStore.getItemAsync(k);
    if (v !== null) { await SecureStore.deleteItemAsync(k); await SecureStore.setItemAsync(k, v, KEEP); }
  }
  await SecureStore.setItemAsync("keychain-after-first-unlock", "1", KEEP);
}

export async function loadConnection(): Promise<boolean> {
  if (!ON_PHONE) {                                                                       // C-170
    if (!KEYED) return true;
    TOKEN = webStore.get();
    if (TOKEN) return true;
    if (await answersWithoutKey()) { KEYED = false; return true; }                         // the review: keyless
    return false;
  }
  await keepAfterFirstUnlock().catch(() => {});
  await loadKept();
  for (const [p, uri] of Object.entries(KEPT.art)) ART.set(p, uri);
  if (LOCAL && await SecureStore.getItemAsync("alone") === "1") { await hostAlone(); return true; }   // C-111
  const server = await SecureStore.getItemAsync("server"), token = await SecureStore.getItemAsync("token");
  AWAY = await SecureStore.getItemAsync("away");
  TAILNET = await SecureStore.getItemAsync("tailnet");
  if (server && token) {
    SERVER = server; TOKEN = token; WIDGET?.shareWithWidget({ server, token, away: AWAY });
    LOCAL?.handOverOwed(server, token).catch(() => null).then(() => keepCopy());   // C-431: what a phone that hosted alone still owes its hub; C-666: then its copy
    return true;
  }
  return false;
}

// C-55: the handheld's link over Bluetooth, carried by the phone (handheld.ts) -- only on the phone; the site has the cable.
export const HANDHELD: typeof import("./handheld").handheld | null = ON_PHONE ? require("./handheld").handheld : null;

export type HandheldNow = import("./handheld").Handheld;

// C-15: the phone meets others nearby (beacon.ts) -- only on the phone, which can advertise and listen
export const MEETING: typeof import("./beacon").meeting | null = ON_PHONE ? require("./beacon").meeting : null;

// C-100: the daemon on the home screen (widget.ts, targets/widget) -- an iOS widget; C-696: on Android there is none
// to draw, and widget.ts keeps only what the app needs of it there: this phone's own id, so its daemon is the one it carries
export const WIDGET: typeof import("./widget") | null = Platform.OS === "ios" || Platform.OS === "android" ? require("./widget") : null;

// C-111: the companion's own rules on the phone, for a phone hosting on its own
export const LOCAL: typeof import("./local") | null = ON_PHONE ? require("./local") : null;
// C-477: THE VAULT on the phone -- the household's keys, kept sealed, and the copy's exchange with the vault away from home
export const VAULT: typeof import("./vault") | null = ON_PHONE ? require("./vault") : null;
// C-80: the phone says which device it is on every request -- its widget's id, as ?device= (the relay passes the query on,
// not headers) -- so talk, its voice, care and life are for the daemon this phone carries, never the companion's first
// away (the user, 2026-10-28: SEEKMUSAI carried, OVERLOADED answered)
let MY_ID: string | null = null;
export async function asThisDevice(path: string): Promise<string> {
  if (!ON_PHONE || !WIDGET || /[?&]device=/.test(path)) return path;
  try { MY_ID ??= await WIDGET.widgetId(); } catch { return path; }
  return MY_ID ? `${path}${path.includes("?") ? "&" : "?"}device=${encodeURIComponent(MY_ID)}` : path;
}
// C-795: CHAT's words, said, kept, read, dictated, or made into a voice or a song, go by the player's relay only under THE MIND's ANYWHERE
// (its n8n may keep what it carries): else home, the tailnet, or nowhere. Deleting a conversation carries none.
const chatJobs = new Set<string>();                        // an answer being made of them, asked for later
const jobOf = (path: string) => /^\/api\/device\/talk\/([^?]+)/.exec(path)?.[1];
const CHAT_WORDS = /^\/api\/chat(s?(\?|$)|\/(?!forget(\?|$)))/, CHAT_SUNG = /^\/api\/sung\/[0-9a-f]{32}\/voice\?about=1(&|$)/, CHAT_SOUND = /^\/api\/(ai\/speak|sing\/own)(\?|$)/, HEARD = /^\/api\/ai\/hear(\?|$)/;
const chatWords = (path: string, body: unknown) => CHAT_WORDS.test(path) || CHAT_SUNG.test(path) || chatJobs.has(jobOf(path) ?? "")
  || (CHAT_SOUND.test(path) && (body as { personality?: unknown } | null | undefined)?.personality !== undefined)
  || (HEARD.test(path) && (body as { chat?: unknown } | null | undefined)?.chat === true);
// C-801: a 502/503/504 through the relay is the relay's own failure only when it is not the companion's own answer -- the
// hub answers 503 for its own reasons ("the save could not be read just now"), and that rested the relay for 30 s, so the
// next CHAT away failed at once without asking it (2026-12-09). The relay's own: not JSON (the tunnel's page), no error,
// or the relay's words when the companion did not answer it.
const RELAY_OWN = "the companion is not answering";
const relayFailed = async (r: Response) => {
  if (![502, 503, 504].includes(r.status)) return false;
  const j = await r.clone().json().catch(() => null) as { error?: unknown } | null;
  return !j || typeof j.error !== "string" || j.error.startsWith(RELAY_OWN);
};
const relayBarred = () => ringKept("talk").then((r) => r !== "anywhere", () => true);   // as it is now; not known, not sent

export async function apiLive<T>(path: string, body?: unknown): Promise<T> {
  const household = households;                                          // C-795
  const stillHere = () => { if (household !== households) throw new Unreachable("this phone has left that companion"); };
  path = await asThisDevice(path);
  if (ALONE && LOCAL) {                                                  // C-111: answered here, by the same rules
    const r = await LOCAL.localApi(path, body);
    if (r.status >= 400) throw new Error((r.body as { error?: string })?.error ?? `the phone answered ${r.status}`);
    return r.body as T;
  }
  const words = chatWords(path, body), barred = async () => words && await relayBarred();
  const notHome = () => new Unreachable("The companion was not reached at home or on the tailnet, and THE MIND keeps CHAT off the way from away.", true);   // DRAFT
  const auth = authHeader();
  const init: RequestInit = body === undefined ? { headers: auth }
    : { method: "POST", headers: { "content-type": "application/json", ...auth }, body: JSON.stringify(body) };
  let r: Response | undefined;
  // C-61: home is always asked with a time limit on the phone. Without one, a phone off the home network (or holding
  // an old address for it) waited on iOS's own timeout and every screen said "Loading..." for good (2026-10-06).
  // a talk or a voice answers only once it is whole -- the module setting a daemon up, hearing it, thinking: seconds more
  // than 8 on LTE, and the watch's talk through the phone came back "the phone did not answer" (the user, 2026-10-28).
  // Never cut short and tried again by the relay either: that would ask the same talk twice.
  const slow = /^\/api\/(ai\/|sing\/own)/.test(path) ? 45000 : 0;
  const homeAt = async (base: string, ms: number) => {
    stillHere();
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
    try { return await fetch(base + path, { ...init, signal: stop.signal }); } finally { clearTimeout(t); }
  };
  const homeWithin = (ms: number) => async () => {                      // at the paired address, then on the tailnet
    let failed: unknown;
    for (const b of homeBases()) {
      try { const r = await homeAt(b, ms); if (household === households) near = { base: b, until: Date.now() + 60000 }; return r; } catch (e) { failed = e; }
    }
    throw failed;
  };
  // home is first asked a quick question: only a home that answers it is given the long wait (the review: every talk away
  // waited 45 s on an unreachable home before the relay; C-197: and, with no relay, before the phone answered a watch)
  const longHome = async (quick = 2500) => {
    for (const b of homeBases()) {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), quick);
      try { await fetch(`${b}/api/version`, { headers: auth, signal: stop.signal }); } catch { continue; } finally { clearTimeout(t); }
      stillHere();
      near = { base: b, until: Date.now() + 60000 };
      return homeAt(b, slow);
    }
    throw new Error("home did not answer");
  };
  // a phone paired before the hub said its tailnet address learns it once a run, by whichever way answers
  if (ON_PHONE && !TAILNET && !tailnetAsked && path !== "/api/version") {
    tailnetAsked = true;
    apiLive<{ tailnet?: string | null }>("/api/version").then((v) => { stillHere(); return keepTailnet(v.tailnet); }).catch(() => { tailnetAsked = false; });
  }
  if (!ON_PHONE) {
    stillHere();
    // C-802: the site's reads have a time limit too, a generous one: a companion that hangs said "Loading..." until the
    // browser gave up, minutes later. A write is waited on as before -- a restore or a backup proved answers only when done
    const stop = new AbortController(), t = body === undefined ? setTimeout(() => stop.abort(), SITE_WAIT_MS) : undefined;
    try { r = await fetch(SERVER + path, t ? { ...init, signal: stop.signal } : init).catch(() => { throw new Unreachable(`The companion at ${SERVER} did not answer. Is it running?`); }); }   // DRAFT; C-795
    finally { clearTimeout(t); }
  }
  else if (!AWAY) {
    // no relay to fall back on, so a slow home (C-109) is given as long to answer as any request
    try { r = await (slow ? longHome(8000) : homeWithin(8000)()); }
    catch { throw new Unreachable(`The companion at ${SERVER}${TAILNET ? ` (or ${TAILNET} on the tailnet)` : ""} did not answer. Is this phone on the home Wi-Fi or the tailnet, and the companion running?`); }
  }
  else if (await barred()) {
    const away = route.away && Date.now() < route.until;       // the relay answered a moment ago: home is asked briefly
    try { r = await (slow ? longHome : homeWithin(away ? 2500 : 8000))(); route = { away: false, until: Date.now() + 60000 }; }
    catch { stillHere(); throw notHome(); }
  }
  else {
    const home = slow ? longHome : homeWithin(2500);
    const resting = () => new Unreachable("the companion did not answer the relay a moment ago");
    const away = async () => {
      if (Date.now() < relayDownUntil) throw resting();
      while (relayTrial && Date.now() >= relayOkUntil) await relayTrial.catch(() => {});        // C-107
      if (Date.now() < relayDownUntil) throw resting();
      if (words && await relayBarred()) throw notHome();       // THE MIND's ring changed while home was waited on
      stillHere();
      const ask = fetch(AWAY!, { method: "POST", headers: { "content-type": "application/json", ...auth },
                                 body: JSON.stringify({ method: body === undefined ? "GET" : "POST", path, body }) });
      const down = () => { relayDownUntil = Date.now() + RELAY_REST_MS; relayOkUntil = 0; route = { away: false, until: 0 }; };
      const heard = ask.then(async (r) => { if (await relayFailed(r)) down(); else relayOkUntil = Date.now() + 60000; }, down);
      if (Date.now() >= relayOkUntil) relayTrial = heard.finally(() => { relayTrial = null; });
      return ask;
    };
    const ways = route.away && Date.now() < route.until ? [away, home] : [home, away];
    let failed: unknown;
    let viaAway = false;
    for (const way of ways) {
      try { r = await way(); viaAway = way === away; route = { away: viaAway, until: Date.now() + 60000 }; break; } catch (e) { failed = e; }
    }
    // C-109 (the user, 2026-10-11, at home: the widget's FEED was "kept until home answers"): home is asked briefly
    // first so a phone away does not wait on it -- but at home a slow answer (a .local name looked up) lost that race
    // and the relay could not reach the companion either. When the relay fails, home is asked once more, in full.
    const relayOwn = !!r && viaAway && await relayFailed(r);
    if (!r || relayOwn) {
      try { r = await (slow ? longHome : homeWithin(8000))(); viaAway = false; route = { away: false, until: Date.now() + 60000 }; } catch {}
    }
    if (!r && await barred()) throw notHome();
    if (!r) throw new Unreachable(`Neither the companion at ${SERVER}${TAILNET ? `, on the tailnet,` : ""} nor the way from away answered.`);
    // C-86: the relay answered, but for the companion -- "not answering", a gateway timeout -- so the companion is
    // out of reach (asleep, or still making a voice): that is being away, and the phone shows what it kept.
    if (viaAway && relayOwn) {
      const why = await r.json().catch(() => ({}));
      route = { away: false, until: 0 };                                                        // C-107
      throw new Unreachable(why.error ?? "the companion did not answer the relay");
    }
  }
  const j = await r.json();
  if (!r.ok) throw refusal(r.status, j);                                  // C-795: with its status and code
  if (words && j?.status === "waiting" && typeof j.id === "string") {
    chatJobs.add(j.id);
    if (chatJobs.size > 100) chatJobs.delete(chatJobs.values().next().value!);
  }
  return j as T;
}

// C-86 (the user, 2026-10-08: away, the app was blank): what the phone already holds is shown first. A GET it has
// kept answers from the phone if the companion has not answered within KEPT_FIRST_MS, and the live answer, when it
// comes, is kept and -- if it differs -- tells the app to draw the screen again (freshHeard).
export const KEPT_FIRST_MS = 1200;

// C-795: told each answer the companion gives a GET that is kept, when it comes (`asked`, when it was asked for) -- however
// late, and whether or not what was kept was shown first
export const liveHeard = new Set<(path: string, answer: unknown, asked: string) => void>();

export const freshHeard = new Set<() => void>();

// The flicker (the user, 2026-10-15: "the device one flickers so often u can't use it, settings also flicker and
// profile"): every changed answer re-made the whole screen (the ScrollView's key), and DEVICE asks every 1.5 s, so it
// was torn down and built again every few seconds. Now the screen is drawn again only when it was drawn from what was
// kept -- the live answer came too late (KEPT_FIRST_MS) -- and a screen that polls (POLLED) redraws itself.
export const POLLED = /^\/api\/(device\/(link|state|commands)|broadcasts)/;
   // the review, 2026-10-18: news and the handheld's polls too
// An answer the companion gives once and then forgets -- the board's waiting commands (taken as they are answered): never
// kept, never served from what was kept, or an old command reaches the board again (the review, 2026-10-18)
export const ONE_SHOT = /^\/api\/(device\/commands|device\/talk\/|daemon\/bubble\/voice|sung\/|paintings\/|save\/|game\/)/;   // C-188: a save is never kept; C-216: nor a testing build; a talk's answer (the review: kept, then served first, mid-talk)   // C-803: nor a bubble's voice (kept as a file, bubbles.ts)

export async function liveAndKeep<T>(path: string, servedKept: () => boolean): Promise<T> {
  const was = drops, asked = new Date().toISOString(), j = await apiLive<T>(path);
  if (was !== drops) return j;                           // C-795
  const changed = JSON.stringify(KEPT.paths[path]) !== JSON.stringify(j);
  KEPT.paths[path] = j; KEPT.at = new Date().toISOString();
  liveHeard.forEach((f) => f(path, j, asked));
  if (changed) saveKept();                               // the review, 2026-10-18: the same answer is not written again
  setOffline(null);
  if (KEPT.queue.length) sendHeld();
  if (changed && servedKept() && !POLLED.test(path)) freshSoon();
  return j;
}

export let freshTimer: ReturnType<typeof setTimeout> | null = null;

// C-344: the screens that ask again because of a fresher answer are answered from what was just kept, for a moment, and
// not from the companion -- asked live, a slow answer that changes every time (THE TALK's health) heard fresher again,
// and again, for as long as the screen was open
let keptOnlyUntil = 0;
export function freshSoon() {                     // many answers at once (keepEverything) redraw the screen once, not each
  if (freshTimer) clearTimeout(freshTimer);
  freshTimer = setTimeout(() => { freshTimer = null; keptOnlyUntil = Date.now() + 1500; freshHeard.forEach((f) => f()); }, 600);
}

// C-275: DEVELOPER MODE's game session -- a read asked as </> has it (a book as if held, an event unheld), in memory
// only, before it reaches the companion or what the phone kept; a change there reads every screen again
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const d = body === undefined ? devRoute(path) : null;
  if (!d) return apiTruth<T>(path, body);
  const r = await apiTruth<any>(d.path);
  return (d.answer ? d.answer(r) : r) as T;
}
onSession(() => freshSoon());

// C-62: every request goes through here. An answer is kept; no answer falls back to what was kept.
export async function apiTruth<T>(path: string, body?: unknown): Promise<T> {
  // C-188: paired, SYNC writes the companion's mirror of the game's save -- the game hands its save over and pauses first,
  // and takes back what SYNC wrote before it goes on (game/gate.ts; hosting alone, local.ts holds it the same way)
  if (path === "/api/sync" && body !== undefined) forgetPartyArt();
  if (path === "/api/sync" && body !== undefined && !ALONE && ON_PHONE) {
    await GATE.hold();
    try { return await apiLive<T>(path, body); } finally { GATE.release(); }
  }
  if (ON_PHONE && body === undefined && !path.startsWith("/api/art") && !ONE_SHOT.test(path) && path in KEPT.paths) {
    if (Date.now() < keptOnlyUntil && !POLLED.test(path)) return KEPT.paths[path] as T;   // C-344
    let servedKept = false;
    const live = liveAndKeep<T>(path, () => servedKept).catch((e) => {
      if (!(e instanceof Unreachable)) throw e;                     // the companion answered "no"
      if (!e.homeOnly) setOffline(KEPT.at);
      const c = LOCAL?.fromCopy(path);                              // C-666: GOALS from the phone's own copy
      return (c && c.status < 400 ? c.body : KEPT.paths[path]) as T;
    });
    const kept = new Promise<T>((res) => setTimeout(() => {
      servedKept = true;
      const c = LOCAL?.fromCopy(path);                              // C-666: the copy holds what was ticked away too
      res((c && c.status < 400 ? c.body : KEPT.paths[path]) as T);
    }, KEPT_FIRST_MS));
    return Promise.race([live, kept]);
  }
  const was = drops, asked = new Date().toISOString();
  try {
    const j = await apiLive<T>(path, body);
    if (ON_PHONE) {
      if (was === drops && body === undefined && !path.startsWith("/api/art") && !ONE_SHOT.test(path)) {
        const changed = JSON.stringify(KEPT.paths[path]) !== JSON.stringify(j);   // the review, 2026-10-18: kept.json
        liveHeard.forEach((f) => f(path, j, asked));
        KEPT.paths[path] = j; KEPT.at = new Date().toISOString();                  // (all the art in it) was written
        if (changed) saveKept();                                                    // after every poll, every 1.5 s
      }
      if (was === drops && CARRY_WRITE.test(path) && Array.isArray((j as { devices?: unknown } | null)?.devices)) {   // C-795: whom it carries now
        KEPT.paths["/api/devices"] = j; saveKept();
      }
      setOffline(null);
      if (KEPT.queue.length) sendHeld();
      if (body !== undefined && GOALS_WRITE.test(path)) keepCopy(true);   // C-666: the copy takes it soon
    }
    return j;
  } catch (e) {
    if (!ON_PHONE || !(e instanceof Unreachable)) throw e;           // the companion answered "no": that is not offline
    const c = LOCAL?.fromCopy(path, body);                           // C-666: GOALS from the phone's own copy, ticks too
    if (c) {
      setOffline(KEPT.at ?? new Date().toISOString());
      if (c.status >= 400) throw new Error((c.body as { error?: string })?.error ?? `the phone answered ${c.status}`);
      return c.body as T;
    }
    if (body === undefined && !ONE_SHOT.test(path) && path in KEPT.paths) { if (!e.homeOnly) setOffline(KEPT.at); return KEPT.paths[path] as T; }
    if (body !== undefined && keepable(path)) {
      // the same settings changed twice while away: one change carrying both (the review: {provider} then {first} kept
      // only {first}), the later word for any field changed both times
      if (LATEST_ONLY.test(path)) {
        const was = KEPT.queue.filter((q) => q.path === path).reduce((m, q) => ({ ...m, ...(q.body as object) }), {});
        KEPT.queue = KEPT.queue.filter((q) => q.path !== path);
        body = { ...was, ...(body as object) };
      }
      KEPT.queue = hold(KEPT.queue, path, body); saveKept(); setOffline(KEPT.at);   // C-584: a care says when it was pressed, and is counted once
      throw new Error("Kept on this phone. It goes to the companion the next time it answers.");
    }
    throw e;
  }
}

// C-180: a talk or a reading asked for later -- answered at once with an id, then fetched until it is ready, so nothing
// waits on a model with a request held open (the phone's 8 s gave up on a slow one). `onWait` hears how it stands
// (waiting, and how many are ahead; thinking). A companion that does not know ?async=1 answers in full, and that is used.
export async function apiLater<T>(path: string, body: unknown, onWait?: (status: string, ahead: number | null) => void): Promise<T> {
  if (ALONE) return api<T>(path, body);                     // the phone alone answers itself (local.ts)
  const first = await api<T & { id?: string; status?: string }>(path + (path.includes("?") ? "&" : "?") + "async=1", body);
  if (!first.id || first.status !== "waiting") return first;
  const until = Date.now() + 120000;
  for (let wait = 400; Date.now() < until; wait = Math.min(wait + 200, 1500)) {
    await new Promise((ok) => setTimeout(ok, wait));
    const r = await api<T & { status: string; ahead: number | null; error: string | null }>(`/api/device/talk/${first.id}`);
    if (r.status === "done") return r;
    if (r.status === "failed") throw new Error(r.error ?? "the answer did not come");
    onWait?.(r.status, r.ahead);
  }
  throw new Unreachable("the answer took more than two minutes");
}

export let sending = false;

export async function sendHeld() {
  if (sending) return;
  sending = true;
  try {
    while (KEPT.queue.length) {
      try { await apiLive(KEPT.queue[0].path, KEPT.queue[0].body); }
      catch (e) {
        if (e instanceof Unreachable) throw e;                          // still away: keep it and the rest
        // C-87: the companion answered NO (a step since deleted, a goal already finished) -- that one is done with, and
        // must not hold back everything kept after it
      }
      KEPT.queue.shift(); saveKept();
    }
  } catch { /* still away: keep the rest */ } finally { sending = false; }
}

export async function keepEverything() {
  if (!ON_PHONE) return;
  let moved = false;
  for (const p of ["/api/today", "/api/goal", "/api/goals", "/api/party", "/api/profile", "/api/index", "/api/meetings", "/api/daemon/life", "/api/walk",
                   "/api/settings", "/api/talk/settings", "/api/device/settings",   // C-92: SETTINGS opens away too
                   "/api/devices",                    // C-795: whom this phone carries, so what is said to it away is kept as its
                   "/api/notebook", "/api/progress", "/api/broadcasts", "/api/guide"]) {   // C-125, C-128/129, C-134, C-145: PROFILE, LIBRARY, NEARBY away
    const before = JSON.stringify(KEPT.paths[p]);
    await liveAndKeep(p, () => false).catch(() => {});
    if (JSON.stringify(KEPT.paths[p]) !== before) moved = true;
  }
  if (moved) freshSoon();                 // the screen drawn again once if anything moved -- not once per answer
  if (OFFLINE) return;
  // C-86: each party daemon's INDEX entry too, so opening one away from home needs nothing from home
  const carried = (KEPT.paths["/api/party"] as { party?: { species: number }[] } | undefined)?.party ?? [];
  for (const d of carried) await liveAndKeep(`/api/species/${d.species}`, () => false).catch(() => {});
  await artByJson("/art/species/1.png").catch(() => {});                // the whole INDEX's pictures, in one request
  const party = (KEPT.paths["/api/party"] as { party?: { slot: number }[] } | undefined)?.party ?? [];
  for (const d of party) await artByJson(`/art/party/${d.slot}.png`).catch(() => {});
}

// C-59: a daemon's picture. At home it loads straight from the companion; away, the relay carries only /api/ and
// JSON, so it comes as JSON instead -- and the INDEX's pictures all in one request, kept for the session, so a phone
// away from home runs the relay once for the whole INDEX rather than once a picture.
export const ART = new Map<string, string>();

export let everySpecies: Promise<void> | null = null;

// A party daemon's picture is kept by its slot, and the box's slots move at a SYNC: one kept from before shows the daemon
// that sat there then (the user, 2026-10-28: SEEKMUSAI named, OVERLOADED drawn). So each is asked for again once a run,
// and after every SYNC (Art, in ui.tsx).
export const FRESH_ART = new Set<string>();
const forgetPartyArt = () => { for (const p of [...FRESH_ART]) if (p.startsWith("/art/party/")) FRESH_ART.delete(p); };
export function keepArt(path: string, uri: string) {
  ART.set(path, uri); FRESH_ART.add(path);
  if (ON_PHONE) { KEPT.art[path] = uri; saveKept(); }
}

export async function artByJson(path: string): Promise<string> {
  const sub = /^\/art\/(subtle|origin|shadow|lore|daemicom|familiars|talismans)\/([a-z][a-z_]{0,23}_\d{1,2}|cover)\.png$/.exec(path);   // T-423: THE SUBTLE LAYER's, kept as they are read; DAEMONS T-533: THE ORIGIN OF A DAEMON's; C-474: THE SPELL LEFT RUNNING's (its plates' names have underscores)
  const face = /^\/art\/arcana\/((?:reason|instinct|above|below|spellcraft|dawn)(?:_shiny)?|back)\.png$/.exec(path);   // C-232: a card's face; C-273: ABOVE, BELOW, the back
  const shelf = /^\/art\/books\/([a-z]{1,16})\.png$/.exec(path);   // C-320: a book's cover on the LIBRARY's shelf
  const symbol = /^\/art\/symbol\/([a-z]|exclamation_mark|question_mark)\.png$/.exec(path);   // C-315: a SYMBOL form on a card
  const painting = /^\/art\/paintings\/([0-9a-f]{16})\.png$/.exec(path);   // C-338: a painting from THE EASEL
  const daysym = /^\/art\/daysymbol\/((?:sun|mon|tue|wed|thu|fri|sat)_(?:light|dark))\.png$/.exec(path);   // DAEMONS T-531: a day's symbol
  if (sub || face || shelf || symbol || painting || daysym) {
    const { png } = await api<{ png: string }>(daysym ? `/api/art?daysymbol=${daysym[1]}` : painting ? `/api/art?painting=${painting[1]}` : face ? `/api/art?arcana=${face[1]}` : shelf ? `/api/art?book=${shelf[1]}`
      : symbol ? `/api/art?symbol=${symbol[1]}` : `/api/art?${sub![1]}=${sub![2]}`);
    keepArt(path, `data:image/png;base64,${png}`);
    return ART.get(path)!;
  }
  // C-119: in an expression's shade; C-213: the open mouth; C-310: a species' seasonal form, /art/species/<id>_<season>.png
  const m = /^\/art\/(party|species)\/(\d+)(?:_(winter|spring|summer|autumn))?\.png(?:\?(expression|mouth)=(\w+))?$/.exec(path);
  if (!m) throw new Error("no such picture");
  if (m[1] === "species" && ALONE) {                   // C-111: painted on the phone, one at a time as the INDEX asks
    const { png } = await api<{ png: string }>(`/api/art?species=${m[2]}${m[3] ? `&season=${m[3]}` : ""}`);
    keepArt(path, `data:image/png;base64,${png}`);
  } else if (m[1] === "species") {
    everySpecies ??= api<{ species: Record<string, string> }>("/api/art?all=species").then(({ species }) => {
      for (const [n, png] of Object.entries(species)) keepArt(`/art/species/${n}.png`, `data:image/png;base64,${png}`);
    }).catch((e) => { everySpecies = null; throw e; });
    await everySpecies;
  } else {
    const { png } = await api<{ png: string }>(`/api/art?party=${m[2]}${m[4] ? `&${m[4]}=${m[5]}` : ""}`);
    keepArt(path, `data:image/png;base64,${png}`);
  }
  const uri = ART.get(path);
  if (!uri) throw new Error("no such picture");
  return uri;
}

// C-111: from now on this phone hosts on its own -- its widget is its device, and every request is answered here
export async function hostAlone() {
  ALONE = true;
  await SecureStore.setItemAsync("alone", "1", KEEP);
  if (WIDGET) { LOCAL?.hereAre([await WIDGET.widgetId()]); await WIDGET.hostAlone(true); }
}

// The connection, set from outside this module (an import cannot be assigned): by pairing, by the companion's way from
// away, and the unpair hook the App gives (C-157: the setters App.tsx's assignments became)
export function setConnection(c: { server?: string; token?: string | null; away?: string | null }) {
  if (c.server !== undefined) SERVER = c.server;
  if (c.token !== undefined) TOKEN = c.token;
  if (c.away !== undefined) AWAY = c.away;
}
// what pairing gave a phone, kept with its keys: the companion's address, this phone's key, and the way from away (C-56)
export async function keepConnection(server: string, token: string, away?: string | null) {
  await SecureStore.setItemAsync("server", server, KEEP);
  await SecureStore.setItemAsync("token", token, KEEP);
  if (away) { await SecureStore.setItemAsync("away", away, KEEP); setConnection({ away }); }
}
export function onUnpaired(f: () => void) { unpaired = f; }

// C-100 / C-111: the widget drawn again -- by the companion it asks, or on a phone alone, by the app
export function redrawWidgetNow() {
  if (ALONE && WIDGET && LOCAL) WIDGET.drawAlone(LOCAL.localApi).catch(() => {});
  else WIDGET?.redrawWidget();
}
