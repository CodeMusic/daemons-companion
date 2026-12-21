// BRAIN: thalamus (relay, gate) -- heard, thought and said routed by ring, hedged
// C-307 (the user, 2026-11-08: "like an octopus mind, where multiple different brains coalesce ... a mesh-network of
// processing potential"): THE MIND -- one mind made of every mind this phone can reach. The minds are its arms:
//   THIS PHONE   Apple's on-device model, hearing and voice (mind.ts) -- no network, no key
//   THE HUB      the companion, which keeps its own chain behind it (the Tiiny, its boards, n8n; server/src/api.ts talkOn)
//   AN ENDPOINT  any OpenAI-compatible model, called from this phone with the player's key (endpoint.ts)
// Each faculty is routed on its own: HEARD on the phone where it can (only words travel, never the recording), THOUGHT
// by the strongest mind the ring allows -- hedged: if it has not answered in HEDGE_MS, this phone answers and the late one
// is dropped -- and SAID in the hub's voice of the daemon where it can, else the phone's own.
// The RING says how far a kind of work may go: ANYWHERE, ONLY AT HOME (the hub and an endpoint at home; the hub keeps
// to its house and n8n's local model), ONLY THIS PHONE. The one talk is kept here, so changing mind keeps the thread.
// Every word DRAFT.
import { ALONE, api, apiLater, apiLive, OFFLINE, ON_PHONE, homeBase } from "./net";
import { canHear, canThink, hearHere, hearOnlyHere, mindHere, sayHere, selfText, thinkHere } from "./mind";
import { endpoint, endpointThink, staysHome } from "./endpoint";
import { fit, UNFIT, unsaid } from "../../server/src/answersafe";   // C-700
import type { Spoken } from "../state/types";
import { deviceName, whoAmI } from "../state/me";   // C-319
import { lendOf } from "./lend";   // C-360
import { chatRing, ringOf, type Kind, type Ring } from "./ring";
import { hearBy } from "./hearRing";   // C-795
import { forgetWatchTalk } from "./watchTalk";
import type { Aloud } from "./chatClient";   // C-795: a type only -- chat.ts imports this file, and gives it onTalk

export { RINGS, ringOf, setRing, type Kind, type Ring } from "./ring";
export const HEDGE_MS = 4000;

// ---- sensing the arms ----
export type HubSense = { there: boolean; first?: "tiiny" | "module" | "n8n"; tiiny?: boolean; module?: boolean; n8n?: boolean };
export type Sense = { phone: { mind: boolean; hear: boolean; why?: string }; hub: HubSense;
                      endpoint: { set: boolean; name?: string; home?: boolean; model?: string } };
let hubSeen: { at: number; s: HubSense } | null = null;
const within = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("no answer in time")), ms))]);

export async function senseHub(fresh = false): Promise<HubSense> {
  if (ALONE) return { there: false };                          // the site is served by the hub itself
  if (!fresh && hubSeen && Date.now() - hubSeen.at < 60_000) return hubSeen.s;
  let s: HubSense;
  try {
    const t = await within(apiLive<{ first?: "tiiny" | "module" | "n8n"; connected?: boolean;
      health?: { tiiny?: { ok: boolean } | null; modules?: { ok: boolean }[]; n8n?: { ok: boolean } | null } }>("/api/talk/settings"), 3000);
    s = { there: true, first: t.first, tiiny: !!t.health?.tiiny?.ok, module: !!t.health?.modules?.some((m) => m.ok), n8n: !!t.health?.n8n?.ok };
  } catch { s = { there: false }; }
  hubSeen = { at: Date.now(), s };
  return s;
}
export async function sense(fresh = false): Promise<Sense> {
  const [can, hub, e, lent] = await Promise.all([canThink(), senseHub(fresh), endpoint(), lendOf()]);
  // C-360: NEVER -- this phone's processing is not part of the mind at all, not even its own talks' hedge
  const never = lent === "never";
  return { phone: { mind: mindHere() && can.mind && !never, hear: canHear() && !never, why: never ? "THIS PHONE IN THE MESH: NEVER" : can.why }, hub,
           endpoint: e ? { set: true, name: e.name || "your endpoint", home: staysHome(e), model: e.model } : { set: false } };   // DRAFT
}

// ---- a mind's answer, and who it came from ----
type Thought = { answer: string; by: string; heard?: string | null; hub?: boolean; kept?: number | null };   // kept: C-795, Spoken.keptFor
export const hubBy = (provider?: string | null) => {
  const p = String(provider ?? "");
  if (p.startsWith("endpoint:")) return p.split(":")[1] || "the hub's endpoint";   // C-280 (1): one the player named on the hub
  return p.startsWith("tiiny") ? "the Tiiny" : /module|house|board|llm/i.test(p) ? "the hub's board"
       : /openrouter/i.test(p) ? "OpenRouter" : /local/i.test(p) ? "the hub's own model" : "the hub";   // DRAFT
};
// who the hub will most likely think with, by what it says answers first -- for its recent speed
const hubLikely = (h: HubSense) => h.first === "tiiny" && h.tiiny ? "the Tiiny" : h.first === "module" ? "the hub's board" : "the hub's own model";

// each mind's recent speed of thought (the hub's /api/mind, every phone's traces), read once a minute
let speedSeen: { at: number; s: Record<string, { ms: number; n: number }> } | null = null;
let mindAsked = 0;
async function recentSpeeds(): Promise<Record<string, { ms: number; n: number }>> {
  if (speedSeen && Date.now() - speedSeen.at < 60_000) return speedSeen.s;
  return askMind();
}
async function askMind() {
  let s: Record<string, { ms: number; n: number }> = {};
  mindAsked++;
  try {
    const m = await within(apiLive<{ speeds?: typeof s; forgets?: number }>("/api/mind"), 2500);
    s = m.speeds ?? {};
    forgotten?.hear(m.forgets);                                  // C-795: before anything said is told again
  } catch { /* an older hub, or none */ }
  speedSeen = { at: Date.now(), s };
  return s;
}

// the first of several to succeed (Promise.any, written out)
function firstOf<T>(ps: Promise<T>[]): Promise<T> {
  return new Promise((yes, no) => {
    let left = ps.length, last: unknown;
    ps.forEach((p) => p.then(yes, (e) => { last = e; if (--left === 0) no(last); }));
  });
}
type Hedged = Thought & { covered?: boolean; failed: string[] };
// The arms in order, each tried when the one before fails; the phone covering if the chain is late or fails.
// slow: the first arm has been slower than the budget lately -- the phone starts at once rather than at half the budget
async function hedge(arms: { name: string; go: () => Promise<Thought> }[], cover: (() => Promise<Thought>) | null, slow = false): Promise<Hedged> {
  const failed: string[] = [];
  if (!arms.length && cover) return { ...await cover(), failed };
  const chain = (async () => {
    let last: unknown = new Error("No mind could be reached.");   // DRAFT
    for (const a of arms) { try { return await a.go(); } catch (e) { last = e; failed.push(a.name); } }
    throw last;
  })();
  if (!cover) return { ...await chain, failed };
  let covering: Promise<Thought> | null = null;
  const startCover = () => {                                   // a cover not needed in the end is let go quietly
    if (!covering) { covering = cover(); covering.catch(() => {}); }
    return covering;
  };
  const warm = setTimeout(startCover, slow ? 0 : HEDGE_MS / 2); // started early, so it is ready when the budget runs out
  const first = await Promise.race([chain.then((r) => ({ r }), (e) => ({ e })),
                                    new Promise<null>((ok) => setTimeout(() => ok(null), HEDGE_MS))]);
  clearTimeout(warm);
  if (first && "r" in first) return { ...first.r, failed };
  const covered = (t: Thought) => ({ ...t, covered: t.by === "this phone", failed });
  if (first && "e" in first) return covered(await startCover());
  return covered(await firstOf([chain, startCover()]));       // late: whichever answers now
}

// ---- one talk ----
export type Trail = { heard?: string; thought?: string; said?: string };
export type MeshSpoken = Spoken & { trail: Trail; ring: Ring; covered?: boolean; failed?: string[]; ms: { hear?: number; think?: number; voice?: number };
                                    voice: Promise<Voiced | null> };
// C-317: the hub's voice whole (audioBase64), or streamed -- a link to play as it is made; or said here (voiced)
export type Voiced = { audioBase64?: string | null; stream?: string; voiced?: boolean };
const threads: Record<Kind, { said: string; answer: string }[]> = { talk: [], guide: [] };   // each kind's talk so far, whichever mind answered each turn
// C-795: what is said aloud to a daemon is a turn of its CHAT, and what was typed there is what it remembers (chat.ts gives
// this).
let begin: (() => Promise<Aloud>) | null = null;
// how many conversations were ever deleted: the hub's number heard (it forgets the talk here, if it is news), and as this phone knows it
let forgotten: { hear: (n: unknown) => void; known: () => number } | null = null;
export function onTalk(f: () => Promise<Aloud>, g: typeof forgotten = null) { begin = f; forgotten = g; }
// a conversation deleted, or its household left: not told again from here
let cleared = 0;
export function forgetTalk() { threads.talk.length = 0; cleared++; forgetWatchTalk(); }   // C-197: and a watch's
// the hub's ear alone, told how far the recording may go
const hubHears = async (audio: () => Promise<string>, ring: Ring, mime = "audio/mp4", chat = false) =>
  (await apiLater<{ heard?: string }>("/api/ai/hear", { audioBase64: await audio(), audioMime: mime, ring, ...(chat ? { chat } : {}) })).heard ?? "";

export async function meshTalk(o: { kind: Kind; name: string; recording?: string; audioBase64?: () => Promise<string>;
                                    audioMime?: string; text?: string }): Promise<MeshSpoken> {
  const clearedThen = cleared, mindThen = mindAsked;
  const aloud = o.kind === "talk" && begin ? begin().catch(() => null) : null;                                  // C-795: whose, as it is said
  const [ring, s, sp, mine] = await Promise.all([ON_PHONE ? ringOf(o.kind) : Promise.resolve<Ring>("anywhere"), sense(), recentSpeeds(), aloud]);
  const hubOk = s.hub.there && ring !== "phone" && !OFFLINE;
  const trail: Trail = {}, ms: MeshSpoken["ms"] = {};
  const clock = () => { const t0 = Date.now(); return () => Date.now() - t0; };
  if (ring === "phone" && !s.phone.mind)
    throw new Error(`This phone cannot think for itself: ${s.phone.why ?? "it needs iOS 26 and Apple Intelligence"}.`);   // DRAFT
  if (o.kind === "guide" && !hubOk) throw new Error("Asking the GUIDE needs the hub: its pages are kept there.");   // DRAFT

  // HEARD: on the phone where it can, else the hub hears the recording itself. C-795: no further than the ring (hearRing.ts)
  let said = o.text?.trim() ?? "";
  if (!said && o.recording) {
    const took = clock(), rec = o.recording, audio = o.audioBase64, only = hearOnlyHere();
    let by = "here", silent = false, later = false;             // silent: this phone heard it, and nothing was said; later: heard with the talk
    said = await hearBy(ring, {
      can: s.phone.hear, here: only && (() => only(rec)), any: async () => { const w = await hearHere(rec); silent = !w; return w; },
      hub: !hubOk || !audio ? null : async () => {
        if (silent) return "";
        if (ring === "anywhere") { later = true; return ""; }
        by = "by the hub";                                       // DRAFT
        return hubHears(audio, ring, o.audioMime);
      },
    });
    if (!later) { trail.heard = by; ms.hear = took(); }
    if (!said && !later) return { error: "Nothing was heard. Hold, speak, then let go.", trail, ring, ms, voice: Promise.resolve(null) };   // DRAFT
  }
  if (!said && (ring === "phone" || !hubOk)) throw new Error("Nothing could hear it: this phone cannot, and the hub is out of reach.");   // DRAFT

  // THOUGHT: the arms the ring allows, strongest first; this phone covers
  // C-795: what is in CHAT is told only to a mind that stays home -- this phone's, an endpoint in the house. The hub has CHAT
  // itself, and tells its own; it and any other are sent what was said aloud this session
  const talked = threads[o.kind], history = talked.slice(-4), clearedAt = cleared, forgets = forgotten?.known();
  const told = () => (o.kind !== "talk" || cleared === clearedAt ? history : []);   // deleted since: none
  const inChat = (n: number, most: number) => mine?.lately(n, most) ?? told();
  // out of the house, only once the hub was asked, in this talk, whether any of it was deleted elsewhere. One sent to the hub
  // itself goes with the count this phone knew, which the hub checks
  const toldFar = async () => {
    if (history.length && mindAsked === mindThen && s.hub.there && !OFFLINE) await askMind();
    return told();
  };
  const askHub = async (): Promise<Thought> => {
    const body: Record<string, unknown> = { ...(told().length ? { history: told() } : {}), speak: false, ring, ...(o.kind === "guide" ? { guide: true } : {}),
                                            ...(mine ? { turn: mine.turn } : {}), ...(o.kind === "talk" && forgotten ? { forgets } : {}) };
    if (said) body.text = said; else { body.audioBase64 = await o.audioBase64!(); body.audioMime = o.audioMime ?? "audio/mp4"; trail.heard = "by the hub"; }   // DRAFT
    const r = await apiLater<Spoken>("/api/ai/talk", body);
    forgotten?.hear(r.forgets);
    if (r.error || !r.answer) throw new Error(r.error ?? "The hub answered nothing.");   // DRAFT
    return { answer: r.answer, by: hubBy(r.provider), heard: r.heard, hub: true, kept: r.keptFor };
  };
  const endpointOk = s.endpoint.set && o.kind === "talk" && (ring === "anywhere" || (ring === "home" && !!s.endpoint.home));
  const askEndpoint = async (): Promise<Thought> =>
    ({ answer: fit(await endpointThink(await selfText(o.name, "day"), s.endpoint.home ? inChat(4, 1000) : await toldFar(), said)), by: s.endpoint.name ?? "your endpoint" });
  const askPhone = async (): Promise<Thought> => ({ answer: fit(await thinkHere(await selfText(o.name), inChat(3, 300), said)), by: "this phone" });   // DRAFT

  const arms: { tier: number; name: string; go: () => Promise<Thought> }[] = [];
  if (hubOk) arms.push({ tier: s.hub.first === "tiiny" && s.hub.tiiny ? 3 : 2, name: hubLikely(s.hub), go: askHub });
  if (endpointOk && said) arms.push({ tier: 3, name: s.endpoint.name ?? "your endpoint", go: askEndpoint });
  arms.sort((a, b) => b.tier - a.tier);                         // stable: the hub before an endpoint of the same strength
  const cover = s.phone.mind && o.kind === "talk" && said ? askPhone : null;
  const slow = !!arms[0] && (sp[arms[0].name]?.ms ?? 0) > HEDGE_MS;   // lately slower than the budget
  const thinking = clock();
  let t: Hedged;
  try { t = ring === "phone" ? { ...await askPhone(), failed: [] } : await hedge(arms, cover, slow); }
  catch (e) {                                                   // C-700: no mind left, and the last one's words were unfit
    if ((e as Error).message !== UNFIT) throw e;
    t = { answer: unsaid(said), by: "a written line", failed: [] };   // DRAFT
  }
  ms.think = thinking();
  trail.thought = t.by;
  const heard = said || t.heard || null;
  if (heard) {
    try { mine?.keep({ said: heard, answer: t.answer, by: t.by, hub: t.hub, kept: t.kept }); } catch { /* the talk is not lost to it */ }
    if (o.kind !== "talk" || cleared === clearedThen) talked.push({ said: heard, answer: t.answer });   // C-795: not if it was deleted meanwhile
  }
  if (talked.length > 12) talked.splice(0, talked.length - 12);

  // SAID: the daemon's own voice from the hub where the ring allows, else this phone's
  const voicing = clock();
  const voice = (async () => {
    let v: Voiced | null = null;
    if (hubOk) {
      try {
        // C-317: streamed where the hub can (the Tiiny's voice, not through the relay) -- its first words in seconds
        const r = await apiLater<Spoken & { stream?: string }>("/api/ai/speak", { text: t.answer, ring, stream: true, ...(o.kind === "guide" ? { reader: true } : { daemon: true }) });
        if (r.stream) { trail.said = "by the hub"; v = { stream: homeBase() + r.stream }; }   // DRAFT
        else if (r.audioBase64) { trail.said = "by the hub"; v = { audioBase64: r.audioBase64 }; }   // DRAFT
      } catch { /* the phone's voice */ }
    }
    if (!v && mindHere()) { sayHere(t.answer); trail.said = "here"; v = { voiced: true }; }
    ms.voice = voicing();
    // the trace, for THE MIND's RECENT THOUGHTS on every phone and the site -- where and how long, never what was said
    api("/api/mind/trace" + (ON_PHONE ? "" : "?from=site"), { kind: o.kind, ring, ...trail, ms, covered: t.covered, failed: t.failed,
                                                                   user: await whoAmI(), device: deviceName() }).catch(() => {});   // C-319: whose
    if (hubOk) speedSeen = null;                                 // C-795: out of reach, it is not waited on again in the next talk
    return v;
  })();
  return { heard, answer: t.answer, provider: t.by, trail, ring, ms, covered: t.covered, failed: t.failed, voice };
}

// C-739: only HEARD -- this phone's ear where it has one, else the hub's (POST /api/ai/hear) -- so TALK's wave can read the
// first word for a trigger before anything is thought or said. C-795: no further than THE MIND's ring (hearRing.ts); `chat`,
// dictated in CHAT: by its ring, and marked as its words, which go by the relay only under ANYWHERE (net.ts chatWords)
export async function meshHear(recording: string, audioBase64: () => Promise<string>, { chat = false } = {}): Promise<string> {
  const [ring, s] = await Promise.all([chat ? chatRing() : ringOf("talk"), sense()]), only = hearOnlyHere();
  return hearBy(ring, {
    can: s.phone.hear, any: () => hearHere(recording), here: only && (() => only(recording)),
    hub: !s.hub.there || OFFLINE ? null : () => hubHears(audioBase64, ring, undefined, chat),
  });
}

// "heard here · thought on the Tiiny · said by the hub"
export function trailSaid(t: Trail): string {
  const on = (w?: string) => (w === "here" ? "here" : w ? (w.startsWith("by ") ? w : `on ${w}`) : "");
  return [t.heard && `heard ${on(t.heard)}`, t.thought && `thought ${t.thought === "this phone" ? "here" : on(t.thought)}`,
          t.said && `said ${on(t.said)}`].filter(Boolean).join(" · ");   // DRAFT
}
