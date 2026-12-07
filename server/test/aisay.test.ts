// E-29 (EUDAIMONIA's dashboard daemons speak): /api/ai/say thinks as any daemon of the INDEX, in its own persona, by the
// house's own thinkers only -- never n8n's, since a public page asks it. Here no thinker is in the house, so it says so,
// and n8n (set to an address nothing answers at) is never tried.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null,
                            talk: { url: "http://10.255.255.1:5678/webhook", secretEnv: "NONE" } });
let port = 0;
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => server.close());
const post = (p: string, body: unknown = {}) =>
  fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("E-29: a daemon's words in its own persona", () => {
  it("asks for a daemon of the INDEX and how it is to answer", async () => {
    expect((await post("/api/ai/say", { how: "One sentence." })).status).toBe(400);
    expect((await post("/api/ai/say", { species: 99999, how: "One sentence." })).status).toBe(400);
    expect((await post("/api/ai/say", { species: 1 })).status).toBe(400);
  });

  it("with no thinker in the house, says so at once rather than asking n8n", async () => {
    const t0 = Date.now();
    const r = await post("/api/ai/say", { species: 1, how: "Say one sentence, beginning 'Hi, I am'.", about: "You are working on E-29." });
    expect(r.status).toBe(200);
    expect((await r.json()).error).toMatch(/No thinker in the house/);
    expect(Date.now() - t0).toBeLessThan(5_000);   // n8n's address would have taken its whole timeout
  }, 20_000);

  it("T-662: takes a conversation's history, dropping turns that are not {said, answer}", async () => {
    const r = await post("/api/ai/say", { species: 1, how: "Answer the person.", ask: "And then?",
                                          history: [{ said: "Hi", answer: "Hello." }, { said: 3 }, "nonsense", null] });
    expect(r.status).toBe(200);
    expect((await r.json()).error).toMatch(/No thinker in the house/);
  }, 20_000);

  it("C-781: never asks the local cloud by a name that leads out of the house", async () => {
    const asked: { model: string; max_tokens: number }[] = [];
    const cloud = createServer((req, res) => {
      let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
        if (req.url?.endsWith("/chat/completions")) asked.push(JSON.parse(b));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: ["seer-talk", "seer-home", "big"].map((id) => ({ id })) } : { choices: [{ message: { content: "Hi." } }] }));
      });
    });
    await new Promise<void>((r) => cloud.listen(0, "127.0.0.1", () => r()));
    const set = (tiiny: object) => post("/api/talk/settings", { tiiny }), say = { species: 1, how: "One sentence." };
    try {
      await set({ url: `http://127.0.0.1:${(cloud.address() as AddressInfo).port}/v1`, model: "big", quick: "seer-talk" });
      expect((await (await post("/api/ai/say", say)).json()).answer).toBe("Hi.");
      expect(asked.map((a) => a.model)).toEqual(["seer-home"]);
      // C-763: a letter's answer, which nobody waits for, is the thinker's and not the quick one's, and may be longer
      await post("/api/ai/say", { ...say, tokens: 900, patient: true });
      await post("/api/ai/say", { ...say, tokens: 900 });
      expect(asked.slice(1).map((a) => [a.model, a.max_tokens])).toEqual([["big", 900], ["seer-home", 600]]);
    } finally { await set({ url: "", model: "", quick: "" }); cloud.close(); }
  }, 20_000);
});
