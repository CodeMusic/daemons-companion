// C-766: a key that can only think and speak -- for a program (FIELDS) that asks the hub's mind for words and has no
// business with the rest of it. It opens /api/ai/say, /api/ai/speak and the voice they make, and /api/ai/hear (E-83), at home, and nothing else.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null, talk: { url: "http://127.0.0.1:9/webhook", secretEnv: "NONE" } }, store);
let port = 0;
beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "0.0.0.0", () => r())); port = (server.address() as AddressInfo).port; });
afterAll(() => server.close());
const json = { "content-type": "application/json" };
const here = (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${p}`, init);
const pair = async (o: object) => {
  const { code } = await (await here("/api/pair/code", { method: "POST" })).json();
  return { code, r: await here("/api/pair", { method: "POST", headers: json, body: JSON.stringify({ code, ...o }) }) };
};
const keyed = async (o: object) => ({ ...json, authorization: `Bearer ${(await (await pair(o)).r.json()).token}` });
const say = JSON.stringify({ species: 1, how: "One sentence." });

describe("pairing a narrow key (C-766)", () => {
  it("says in the paired list what it may do, under a name of its own", async () => {
    const full = await pair({ name: "FIELDS" }), narrow = await pair({ name: "FIELDS", only: "think" });
    expect((await full.r.json()).name).toBe("FIELDS");
    expect(await narrow.r.json()).toMatchObject({ name: "FIELDS (think and speak)", away: null, tailnet: null });
    const list = async () => (await (await here("/api/pair/phones")).json()).map((p: any) => p.name);
    expect(await list()).toEqual(expect.arrayContaining(["FIELDS", "FIELDS (think and speak)"]));
    await here("/api/pair/forget", { method: "POST", headers: json, body: JSON.stringify({ name: "FIELDS" }) });
    expect(await list()).not.toContain("FIELDS");                        // the full key goes, and the narrow one stays
    expect(await list()).toContain("FIELDS (think and speak)");
  });
  it("makes no key at all for a kind it does not know, and leaves the code unused", async () => {
    const { code, r } = await pair({ name: "x", only: "thinking" });
    expect(r.status).toBe(400);
    expect((await here("/api/pair", { method: "POST", headers: json, body: JSON.stringify({ code, name: "x" }) })).status).toBe(200);
  });
  it("is never a phone's", async () => {
    const { token } = await (await pair({ name: "x", only: "think" })).r.json();
    expect(store.phoneFor(token)).toBeNull();
  });
});

const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal)?.address;
describe.skipIf(!lan)("a narrow key on the network (C-766)", () => {
  const at = (p: string, init?: RequestInit) => fetch(`http://${lan}:${port}${p}`, init);
  it("thinks and speaks", async () => {
    const key = await keyed({ name: "a", only: "think" });
    expect((await at("/api/ai/say", { method: "POST", headers: json, body: say })).status).toBe(403);       // no key: no
    expect((await at("/api/ai/say", { method: "POST", headers: key, body: say })).status).toBe(200);
    expect((await at("/api/ai/speak", { method: "POST", headers: key, body: JSON.stringify({ text: "hi" }) })).status).not.toBe(403);
    expect((await at("/api/ai/voice/none", { headers: key })).status).toBe(404);
  });
  it("hears a recording (E-83), and only by asking it to", async () => {
    const key = await keyed({ name: "h", only: "think" }), hear = JSON.stringify({ audioBase64: "" });
    expect((await at("/api/ai/hear", { method: "POST", headers: json, body: hear })).status).toBe(403);    // no key: no
    expect((await at("/api/ai/hear", { method: "POST", headers: key, body: hear })).status).toBe(400);     // let in, with nothing to hear
    expect((await at("/api/ai/hear", { headers: key })).status).toBe(403);
    expect((await at("/api/ai/hear/kept", { method: "POST", headers: key, body: hear })).status).toBe(403);
  });
  it("opens nothing else, not even what needs no key", async () => {
    const key = await keyed({ name: "b", only: "think" }), full = await keyed({ name: "c" });
    expect((await at("/api/today", { headers: full })).status).not.toBe(403);
    for (const [method, p] of [["GET", "/api/today"], ["GET", "/api/ai/say"], ["POST", "/api/ai/talk"], ["GET", "/api/hermes/state"],
                               ["POST", "/api/brain/signal"], ["GET", "/api/pair/phones"], ["POST", "/api/pair/code"],
                               ["POST", "/api/phone/name"], ["GET", "/api/meeting/list"], ["GET", "/api/device/state"],
                               ["GET", "/api/ai/say/../../today"]])
      expect([p, (await at(p, { method, headers: key, body: method === "POST" ? "{}" : undefined })).status]).toEqual([p, 403]);
  });
  it("is refused once forgotten", async () => {
    const key = await keyed({ name: "d", only: "think" });
    await here("/api/pair/forget", { method: "POST", headers: json, body: JSON.stringify({ name: "d (think and speak)" }) });
    expect((await at("/api/ai/say", { method: "POST", headers: key, body: say })).status).toBe(403);
  });
});

describe("a narrow key elsewhere (C-766)", () => {
  it("is narrow on this machine too, which asks for no key", async () => {
    const key = await keyed({ name: "e", only: "think" });
    expect((await here("/api/today")).status).not.toBe(403);
    expect((await here("/api/today", { headers: key })).status).toBe(403);
    expect((await here("/api/today", { headers: { ...json, "x-daemons-key": key.authorization.slice(7) } })).status).toBe(403);
  });
  it("does not work through the relay", async () => {
    const secret = (await (await here("/api/settings/relay")).json()).secret;
    const key = { ...await keyed({ name: "f", only: "think" }), "x-companion-relay": secret };
    expect((await here("/api/ai/say", { method: "POST", headers: key, body: say })).status).toBe(403);
  });
});
