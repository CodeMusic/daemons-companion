// BRAIN: connectome -- each endpoint a host; atHome is the ring (docs/BRAIN.md 3)
// C-280 (1) (the user, 2026-11-03: "you should be able to enter any openai compatible endpoint and model for it to use"):
// ENDPOINTS on the hub -- any OpenAI-compatible base (`…/v1`), a key and a model, named by the player, several kept, each
// one more mind in the hub's chain. The Tiiny is the first of them (its own settings, tiiny.*, since it also hears and
// speaks); the ones given here follow it in the order given, then the house's boards, then n8n. A key is kept in the
// hub's store and never shown again. Whether an endpoint is AT HOME (a private, local or tailnet address) decides
// whether THE MIND's "only at home" ring may use it (C-307). No node: imports -- the phone reads atHome from here too.
import { firstThinker, homeModel, STOPPED, tiinyChat, tiinyModels, tiinyUrl, type TiinyAt, type Turn, type WriteJob } from "./tiiny.js";
import { AGAIN_AWAY_MS, due, keepProbe, ollamaChat, probe, probeOf, probesIn, type Probe } from "./endpointprobe.js";   // C-706

// world (C-669): the player says this one sends what it is asked out of the house, though its address is at home (a LiteLLM
// proxy that passes to a cloud model)
export type Endpoint = { id: string; name: string; url: string; key: string; model: string; world?: true; probe?: Probe };   // probe: only as it is asked, never kept
export type EndpointView = Omit<Endpoint, "key"> & { keySet: boolean; home: boolean };
export type EndpointHealth = { id: string; ok: boolean; at: string; models: string[]; probe?: Probe; trying?: true };   // C-706: its trial

export const MOST_ENDPOINTS = 8;
const KEY = "mind.endpoints";

// At home: this machine, a private network, the tailnet (100.64/10, *.ts.net), or a bare name only a home network answers
export function atHome(url: string): boolean {
  let h: string;
  try { h = new URL(url.trim()).hostname.toLowerCase(); } catch { return false; }
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".lan") || h.endsWith(".home") || h.endsWith(".ts.net") || !h.includes(".")) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

// Whether what an endpoint is asked stays in the house: at home, and not marked world
export const staysHome = (e: { url: string; world?: boolean }): boolean => !e.world && atHome(e.url);

const clean = (e: any): Endpoint | null => {
  const url = typeof e?.url === "string" ? tiinyUrl(e.url) : null;
  if (!url || typeof e?.id !== "string" || !e.id) return null;
  return { id: e.id.slice(0, 40), name: String(e.name ?? "").trim().slice(0, 40), url, key: String(e.key ?? ""), model: String(e.model ?? "").trim().slice(0, 200),
           ...(e.world === true ? { world: true as const } : {}) };
};

// What the store holds, in the order the player gave them
export function endpointsIn(get: (k: string) => string | null): Endpoint[] {
  try { const l = JSON.parse(get(KEY) ?? "[]"); return Array.isArray(l) ? l.map(clean).filter((e): e is Endpoint => !!e) : []; }
  catch { return []; }
}
const keep = (set: (k: string, v: string | null) => void, list: Endpoint[]) => set(KEY, list.length ? JSON.stringify(list) : null);

// As the app is shown them: the key never, only whether there is one
export const endpointsView = (get: (k: string) => string | null): EndpointView[] =>
  endpointsIn(get).map(({ key, ...e }) => ({ ...e, keySet: !!key, home: staysHome(e) && (!e.model || !!homeModel(e.model, [])) }));   // C-781

// One given or changed: {id?, name, url, key?, model, world?}. A key left out (or empty) keeps the one held. An error said, or the list.
export function keepEndpoint(get: (k: string) => string | null, set: (k: string, v: string | null) => void, b: any,
                             newId = () => Math.random().toString(36).slice(2, 10)): Endpoint[] | string {
  const list = endpointsIn(get), known = typeof b?.id === "string" ? list.find((e) => e.id === b.id) : undefined;
  if (b?.id && !known) return "no endpoint has that id";
  const url = tiinyUrl(String(b?.url ?? known?.url ?? ""));
  // the same one given twice (a phone that asked again by another road) is the one it was
  const was = known ?? (url ? list.find((e) => e.url === url && e.model === String(b?.model ?? "").trim() && e.name === (String(b?.name ?? "").trim().slice(0, 40) || new URL(url).hostname)) : undefined);
  if (!url) return "an endpoint's address ends in /v1: https://openrouter.ai/api/v1, or http://<a machine at home>:11434/v1";   // DRAFT
  if (!was && list.length >= MOST_ENDPOINTS) return `at most ${MOST_ENDPOINTS} endpoints`;   // DRAFT
  const e: Endpoint = { id: was?.id ?? newId(), url,
    name: (typeof b?.name === "string" ? b.name : was?.name ?? "").trim().slice(0, 40) || new URL(url).hostname,
    key: typeof b?.key === "string" && b.key.trim() ? b.key.trim().slice(0, 400) : was?.key ?? "",
    model: (typeof b?.model === "string" ? b.model : was?.model ?? "").trim().slice(0, 200),
    ...((typeof b?.world === "boolean" ? b.world : was?.world) ? { world: true as const } : {}) };
  const next = was ? list.map((x) => (x.id === e.id ? e : x)) : [...list, e];
  keep(set, next);
  if (!was || was.url !== e.url || was.key !== e.key || was.model !== e.model) keepProbe(get, set, e.id, null);   // C-706: changed, so tried again
  return next;
}
export function forgetEndpoint(get: (k: string) => string | null, set: (k: string, v: string | null) => void, id: string): Endpoint[] {
  const next = endpointsIn(get).filter((e) => e.id !== id);
  keep(set, next);
  keepProbe(get, set, id, null);
  return next;
}
// Moved up or down the chain: the order given is the order asked
export function moveEndpoint(get: (k: string) => string | null, set: (k: string, v: string | null) => void, id: string, by: -1 | 1): Endpoint[] {
  const list = endpointsIn(get), i = list.findIndex((e) => e.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  [list[i], list[j]] = [list[j], list[i]];
  keep(set, list);
  return list;
}

// The client is the Tiiny's (tiiny.ts) -- it was always a general one; an endpoint only thinks
const asAt = (e: Endpoint): TiinyAt => ({ url: e.url, key: e.key, model: e.model, quick: "", tts: "", asr: "", voice: "", other: true });
export const modelsOn = (e: Endpoint, f: typeof fetch = fetch, ms = 5000) => tiinyModels(asAt(e), f, ms);
// the model it was given, else the first it holds that thinks
export const modelOf = (e: Endpoint, held: string[]) => e.model || firstThinker(held);
export async function chatOn(e: Endpoint, model: string, system: string, history: Turn[], said: string,
                             f: typeof fetch = fetch, ms = 30_000, maxTokens = 220, think = false, job?: WriteJob): Promise<string> {
  if (e.probe?.kind === "ollama") {                              // C-706: its own door, where its window can be set
    try { return await ollamaChat(e, model, e.probe, system, history, said, f, ms, maxTokens, job); }
    catch (err) { if (job?.signal?.aborted) throw new Error(STOPPED); throw new Error(`${e.name}: ${(err as Error).message}`); }
  }
  try { return await tiinyChat(asAt(e), model, system, history, said, f, ms, maxTokens, think, !atHome(e.url), job); }
  catch (err) { if ((err as Error).message === STOPPED) throw err; throw new Error(`${e.name}: ${(err as Error).message.replace(/^the Tiiny /, "")}`); }
}

// Each one's health, for the dots (C-211) and so the chain skips one that is not answering
// C-706: with `probes`, one that has not passed its trial is not answering yet
export async function checkEndpoints(list: Endpoint[], f: typeof fetch = fetch, now = () => new Date().toISOString(),
                                     probes?: Record<string, Probe>): Promise<EndpointHealth[]> {
  return Promise.all(list.map(async (e) => {
    const held = await modelsOn(e, f);
    const model = held ? modelOf(e, held) : "", p = probes?.[e.id], mine = p?.of === probeOf(e.url, model) ? p : undefined;
    // one that may cost money is tried only as it is given, so an untried one is taken at its word, and a failure an hour old is forgotten
    const home = staysHome(e), away = !home && (!mine || Date.parse(now()) - Date.parse(mine.at) >= AGAIN_AWAY_MS);
    return { id: e.id, ok: !!held && !!model && (!probes || !!mine?.ok || away), at: now(), models: held ?? [],
             ...(mine ? { probe: mine } : {}), ...(probes && model && !mine && home ? { trying: true as const } : {}) };
  }));
}

// C-706: try every endpoint at home that is due a trial (and `given`, just now, wherever it is), and keep what was found. One at a time per endpoint; true if any was tried.
const trying = new Set<string>();
export async function tryEndpoints(get: (k: string) => string | null, set: (k: string, v: string | null) => void, health: EndpointHealth[],
                                   f: typeof fetch = fetch, ms = 90_000, given?: string): Promise<boolean> {
  const todo = endpointsIn(get).flatMap((e) => {
    const h = health.find((x) => x.id === e.id), model = h && (h.models.length || h.trying || h.probe) ? modelOf(e, h.models) : "";
    return model && !trying.has(e.id) && (e.id === given ? !probesIn(get)[e.id]?.ok : staysHome(e) && due(probesIn(get)[e.id], probeOf(e.url, model))) ? [{ e, model }] : [];
  });
  await Promise.all(todo.map(async ({ e, model }) => {
    trying.add(e.id);
    try {
      // room for a model that thinks first; it is asked for five words
      const p = await probe(e, model, (what) => chatOn({ ...e, probe: what.kind === "ollama" ? { ...what } as Probe : undefined }, model,
                                                       "Answer in five words or fewer.", [], "Say hello.", f, ms, 600), f);
      const now = endpointsIn(get).find((x) => x.id === e.id);     // changed or forgotten while it was tried: not this one's
      if (now && now.url === e.url && now.key === e.key && now.model === e.model) keepProbe(get, set, e.id, p);
    } finally { trying.delete(e.id); }
  }));
  return todo.length > 0;
}

// The ones to ask now, in order: answering, a model to ask, and -- for the "only at home" ring -- at home
export type EndpointNow = { e: Endpoint; model: string; home: boolean };
export function endpointsNow(list: Endpoint[], health: EndpointHealth[] | undefined, homeOnly = false): EndpointNow[] {
  return list.flatMap((e) => {
    const h = health?.find((x) => x.id === e.id);
    if (!h?.ok) return [];
    // C-781: at home by its address, and by the name it is asked under
    const named = modelOf(e, h.models), here = staysHome(e) ? homeModel(named, h.models) : "";
    const model = homeOnly ? here : named;
    return model ? [{ e: h.probe && model === named ? { ...e, probe: h.probe } : e, model, home: here === model }] : [];
  });
}

// C-06, C-387: one plain OpenAI-compatible chat (config.ai's base and model, the key given), as ai/breakdown.ts is handed
// it -- the call moved here from there, so the goal's breakdown keeps only its own shape. Throws on a refusal.
export function plainChat(baseUrl: string, model: string, key?: string, f: typeof fetch = fetch) {
  return async (system: string, user: string): Promise<string> => {
    const r = await f(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!r.ok) throw new Error(`the model answered ${r.status}`);
    const j = (await r.json()) as any;
    return j.choices?.[0]?.message?.content ?? "";
  };
}
