// C-706: a linked endpoint is tried before it is trusted; Ollama's window is set; its size decides what it is given
import { afterEach, describe, expect, it, vi } from "vitest";
import { House } from "../src/machine/house.js";
import { preferTiiny } from "../src/machine/tiinyfirst.js";
import { lastAnswer, noteAnswer } from "../src/machine/tiiny.js";
import { chatOn, checkEndpoints, endpointsIn, endpointsNow, keepEndpoint, tryEndpoints, type Endpoint } from "../src/machine/endpoints.js";
import { AGAIN_AWAY_MS, AGAIN_HOME_MS, due, numCtx, probesIn, sizeOf, tierOf, type Probe } from "../src/machine/endpointprobe.js";

const store = () => { const m = new Map<string, string>();
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string | null) => { if (v === null) m.delete(k); else m.set(k, v); } }; };
const J = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
// a fake house of machines: what each door answers, and what it was sent
const doors = (o: { ollama?: boolean; says?: string; chat?: number }) => {
  const sent: { u: string; body: any }[] = [];
  const f = vi.fn(async (u: string, init?: RequestInit) => {
    sent.push({ u, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (u.endsWith("/models")) return J({ data: [{ id: "qwen3:8b" }] });
    if (u.endsWith("/api/show")) return o.ollama ? J({ model_info: { "qwen3.context_length": 40960 }, details: { parameter_size: "8.2B" }, capabilities: ["completion", "thinking"] }) : J({}, 404);
    if (o.chat) return J({}, o.chat);
    return u.endsWith("/api/chat") ? J({ message: { content: o.says ?? "Hello there." }, done_reason: "stop" }) : J({ model: "qwen3:8b-q4", choices: [{ message: { content: o.says ?? "Hello there." } }] });
  }) as unknown as typeof fetch;
  return { f, sent };
};
const linked = async (d: ReturnType<typeof doors>, s = store()) => {
  keepEndpoint(s.get, s.set, { name: "Desk", url: "http://10.0.0.5:11434/v1", key: "k" }, () => "e1");
  const look = () => checkEndpoints(endpointsIn(s.get), d.f, undefined, probesIn(s.get));
  return { s, look };
};

describe("an endpoint's trial", () => {
  it("is not asked until it has passed, then is", async () => {
    const d = doors({}), { s, look } = await linked(d);
    const before = await look();
    expect(before[0]).toMatchObject({ ok: false, trying: true });
    expect(endpointsNow(endpointsIn(s.get), before)).toEqual([]);
    expect(await tryEndpoints(s.get, s.set, before, d.f)).toBe(true);
    const after = await look();
    expect(after[0]).toMatchObject({ ok: true, probe: { ok: true, kind: "openai", tier: "M" } });
    expect(endpointsNow(endpointsIn(s.get), after)[0]).toMatchObject({ model: "qwen3:8b", e: { probe: { tier: "M" } } });
    expect(await tryEndpoints(s.get, s.set, after, d.f)).toBe(false);   // once is enough
  });
  it("says why it failed, and is tried again only later", async () => {
    const d = doors({ chat: 401 }), { s, look } = await linked(d);
    await tryEndpoints(s.get, s.set, await look(), d.f);
    const h = await look();
    expect(h[0]).toMatchObject({ ok: false, probe: { ok: false, why: "Desk: answered 401" } });
    expect(await tryEndpoints(s.get, s.set, h, d.f)).toBe(false);
  });
  it("fails one whose first words are not fit to say (C-700)", async () => {
    const d = doors({ says: "Oh shit, hello." }), { s, look } = await linked(d);
    await tryEndpoints(s.get, s.set, await look(), d.f);
    expect((await look())[0].ok).toBe(false);
  });
  it("is tried again when it is changed, and a change during the trial is not taken for it", async () => {
    const d = doors({}), { s, look } = await linked(d);
    await tryEndpoints(s.get, s.set, await look(), d.f);
    keepEndpoint(s.get, s.set, { id: "e1", key: "another" });
    const h = await look();
    expect(h[0]).toMatchObject({ ok: false, trying: true });
    const going = tryEndpoints(s.get, s.set, h, d.f);
    keepEndpoint(s.get, s.set, { id: "e1", key: "a third" });
    await going;
    expect(probesIn(s.get).e1).toBeUndefined();
  });
  it("one at home is tried again by itself; one that may cost money never is, only as it is given", async () => {
    const p = { of: "x", ok: false, at: new Date(0).toISOString() } as Probe;
    expect([due(p, "x", AGAIN_HOME_MS), due(p, "x", AGAIN_HOME_MS - 1), due({ ...p, ok: true }, "x", AGAIN_HOME_MS * 99), due({ ...p, ok: true }, "y", 0)]).toEqual([true, false, false, true]);
    const d = doors({ chat: 429 }), s = store();
    keepEndpoint(s.get, s.set, { name: "Away", url: "https://example.com/v1", key: "k" }, () => "w1");
    const look = (at?: number) => checkEndpoints(endpointsIn(s.get), d.f, at ? () => new Date(at).toISOString() : undefined, probesIn(s.get));
    expect((await look())[0].ok).toBe(true);                          // linked before there were trials: as it always was
    expect(await tryEndpoints(s.get, s.set, await look(), d.f)).toBe(false);
    expect(await tryEndpoints(s.get, s.set, await look(), d.f, 1000, "w1")).toBe(true);
    expect((await look())[0].ok).toBe(false);
    expect((await look(Date.now() + AGAIN_AWAY_MS + 1000))[0].ok).toBe(true);   // a 429 does not take it away for good
    expect(d.sent.filter((x) => x.u.endsWith("/chat/completions"))).toHaveLength(1);
  });
  it("given twice, by a phone that asked again, is one endpoint; a new name is no new trial", async () => {
    const d = doors({}), { s, look } = await linked(d);
    await tryEndpoints(s.get, s.set, await look(), d.f);
    keepEndpoint(s.get, s.set, { name: "Desk", url: "http://10.0.0.5:11434/v1", key: "k", model: "" }, () => "e2");
    keepEndpoint(s.get, s.set, { id: "e1", name: "Study" });
    expect(endpointsIn(s.get).map((e) => e.name)).toEqual(["Study"]);
    expect((await look())[0].ok).toBe(true);
  });
  it("keeps no key with what it found", async () => {
    const d = doors({}), s = store();
    keepEndpoint(s.get, s.set, { url: "http://10.0.0.5:11434/v1", key: "sk-secret" }, () => "e1");
    await tryEndpoints(s.get, s.set, await checkEndpoints(endpointsIn(s.get), d.f, undefined, {}), d.f);
    expect(JSON.stringify(probesIn(s.get))).not.toContain("sk-secret");
  });
});

describe("Ollama", () => {
  it("is known by its own door, and asked there with its window set and its thinking off", async () => {
    const d = doors({ ollama: true }), { s, look } = await linked(d);
    await tryEndpoints(s.get, s.set, await look(), d.f);
    const [n] = endpointsNow(endpointsIn(s.get), await look());
    expect(n.e.probe).toMatchObject({ kind: "ollama", context: 40960, thinks: true, tier: "M" });
    d.sent.length = 0;
    expect(await chatOn(n.e, n.model, "You are PING.", [{ said: "a", answer: "b" }], "hi", d.f, 1000, 90)).toBe("Hello there.");
    expect(d.sent).toHaveLength(1);
    expect(d.sent[0].u).toBe("http://10.0.0.5:11434/api/chat");
    expect(d.sent[0].body).toMatchObject({ model: "qwen3:8b", stream: false, think: false, options: { num_ctx: 8192, num_predict: 90 } });
    expect(d.sent[0].body.messages.map((m: any) => m.content)).toEqual(["You are PING.", "a", "b", "hi"]);
  });
  it("slow to say what it is has failed its trial, and is not taken for another kind", async () => {
    const d = doors({}), slow = (async (u: string, i?: RequestInit) => {
      if (u.endsWith("/api/show")) throw Object.assign(new Error("aborted"), { name: "AbortError" });
      return d.f(u, i);
    }) as unknown as typeof fetch;
    const { s, look } = await linked(d);
    await tryEndpoints(s.get, s.set, await look(), slow);
    expect(probesIn(s.get).e1).toMatchObject({ ok: false, why: "took too long" });
  });
  it("asks for a window that holds it all, in few sizes, never past the model's own", () => {
    expect([numCtx(300, 90), numCtx(30_000, 400), numCtx(90_000, 400)]).toEqual([8192, 16384, 32768]);
    expect(numCtx(300, 90, 2048)).toBe(2048);
  });
  it("says whose failure it was", async () => {
    const e: Endpoint = { id: "e", name: "Desk", url: "http://10.0.0.5/v1", key: "", model: "m", probe: { of: "", ok: true, at: "", kind: "ollama", tier: "M" } };
    await expect(chatOn(e, "m", "s", [], "hi", doors({ chat: 500 }).f)).rejects.toThrow("Desk: answered 500");
  });
});

describe("a model's size", () => {
  it("is read from its name", () => {
    expect(["qwen3:8b", "Llama-3.2-1B-Instruct", "mixtral:8x7b", "qwen2.5-0.5b-p256", "gpt-4o", "phi3:mini", "gemma3n:e4b", "smollm2:135m"].map(sizeOf)).toEqual([8, 1, 56, 0.5, null, null, null, 0.135]);
  });
  it("and its window make its tier", () => {
    expect([tierOf(0.5), tierOf(1), tierOf(8), tierOf(70), tierOf(null), tierOf(70, 4096), tierOf(70, 512)]).toEqual(["XS", "S", "M", "L", "L", "S", "XS"]);
  });
});

describe("what a tier is given", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ask = async (tier: "XS" | "L") => {
    const sent: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, i: RequestInit) => { sent.push(JSON.parse(String(i.body))); return J({ choices: [{ message: { content: "Hello." } }] }); }));
    const e: Endpoint = { id: "e", name: "Desk", url: "http://10.0.0.5/v1", key: "", model: "m", probe: { of: "", ok: true, at: "", kind: "openai", tier } };
    const h = preferTiiny(new House(() => []), () => null, undefined, () => [{ e, model: "m", home: true }]);
    await h.talk({ text: "hi", history: [1, 2, 3, 4].map((n) => ({ said: `s${n}`, answer: `a${n}` })), daemon: { nickname: "PING" }, speak: false });
    return sent[0];
  };
  it("the smallest hears two turns and answers shorter", async () => {
    const xs = await ask("XS"), l = await ask("L");
    expect(xs.messages).toHaveLength(2 + 2 * 2);
    expect(l.messages).toHaveLength(2 + 4 * 2);
    expect([xs.max_tokens, l.max_tokens]).toEqual([60, 90]);
    expect(xs.messages[0].content.length).toBeLessThanOrEqual(l.messages[0].content.length);
  });
});

it("an endpoint's answer is never taken for the Tiiny's stand-in (C-373)", async () => {
  noteAnswer(null);
  await chatOn({ id: "e", name: "Desk", url: "http://10.0.0.5/v1", key: "", model: "qwen3:8b" }, "qwen3:8b", "s", [], "hi", doors({}).f);
  expect(lastAnswer()).toBeNull();
});
