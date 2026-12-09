// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: thalamus (relay, gate) -- orders the minds by score, falls through, keeps private work at home
// C-360, thought (the user, 2026-11-14: "the most available machine/device with most power potential should be leveraged
// ... if the most powerful machine is busy with tasks, it would be routed to the next most ... a network of iphones to
// mesh their potential together"; by multiple choice: reliable + free, hedged): the house's minds for a write-up, put in
// order at the moment it is asked rather than in a fixed order. Each mind's POWER is how much it can think (the Tiiny
// and a full model at an endpoint far above a phone's on-device model, which is above the hub's small module); its
// RELIABILITY is how its last twenty went; how FREE it is, how many thoughts it holds now (THE MIND AT WORK's ledger).
//
//     score = power x reliability x free        free = 1 / (1 + thoughts it holds now)
//
// The best is asked first and the next follows if it fails; when someone is waiting (a quick write) and the best has
// not answered in HEDGE_MS, the next is asked too and the first answer wins. Every word DRAFT.

import { candidates, Cerebellum, relayThrough, type Host, type Region, type Ring, type Signal } from "./brain/signal.js";

export const MIND_POWER = { tiiny: 40, endpoint: 30, host: 16, phone: 8, module: 2 } as const;
export const HEDGE_QUICK_MS = 25_000;
export type Mind = { name: string; power: number; ask: () => Promise<string>;
                     home?: boolean;    // C-480: on the house's own networks (false: an endpoint out in the world)
                     strong?: boolean;  // C-689: up to work that needs a strong mind
                     on?: string;       // C-689: the machine it thinks on, when another mind shares it
                     paid?: boolean };  // C-480: may cost money to ask (an endpoint out in the world)

// how each mind has done lately, kept while the hub runs -- and (C-480) how long its answers took, and when it last failed.
// C-518 night 5: kept by THE BRAIN's cerebellum (brain/signal.ts), a write-up being cortex.language's work; this file
// only routes. Keyed by the mind's name ("the Tiiny", "the Tiiny (quick)"): each model on a machine keeps its own
// history, for each has its own speed and failures (C-518 night 6); the connectome groups them by machine.
export const cerebellum = new Cerebellum();
const WRITE = "cortex.language" as const;
export function record(name: string, ok: boolean, ms?: number, at = Date.now()) { cerebellum.learn(name, WRITE, ms ?? null, ok, at); }
/** the middle of its recent answer times, or null before it has answered */
export const speedOf = (name: string): number | null => cerebellum.predict(name, WRITE).ms;
export const reliabilityOf = (name: string) => cerebellum.predict(name, WRITE).p;
export const forgetHistory = () => cerebellum.forget();

export const scoreOf = (m: Pick<Mind, "name" | "power">, holds: number) => m.power * reliabilityOf(m.name) * (1 / (1 + Math.max(0, holds)));

// C-518 night 6 (C-521): the router speaks THE BRAIN's signal. A write-up is a cortex.language signal; each mind is a
// host carrying itself (never found again by name: two phones may share one); its ring is `world` for a mind out in the
// world (home === false), else `home`. The relay (brain/signal.ts) gates, scores and asks; what is policy -- resting,
// a quick or a long write, paid last -- stays here, in the gate below.
type MindHost = Host & { mind: Mind };
const asHost = (m: Mind, holds: number): MindHost =>
  ({ name: m.name, at: m.home === false ? "world" : "home", regions: { [WRITE]: { power: m.power } }, holds, mind: m });
const writing = (ring: Ring): Signal =>
  ({ id: "write", region: WRITE, verb: "speak", mode: "expression", ring, from: "hub", at: new Date().toISOString() });
const through = (ring: Ring, minds: Mind[], holds: (name: string) => number) =>
  candidates(writing(ring), minds.map((m) => asHost(m, holds(m.name))), cerebellum) as MindHost[];

export function order(minds: Mind[], holds: (name: string) => number): Mind[] {
  return through("world", minds, holds).map((h) => h.mind);
}

// C-480 (the user, 2026-11-22, by multiple choice: "the daemon chooses its mind" -- it weighs the job's size and kind,
// how each mind has been doing, the job's privacy and cost; with none fitting, the job waits for one): the minds for a
// write-up, chosen rather than only scored. Only with THE MIND's setting on; off, `order` above is as it was.
//   privacy    a private job (the journal, a meeting, a memory, a dream) goes only to minds on the house's own networks
//   doing      a mind whose last three failed rests COOL_MS from its last failure
//   kind/size  someone waiting: the quickest lately is worth more; a long write: the most power is worth more
//   cost       a mind that may cost money goes after every free one
// [] back: no mind fits now -- the caller waits for one (tiinyfirst.ts). Every word DRAFT.
export const COOL_MS = 10 * 60_000, BIG_WRITE = 6000;
export type Want = { quick?: boolean; size: number; private?: boolean };
const resting = (name: string, at: number, region: Region = WRITE) => { const h = cerebellum.recent(name, region);
  return h.length >= 3 && h.slice(-3).every((x) => !x) && at - (cerebellum.lastFailed(name, region) ?? 0) < COOL_MS; };
export function choose(minds: Mind[], holds: (name: string) => number, want: Want, at = Date.now()): Mind[] {
  const gate = new Set(through(want.private ? "home" : "world", minds, holds).map((h) => h.mind));   // the ring: private stays home
  const fit = minds.filter((m) => gate.has(m) && !resting(m.name, at));
  const worth = (m: Mind) => {
    let s = scoreOf(m, holds(m.name));
    if (want.quick) { const ms = speedOf(m.name); if (ms !== null) s /= 1 + ms / 10_000; }   // ten seconds halves it
    if (want.size > BIG_WRITE) s *= m.power;                                                  // a long write leans on power
    return s;
  };
  return fit.map((m, i) => ({ m, i, s: worth(m) }))
    .sort((a, b) => Number(!!a.m.paid) - Number(!!b.m.paid) || b.s - a.s || a.i - b.i).map((x) => x.m);
}

// ask the minds in order; hedged when `hedgeMs` is given. `tried(name)` is told each mind as it is asked, `fell` each
// failure; stopped() ends it at once. C-518 night 6: through THE BRAIN's relay (relayThrough), in the order given.
export async function think(minds: Mind[], o: { hedgeMs?: number; tried?: (name: string) => void; fell?: (name: string, e: unknown) => void;
                                                 stopped?: () => boolean } = {}): Promise<{ text: string; by: string }> {
  if (!minds.length) throw new Error("no mind answered");   // DRAFT
  let lastError: unknown = new Error("no mind answered"), halted = false;   // DRAFT
  const r = await relayThrough(writing("world"), minds.map((m) => asHost(m, 0)), cerebellum, async (h) => {
    const text = await (h as MindHost).mind.ask();
    if (!text?.trim()) throw new Error("no words came");   // DRAFT
    return text;
  }, { hedgeMs: o.hedgeMs, tried: o.tried, fell: (n, e) => { lastError = e; o.fell?.(n, e); }, stopped: () => (halted = !!o.stopped?.()) });
  if (r.ok) return { text: r.body as string, by: r.by };
  if (halted) throw new Error("stopped");
  throw lastError;
}

// C-360, voices and hearing (the ticket: "one router for every kind of work -- thinking, voices, hearing ..."): a voice
// and an ear were asked in a fixed order, the Tiiny and then the house's module, so a Tiiny whose voice or ear kept
// failing cost every reading and every hearing its whole wait (up to two minutes for an ear) before the module was
// asked. Now each is a signal through the same thalamus as a write -- a voice cortex.motor's, a hearing
// cortex.auditory's -- scored power x reliability x free from the same cerebellum, and one whose last three failed
// rests COOL_MS: it goes after the others rather than first, and is still asked if they have nothing. An organ answers
// null when it failed and NOTHING when it answered with nothing in it (a silent recording: C-360's review). A null, a
// throw or a slow-and-stopped count as it failing, except when the caller stopped it; NOTHING counts as it answering,
// and the next is still asked. A throw is swallowed here as a null, deliberately: the callers (api.ts's speak and hear)
// see only that nothing came, never a module's error message. Every word DRAFT.
export const NOTHING: unique symbol = Symbol("answered, and nothing in it");
export type Sense = "voice" | "hear";
const SENSES: Record<Sense, { region: Region; verb: string }> = {
  voice: { region: "cortex.motor", verb: "voice" }, hear: { region: "cortex.auditory", verb: "hear" } };
export type Organ<T> = { name: string; power: number; ask: () => Promise<T | null | typeof NOTHING> };
export function senseOrder<T>(kind: Sense, organs: Organ<T>[], holds: (name: string) => number = () => 0, at = Date.now()): Organ<T>[] {
  const { region, verb } = SENSES[kind];
  const s: Signal = { id: kind, region, verb, mode: "expression", ring: "world", from: "hub", at: new Date(at).toISOString() };
  const hosts = organs.map((o) => ({ name: o.name, at: "home" as Ring, regions: { [region]: { power: o.power } }, holds: holds(o.name), organ: o }));
  const ranked = (candidates(s, hosts, cerebellum) as typeof hosts).map((h) => h.organ);
  return [...ranked.filter((o) => !resting(o.name, at, region)), ...ranked.filter((o) => resting(o.name, at, region))];
}
export async function sense<T>(kind: Sense, organs: Organ<T>[], o: { stopped?: () => boolean; holds?: (name: string) => number;
                                                                    now?: () => number } = {}): Promise<{ value: T; by: string } | null> {
  const now = o.now ?? Date.now, { region } = SENSES[kind];
  for (const organ of senseOrder(kind, organs, o.holds, now())) {
    if (o.stopped?.()) return null;
    const t0 = now();
    const value = await organ.ask().catch(() => null);
    if (o.stopped?.()) return null;                        // stopped by the caller: no fault of the organ's
    cerebellum.learn(organ.name, region, value != null ? now() - t0 : null, value != null, now());   // NOTHING: it answered
    if (value != null && value !== NOTHING) return { value: value as T, by: organ.name };
  }
  return null;
}
