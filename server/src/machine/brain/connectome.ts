// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: connectome -- every machine's minds, their regions, power and record
// C-533, C-518 night 7 (docs/BRAIN.md 3: "each host says what it runs: its connectome entry"): the house's map of
// minds, as GET /api/brain/connectome answers it. One entry a MACHINE (the hub, the Tiiny, each of the player's endpoints,
// each phone that lends its thinking), each listing its MINDS -- a model on that machine, the router's host (night 6) --
// with the regions it serves, its power, its ring and what the cerebellum has learned of it. Read by a paired phone or
// the hub itself only. It never holds an address, a URL, a key or a model's path: a name that is an address is replaced,
// and a model is named by the last part of its id. Pure: the hub hands in what it knows. Every word DRAFT.
import { REGIONS, type Cerebellum, type Region, type Ring } from "./signal.js";
import { MIND_POWER } from "../thoughtroute.js";

export type ConnectomeIn = {
  module: boolean;                                                            // the house's module answers
  tiiny: { model: string; quick?: string; asr?: string; tts?: string } | null; // set up and answering
  endpoints: { name: string; model: string; home: boolean }[];                // the player's, answering
  phones: { name: string }[];                                                 // lending their thinking (THE MESH)
  cerebellum: Cerebellum;                                                     // the router's (thoughtroute.ts)
};
export type ConnectomeMind = { name: string; model?: string; at: Ring;
                               regions: Partial<Record<Region, { power: number; verbs: string[]; ms: number | null; p: number }>> };
export type ConnectomeEntry = { machine: string; at: Ring; minds: ConnectomeMind[] };

// a name that is really an address -- a URL, a path, an IP, a host:port, a host name -- is not shown
export const isAddress = (s: string) => /:\/\/|\/|\\|^\d{1,3}(\.\d{1,3}){3}|:\d+$|\.ts\.net$|^localhost$/i.test(s.trim()) || /^[^\s]+\.[a-z]{2,}$/i.test(s.trim());
// a model's id by its last part: never a folder on someone's disk
export const modelName = (id: string) => (id.split(/[\\/]/).filter(Boolean).pop() ?? "").slice(0, 80);

const VERB: Partial<Record<Region, string>> = { "cortex.language": "speak", "cortex.auditory": "hear", "cortex.motor": "voice" };

export function connectome(k: ConnectomeIn): ConnectomeEntry[] {
  const mind = (name: string, shown: string, at: Ring, model: string | undefined, power: number, region: Region): ConnectomeMind => {
    const { ms, p } = k.cerebellum.predict(name, region);
    const verbs = (REGIONS[region] as readonly string[]).filter((v) => v === VERB[region]);
    return { name: shown, ...(model ? { model: modelName(model) } : {}), at, regions: { [region]: { power, verbs, ms, p } } };
  };
  const out: ConnectomeEntry[] = [];
  out.push({ machine: "the hub", at: "home", minds: k.module ? [mind("the house's module", "the house's module", "home", undefined, MIND_POWER.module, "cortex.language")] : [] });
  if (k.tiiny) {
    const t = k.tiiny, minds = [mind("the Tiiny", "the Tiiny", "home", t.model, MIND_POWER.tiiny, "cortex.language")];
    if (t.quick && t.quick !== t.model) minds.push(mind("the Tiiny (quick)", "the Tiiny (quick)", "home", t.quick, MIND_POWER.tiiny - 5, "cortex.language"));
    if (t.asr) minds.push(mind("the Tiiny (hearing)", "the Tiiny (hearing)", "home", t.asr, MIND_POWER.tiiny, "cortex.auditory"));
    if (t.tts) minds.push(mind("the Tiiny (voice)", "the Tiiny (voice)", "home", t.tts, MIND_POWER.tiiny, "cortex.motor"));
    out.push({ machine: "the Tiiny", at: "home", minds });
  }
  k.endpoints.forEach((e, i) => {
    const at: Ring = e.home ? "home" : "world";
    const shown = isAddress(e.name) ? `an endpoint ${e.home ? "at home" : "in the world"} (${i + 1})` : e.name.slice(0, 60);
    out.push({ machine: shown, at, minds: [mind(e.name, shown, at, e.model, MIND_POWER.endpoint, "cortex.language")] });
  });
  k.phones.forEach((p, i) => {
    const shown = isAddress(p.name) ? `a phone (${i + 1})` : p.name.slice(0, 60);
    out.push({ machine: shown, at: "home", minds: [mind(p.name, shown, "home", undefined, MIND_POWER.phone, "cortex.language")] });
  });
  return out;
}
