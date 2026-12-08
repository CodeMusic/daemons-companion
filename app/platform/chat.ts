// BRAIN: thalamus (relay, gate) -- CHAT's own wiring
// C-795: CHAT, as the screens use it -- chatClient.ts given this app's connection, minds and disk. A turn's ring is THE
// MIND's for talk (mesh.ts ringOf). What is held is held on this phone: chats/<daemon>.json, and the carried daemon's self.
import { Directory, File, Paths } from "expo-file-system";
import { makeChat, type Chat, type Self } from "./chatClient";
import { uuid, type Held, type Label } from "../state/chatTurns";
import { ALONE, api, apiLive, dropKept, isAway, KEPT, leaving, liveHeard, OFFLINE, offlineHeard, ON_PHONE, reached, setOffline, WIDGET } from "./net";
import { canThink, mindHere, thinkHere } from "./mind";
import { endpoint, endpointThink, staysHome } from "./endpoint";
import { hubBy, ringOf } from "./mesh";
import { lendOf } from "./lend";

export { ChatNo, type Chat, type NoCode, type Page } from "./chatClient";
export { merged, type Turn } from "../state/chatTurns";

// ---- the disk: each written twice, one after the other, so a write cut short leaves the other whole ----
const dir = () => new Directory(Paths.document, "chats");
const COPIES = ["", ".2"];
function readFile<T>(name: string): T | null {
  for (const c of COPIES) try {
    const f = new File(dir(), `${name}.json${c}`);
    if (f.exists) return JSON.parse(f.textSync()) as T;
  } catch { /* the other copy */ }
  return null;
}
function writeFile(name: string, what: unknown) {
  if (!ON_PHONE) return;
  try {
    const d = dir();
    if (!d.exists) d.create({ intermediates: true });
    for (const c of [...COPIES].reverse()) {
      const f = new File(d, `${name}.json${c}`);
      if (what === null) { if (f.exists) f.delete(); continue; }
      if (!f.exists) f.create();
      f.write(JSON.stringify(what));
    }
  } catch { /* held for this run */ }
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
    if (ON_PHONE && (e as Error).name === "Unreachable") setOffline(KEPT.at ?? new Date().toISOString());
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

let self: Self | null | undefined;
const { heard, leave, chatsList, chatPage, sayTo, forget, sendTurns, newTurn } = makeChat({
  onPhone: ON_PHONE, alone: () => ALONE, offline: () => OFFLINE !== null,
  read: api, live, drop: dropKept,
  keptList: () => (KEPT.paths["/api/chats"] as { chats?: Chat[] } | undefined)?.chats ?? [],
  ring: () => ringOf("talk"), lent: lendOf,
  endpoint: async () => { const e = await endpoint(); return e && { name: e.name || "your endpoint", home: staysHome(e) }; },   // DRAFT
  askEndpoint: (s, h, said) => endpointThink(s, h, said, 45_000),
  canThink: async () => (mindHere() ? canThink() : { mind: false, why: "this build has no mind of its own" }),   // DRAFT
  askPhone: thinkHere,
  hubBy: (by) => (by === "written" ? "a written line" : hubBy(by)),   // DRAFT
  carried: async () => {                                             // not through the relay: each ask there is a run of n8n (C-107)
    const me = WIDGET && !isAway() ? await WIDGET.widgetId() : null;
    const v = me ? await apiLive<{ devices: { id: string; daemon?: { personality: number } | null }[] }>("/api/devices") : null;
    return v?.devices.find((x) => x.id === me)?.daemon?.personality ?? null;
  },
  selfKept: () => (self === undefined ? (self = ON_PHONE ? readFile<Self>("self") : null) : self),
  keepSelf: (s) => { if (JSON.stringify(s) !== JSON.stringify(self)) { self = s; writeFile("self", s); } },
  born,
  disk: { load: loadTurns, write: (d, ts) => writeFile(String(d), ts.length ? ts : null) },
  labels: { load: () => { const l = ON_PHONE ? readFile<Label[]>("answered") : null; return Array.isArray(l) ? l : []; },
            write: (l) => writeFile("answered", l.length ? l : null) },
  clear: () => {
    self = null;
    if (ON_PHONE) try { if (dir().exists) dir().delete(); } catch { /* nothing of it is sent this run */ }
  },
  id: newId,
});
// what is owed goes when the companion is reached again (and shell/sync.ts: each time the app opens or comes back)
if (ON_PHONE) offlineHeard.add(() => { if (OFFLINE === null) sendTurns().catch(() => {}); });
if (ON_PHONE) liveHeard.add(heard);
leaving.add({ send: sendTurns, clear: leave });                     // what is owed goes home first, then all of it goes
export { chatsList, chatPage, sayTo, forget, sendTurns, newTurn };
