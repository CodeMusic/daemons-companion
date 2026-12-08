// BRAIN: thalamus (relay, gate) -- CHAT's own wiring
// C-795: CHAT, as the screens use it -- chatClient.ts given this app's connection, minds and disk. A turn's ring is THE
// MIND's for talk (ring.ts chatRing). What is held is held on this phone: chats/<daemon>.json, and the carried daemon's self.
import { Directory, File, Paths } from "expo-file-system";
import { makeChat, type Chat, type Row, type Self } from "./chatClient";
import { twoCopies, uuid, type Held, type Label } from "../state/chatTurns";
import { ALONE, api, apiLive, dropKept, isAway, KEPT, leaving, liveHeard, OFFLINE, offlineHeard, ON_PHONE, reached, setOffline, WIDGET } from "./net";
import { canThink, mindHere, thinkHere } from "./mind";
import { endpoint, endpointThink, staysHome } from "./endpoint";
import { forgetTalk, hubBy, onTalk } from "./mesh";
import { chatRing } from "./ring";
import { unsent } from "../state/chatWords";
import { placesUnder } from "../state/place";
import { lendOf } from "./lend";
import { forgetChatVoices } from "./voiceFile";

export { ChatNo, type Chat, type NoCode, type Page } from "./chatClient";
export { merged, type Turn } from "../state/chatTurns";

// ---- the disk ----
const dir = () => new Directory(Paths.document, "chats");
const copies = twoCopies({
  read: (f) => { const x = new File(dir(), f); return x.exists ? x.textSync() : null; },
  write: (f, s) => {
    const d = dir(), x = new File(d, f);
    if (!d.exists) d.create({ intermediates: true });
    if (!x.exists) x.create();
    x.write(s);
  },
  remove: (f) => { const x = new File(dir(), f); if (x.exists) x.delete(); },
});
const readFile = <T,>(name: string): T | null => copies.read(name) as T | null;
function writeFile(name: string, what: unknown) {
  if (!ON_PHONE) return;
  try { copies.write(name, what); } catch { /* held for this run */ }
}
function loadTurns(): Record<string, Held[]> {
  const out: Record<string, Held[]> = {};
  if (!ON_PHONE) return out;
  try {
    const d = dir();
    for (const f of d.exists ? d.list() : []) {
      const m = /^(\d+)\.json/.exec(f.name);
      const ts = m && !out[m[1]] ? readFile<Held[]>(m[1]) : null;
      if (m && Array.isArray(ts)) out[m[1]] = ts;
    }
  } catch { /* none held */ }
  return out;
}

// asked now, and the app told whether the companion answered
async function live<T>(path: string, body?: unknown): Promise<T> {
  try {
    const r = await apiLive<T>(path, body);
    if (ON_PHONE) reached();
    return r;
  } catch (e) {
    if (ON_PHONE && (e as Error).name === "Unreachable" && !(e as { homeOnly?: boolean }).homeOnly) setOffline(KEPT.at ?? new Date().toISOString());
    throw e;
  }
}

// A turn's id. Not randomUUID: a site served over plain http has none. A phone without expo-crypto's native half still needs an
// id that is only different, not secret.
function newId(): string {
  const b = new Uint8Array(16);
  try {
    if (ON_PHONE) require("expo-crypto").getRandomValues(b); else globalThis.crypto.getRandomValues(b);
  } catch { for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
  return uuid(b);
}

// who it is from its name, its INDEX entry and what it says of itself (only a phone needs it, so only a phone loads it)
function born(c: Chat): string {
  const { speciesFacts } = require("../../server/src/psyche/personaof") as typeof import("../../server/src/psyche/personaof");
  const { shortSelf } = require("../../server/src/damagotchi/self") as typeof import("../../server/src/damagotchi/self");
  const f = speciesFacts(c.species, c.nickname, (KEPT.paths["/api/today"] as { edition?: string } | undefined)?.edition, c.daemon);
  return shortSelf({ ...f, types: f.types?.join("/"), level: c.level }, true);
}

// Which daemon this phone carries, as /api/devices tells it: its own device's (the widget's id, C-80); on a phone with no
// widget, YOURS, as the hub has it when no device is named
type Carries = { devices?: { id: string; daemon?: { personality: number } | null }[]; yours?: { personality: number } | null };
const carriedIn = (v: Carries | undefined, me: string | null): number | null =>
  (me ? v?.devices?.find((x) => x.id === me)?.daemon : v?.yours)?.personality ?? null;

let self: Self | null | undefined;
const { heard, leave, chatsList, chatPage, sayTo, aloud, forget: forgetChat, hear, deleted, owed, sendTurns, newTurn } = makeChat({
  onPhone: ON_PHONE, alone: () => ALONE, offline: () => OFFLINE !== null,
  read: api, live, drop: dropKept,
  keptList: () => (KEPT.paths["/api/chats"] as { chats?: Chat[] } | undefined)?.chats ?? [],
  ring: chatRing, lent: lendOf,
  endpoint: async () => { const e = await endpoint(); return e && { name: e.name || "your endpoint", home: staysHome(e) }; },   // DRAFT
  askEndpoint: (s, h, said) => endpointThink(s, h, said, 45_000),
  canThink: async () => (mindHere() ? canThink() : { mind: false, why: "this build has no mind of its own" }),   // DRAFT
  askPhone: thinkHere,
  hubBy: (by) => (by === "written" ? "a written line" : hubBy(by)),   // DRAFT
  carried: async () => {                                             // not through the relay: each ask there is a run of n8n (C-107)
    if (isAway()) throw new Error("not asked away");
    const me = WIDGET ? await WIDGET.widgetId() : null;
    return carriedIn(await apiLive<Carries>("/api/devices"), me);
  },
  carriedKept: async () => {
    const v = KEPT.paths["/api/devices"] as Carries | undefined;     // as it is now, before anything is waited for
    return v && carriedIn(v, WIDGET ? await WIDGET.widgetId() : null);
  },
  keptPage: (d) => {
    const p = KEPT.paths[`/api/chat?daemon=${d}`] as { turns?: Row[] } | undefined;
    return Array.isArray(p?.turns) ? { turns: p.turns } : null;
  },
  selfKept: () => (self === undefined ? (self = ON_PHONE ? readFile<Self>("self") : null) : self),
  keepSelf: (s) => { if (JSON.stringify(s) !== JSON.stringify(self)) { self = s; writeFile("self", s); } },
  born,
  disk: { load: loadTurns, write: (d, ts) => writeFile(String(d), ts.length ? ts : null) },
  labels: { load: () => { const l = ON_PHONE ? readFile<Label[]>("answered") : null; return Array.isArray(l) ? l : []; },
            write: (l) => writeFile("answered", l.length ? l : null) },
  forgets: { load: () => { const n = ON_PHONE ? readFile<number>("forgets") : 0; return typeof n === "number" ? n : 0; }, write: (n) => writeFile("forgets", n) },
  clear: () => {
    self = null;
    if (ON_PHONE) try { if (dir().exists) dir().delete(); } catch { /* nothing of it is sent this run */ }
  },
  unvoice: forgetChatVoices,
  id: newId,
});
// what is owed goes when the companion is reached again (and shell/sync.ts: each time the app opens or comes back)
if (ON_PHONE) offlineHeard.add(() => { if (OFFLINE === null) sendTurns().catch(() => {}); });
if (ON_PHONE) liveHeard.add(heard);
// what is said aloud is kept here too; and a conversation deleted elsewhere is not told again
onTalk(aloud, { hear: (n) => { if (hear(n)) forgetTalk(); }, known: deleted });
const forget = async (daemon: number) => { await forgetChat(daemon); forgetTalk(); };
leaving.add({ send: sendTurns, clear: () => { leave(); forgetTalk(); } });                     // what is owed goes home first, then all of it goes
/** how many messages the hub has not had: the answered ones it is owed, and those not answered (useRoom.ts keeps them) */
export const unsentNow = (): number => (ON_PHONE ? unsent(owed(), placesUnder("chat")) : 0);
export { chatsList, chatPage, sayTo, forget, sendTurns, newTurn };
