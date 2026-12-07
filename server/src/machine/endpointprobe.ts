// C-290: this file runs on the phone too (C-111) -- the app reaches it through endpoints.ts -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: connectome -- what a linked mind is, learned by asking it once
// C-706 (the endpoint spec, the Fourth Review): a linked endpoint is tried before it is trusted -- what it is (Ollama or
// another), how much it can hold, and ONE short timed reply -- and its size decides how much of the daemon it is given.
// A trial that passes stands until the address, the key or the model changes, so a paid one is not asked again and again.
import { fit } from "../answersafe.js";
import type { Turn, WriteJob } from "./tiiny.js";

export type Tier = "XS" | "S" | "M" | "L";
// the model's window in tokens and whether it can think, where it says; ms: the reply's time
export type Probe = { of: string; ok: boolean; at: string; kind: "openai" | "ollama"; tier: Tier; context?: number; thinks?: boolean; ms?: number; why?: string };
type At = { url: string; key: string };

// how much of itself a daemon is given, and how long it may answer. `roomy`: the self with its record and its own telling
export const TIERS: Record<Tier, { roomy: boolean; turns: number; answer: number }> = {
  XS: { roomy: false, turns: 2, answer: 60 },
  S: { roomy: true, turns: 4, answer: 120 },
  M: { roomy: true, turns: 6, answer: 200 },
  L: { roomy: true, turns: 6, answer: 220 },
};
/** billions of weights, as a model's name says it ("qwen3:8b", "Llama-3.2-1B", "8x7b"), else null */
export function sizeOf(model: string): number | null {
  const m = /(?:^|[^a-z0-9.])(?:(\d+)x)?(\d+(?:\.\d+)?)([bm])(?![a-z0-9])/i.exec(model);
  return m ? Number(m[1] ?? 1) * Number(m[2]) / (/m/i.test(m[3]) ? 1000 : 1) : null;
}
export function tierOf(size: number | null, context?: number): Tier {
  const s = size ?? Infinity, c = context ?? Infinity;
  return c < 1024 || s < 1 ? "XS" : c < 8192 || s < 4 ? "S" : c < 32768 || s < 14 ? "M" : "L";
}

export const probeOf = (url: string, model: string) => `${url} ${model}`;                 // what was tried
const headers = (at: At) => ({ "content-type": "application/json", ...(at.key ? { authorization: `Bearer ${at.key}` } : {}) });
const root = (at: At) => at.url.replace(/\/v1\/?$/, "");
async function within<T>(ms: number, go: (signal: AbortSignal) => Promise<T>, outer?: AbortSignal): Promise<T> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms), stop = () => c.abort();
  if (outer?.aborted) c.abort();
  outer?.addEventListener("abort", stop, { once: true });
  try { return await go(c.signal); } finally { clearTimeout(t); outer?.removeEventListener("abort", stop); }
}

/** Ollama's own words on a model, or null: not Ollama. Throws when it is slow to say (Ollama, cold, took over five seconds on
 *  2026-12-07), so that is never taken for a no and kept. */
export async function ollamaShow(at: At, model: string, f: typeof fetch = fetch, ms = 20_000): Promise<{ context?: number; size: number | null; thinks: boolean } | null> {
  try {
    return await within(ms, async (signal) => {
      const r = await f(`${root(at)}/api/show`, { method: "POST", headers: headers(at), signal, body: JSON.stringify({ model }) });
      if (!r.ok) return null;
      const j = (await r.json()) as any;
      if (!j?.model_info || typeof j.model_info !== "object") return null;
      const c = Number(Object.entries(j.model_info).find(([k]) => k.endsWith(".context_length"))?.[1]);
      const p = /^([\d.]+)\s*([BM])$/i.exec(String(j.details?.parameter_size ?? ""));
      return { ...(c > 0 ? { context: c } : {}), size: p ? Number(p[1]) / (/m/i.test(p[2]) ? 1000 : 1) : sizeOf(model),
               thinks: Array.isArray(j.capabilities) && j.capabilities.includes("thinking") };
    });
  } catch (e) { if ((e as Error).name === "AbortError") throw e; return null; }
}

// The window asked of Ollama: its default cuts the daemon's self off the front, and it seems to forget who it is. Few sizes
// on purpose -- a new one makes Ollama load the model again -- and never more than the model has.
export function numCtx(chars: number, most: number, context?: number): number {
  const need = Math.ceil(chars / 3) + most;
  return Math.min(context ?? Infinity, need <= 8192 ? 8192 : need <= 16384 ? 16384 : 32768);
}
export async function ollamaChat(at: At, model: string, p: Pick<Probe, "context" | "thinks">, system: string, history: Turn[], said: string,
                                 f: typeof fetch = fetch, ms = 30_000, most = 220, job?: WriteJob): Promise<string> {
  const messages = [{ role: "system", content: system },
                    ...history.slice(-6).flatMap((t) => [{ role: "user", content: t.said }, { role: "assistant", content: t.answer }]),
                    { role: "user", content: said }];
  return within(ms, async (signal) => {
    const r = await f(`${root(at)}/api/chat`, { method: "POST", headers: headers(at), signal, body: JSON.stringify({ model, messages, stream: false,
      ...(p.thinks ? { think: false } : {}),
      options: { num_ctx: numCtx(messages.reduce((n, m) => n + m.content.length, 0), most, p.context), num_predict: most, temperature: 0.8 } }) });
    if (!r.ok) throw new Error(`answered ${r.status}`);
    const j = (await r.json()) as any;
    if (j?.prompt_eval_count || j?.eval_count) job?.spent?.({ in: Number(j.prompt_eval_count) || undefined, out: Number(j.eval_count) || undefined });
    let text = String(j?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (j?.done_reason === "length") { const end = Math.max(...[".", "!", "?", "…"].map((c) => text.lastIndexOf(c))); if (end > 20) text = text.slice(0, end + 1); }
    if (!text) throw new Error("said nothing");
    return text;
  }, job?.signal);
}

/** one endpoint tried: what it is, and one short reply, which must be fit to say */
export async function probe(at: At, model: string, ask: (p: Pick<Probe, "kind" | "context" | "thinks">) => Promise<string>,
                            f: typeof fetch = fetch, now = () => Date.now()): Promise<Probe> {
  const failed = (e: unknown) => ({ ok: false, at: new Date(now()).toISOString(),
    why: ((e as Error).name === "AbortError" ? "took too long" : (e as Error).message).slice(0, 120) });
  let o: Awaited<ReturnType<typeof ollamaShow>>;
  try { o = await ollamaShow(at, model, f); }
  catch (e) { return { of: probeOf(at.url, model), kind: "openai", tier: tierOf(sizeOf(model)), ...failed(e) }; }
  const what = { kind: o ? "ollama" as const : "openai" as const, ...(o?.context ? { context: o.context } : {}), ...(o?.thinks ? { thinks: true } : {}) };
  const base = { of: probeOf(at.url, model), ...what, tier: tierOf(o ? o.size : sizeOf(model), o?.context) };
  const start = now();
  try { fit(await ask(what)); return { ...base, ok: true, ms: now() - start, at: new Date(now()).toISOString() }; }
  catch (e) { return { ...base, ...failed(e) }; }
}

// What each endpoint's trial found, kept by its id so a restart does not try them all again
const KEY = "mind.endpoints.probes";
export function probesIn(get: (k: string) => string | null): Record<string, Probe> {
  try { const j = JSON.parse(get(KEY) ?? "{}"); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch { return {}; }
}
export function keepProbe(get: (k: string) => string | null, set: (k: string, v: string | null) => void, id: string, p: Probe | null): void {
  const all = probesIn(get);
  if (p) all[id] = p; else delete all[id];
  set(KEY, Object.keys(all).length ? JSON.stringify(all) : null);
}
// A failed trial at home is tried again soon; one that may cost money is not tried again by itself, and is trusted after an hour
export const AGAIN_HOME_MS = 10 * 60_000, AGAIN_AWAY_MS = 60 * 60_000;
export const due = (p: Probe | undefined, of: string, now = Date.now()) =>
  !p || p.of !== of || (!p.ok && now - Date.parse(p.at) >= AGAIN_HOME_MS);
