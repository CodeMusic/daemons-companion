// C-533, C-518 night 7: THE BRAIN's connectome -- every machine's minds, names only -- and the ring it needs: a write
// asked for at home reaches home minds only, whether THE MIND's choosing is on or off.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { connectome, isAddress, modelName } from "../src/machine/brain/connectome.js";
import { Cerebellum } from "../src/machine/brain/signal.js";
import { preferTiiny } from "../src/machine/tiinyfirst.js";
import type { House } from "../src/machine/house.js";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

describe("the connectome (C-533)", () => {
  const c = new Cerebellum();
  c.learn("the Tiiny", "cortex.language", 4000, true);
  const map = connectome({
    module: true, cerebellum: c,
    tiiny: { model: "/Users/someone/models/qwen3-35b.gguf", quick: "qwen3-9b", asr: "qwen3-asr", tts: "qwen3-tts" },
    endpoints: [{ name: "100.101.102.103:4000", model: "openrouter/some/model", home: true },
                { name: "openrouter.ai", model: "m", home: false }, { name: "the studio", model: "llama", home: true }],
    phones: [{ name: "a phone" }],
  });
  const json = JSON.stringify(map);

  it("names every machine and its minds, each with its regions, power and record", () => {
    expect(map.map((e) => e.machine)).toEqual(["the hub", "the Tiiny", "an endpoint at home (1)", "an endpoint in the world (2)", "the studio", "a phone"]);
    const tiiny = map[1].minds;
    expect(tiiny.map((m) => m.name)).toEqual(["the Tiiny", "the Tiiny (quick)", "the Tiiny (hearing)", "the Tiiny (voice)"]);
    expect(tiiny[0].regions["cortex.language"]).toMatchObject({ verbs: ["speak"], ms: 4000 });
    expect(tiiny[2].regions["cortex.auditory"]?.verbs).toEqual(["hear"]);
    expect(map[3].at).toBe("world");
  });

  it("never holds an address, a URL, a path or a key", () => {
    expect(json).not.toMatch(/:\/\/|\/|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}|\.ts\.net|openrouter\.ai/);
    expect(map[1].minds[0].model).toBe("qwen3-35b.gguf");
    expect(modelName("openrouter/some/model")).toBe("model");
    for (const a of ["http://x", "10.0.0.5", "roverbyteseer:4000", "box.tail1234.ts.net", "openrouter.ai", "localhost"]) expect(isAddress(a)).toBe(true);
    for (const n of ["the studio", "a phone", "Kim's iPhone", "OpenRouter"]) expect(isAddress(n)).toBe(false);
  });
});

describe("the ring: a write asked for at home stays home (C-518 night 7)", () => {
  class FakeHouse { get any() { return true; } async talk() { return {}; } async voice() { return null; } async transcribe() { return null; }
                    async write() { return "module"; } }
  const asked: string[] = [];
  const eps = (homeOnly: boolean) => [
    { e: { id: "w", name: "OpenRouter", url: "http://127.0.0.1:2/v1", key: "k", model: "m" }, model: "m", home: false },   // world by its flag; refuses at once
    { e: { id: "h", name: "the studio", url: "http://127.0.0.1:1/v1", key: "", model: "m" }, model: "m", home: true },
  ].filter((n) => !homeOnly || n.home);
  for (const choosing of [false, true]) {
    it(`with choosing ${choosing ? "on" : "off"}`, async () => {
      const house = new FakeHouse() as unknown as House;
      preferTiiny(house, () => null, undefined, eps as any, () => [], () => 0, () => choosing);
      const hops: string[] = [];
      await house.write("s", "u", 50, { ring: "home", by: (m) => hops.push(m) }).catch(() => null);
      expect(hops).not.toContain("OpenRouter");
      asked.push(...hops);
    });
  }
});

describe("the door (C-533)", () => {
  const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null });
  let port = 0;
  beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "0.0.0.0", () => r())); port = (server.address() as AddressInfo).port; });
  afterAll(() => server.close());
  it("answers this machine with the house's map", async () => {
    const r = await fetch(`http://127.0.0.1:${port}/api/brain/connectome`);
    expect(r.status).toBe(200);
    expect((await r.json()).machines[0].machine).toBe("the hub");
  });
  it("is closed to the relay without a paired key", async () => {
    expect((await fetch(`http://127.0.0.1:${port}/api/brain/connectome`, { headers: { "x-companion-relay": "anything" } })).status).not.toBe(200);
  });
  const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal)?.address;
  it.skipIf(!lan)("is closed to the home network without a paired key", async () => {
    expect((await fetch(`http://${lan}:${port}/api/brain/connectome`)).status).toBe(403);
  });
});
