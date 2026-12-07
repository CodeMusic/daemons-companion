// C-571: a robot body's own key -- it opens its daemon's SELF, a turn of talk and that turn's voice, at home and through
// the relay, and nothing else; and the body is known by the key, whatever device it says it is.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { makeServer } from "../src/api.js";
import { deviceName } from "../src/devices/devicenames.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null, talk: { url: "http://127.0.0.1:9/webhook", secretEnv: "NONE" } }, store);
let port = 0;
beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "0.0.0.0", () => r())); port = (server.address() as AddressInfo).port; });
afterAll(() => server.close());
const json = { "content-type": "application/json" };
const here = (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${p}`, init);
const post = (p: string, b: object) => here(p, { method: "POST", headers: json, body: JSON.stringify(b) });
const pair = async (o: object) => {
  const { code } = await (await here("/api/pair/code", { method: "POST" })).json();
  return { code, r: await post("/api/pair", { code, ...o }) };
};
const body = async (device: string) => ({ ...json, authorization: `Bearer ${(await (await pair({ name: "Rex", only: "body", device })).r.json()).token}` });
const names = async () => (await (await here("/api/pair/phones")).json()).map((p: any) => p.name);
const self = (headers: Record<string, string>) => here("/api/self", { headers });
const CLOSED: [string, string][] = [["GET", "/api/today"], ["POST", "/api/self"], ["GET", "/api/ai/talk"], ["POST", "/api/ai/say"],
  ["POST", "/api/ai/try"], ["GET", "/api/devices"], ["POST", "/api/devices/carry"], ["POST", "/api/brain/signal"], ["GET", "/api/device/state"],
  ["GET", "/api/pair/phones"], ["POST", "/api/pair/code"], ["GET", "/api/hermes/state"], ["GET", "/api/self/../today"]];

describe("pairing a body (C-571)", () => {
  it("is listed as a body, seen at once, and never a phone", async () => {
    const r = await (await pair({ name: "Rex", only: "body", device: "pidog-a1b2c3" })).r.json();
    expect(r).toMatchObject({ name: "Rex (the body pidog-a1b2c3)", device: "pidog-a1b2c3", tailnet: null });
    expect(await names()).toContain("Rex (the body pidog-a1b2c3)");
    expect(store.phoneFor(r.token)).toBeNull();
    const list = await (await here("/api/devices")).json();
    expect(list.devices.find((d: any) => d.id === "pidog-a1b2c3")).toMatchObject({ kind: "pidog", name: "PiDog" });
  });
  it("needs a device id, and leaves the code unused without one", async () => {
    const { code, r } = await pair({ name: "x", only: "body" });
    expect(r.status).toBe(400);
    expect((await post("/api/pair", { code, name: "x", only: "body", device: "pidog-000001" })).status).toBe(200);
  });
  it("has one key to a body: pairing it again ends the old one", async () => {
    const old = await body("pidog-000002"), now = await body("pidog-000002");
    expect(store.bodyFor(old.authorization.slice(7))).toBeNull();
    expect(store.bodyFor(now.authorization.slice(7))).toEqual({ id: "pidog-000002" });
  });
  it("is forgotten from the paired list, or with its device", async () => {
    const a = await body("pidog-000003"), b = await body("pidog-000004");
    await post("/api/pair/forget", { name: "Rex (the body pidog-000003)" });
    expect(store.bodyFor(a.authorization.slice(7))).toBeNull();
    expect(store.bodyFor(b.authorization.slice(7))).not.toBeNull();
    await post("/api/devices/forget", { id: "pidog-000004" });
    expect(store.bodyFor(b.authorization.slice(7))).toBeNull();
  });
});

describe("what a body's key opens (C-571)", () => {
  it("the SELF, without the settings behind it", async () => {
    store.setSetting("self.box", "kept to the settings");
    const r = await self(await body("pidog-000005"));
    expect(r.status).toBe(200);
    expect(Object.keys(await r.json()).sort()).toEqual(["length", "text"]);
  });
  it("nothing else, even on this machine, which asks for no key", async () => {
    const key = await body("pidog-000006");
    for (const [method, p] of CLOSED)
      expect([method, p, (await here(p, { method, headers: key, body: method === "POST" ? "{}" : undefined })).status]).toEqual([method, p, 403]);
  });
  it("the same through the relay, and only the relay's own secret opens that", async () => {
    const secret = (await (await here("/api/settings/relay")).json()).secret, key = await body("pidog-000007");
    expect((await self({ ...key, "x-companion-relay": secret })).status).toBe(200);
    expect((await self({ ...key, "x-companion-relay": "not it" })).status).toBe(403);
    expect((await here("/api/device/state", { headers: { ...key, "x-companion-relay": secret } })).status).toBe(403);
  });
});

const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal)?.address;
describe.skipIf(!lan)("a body on the network (C-571)", () => {
  const at = (p: string, init?: RequestInit) => fetch(`http://${lan}:${port}${p}`, init);
  it("is let in by its key, and is the body its key says", async () => {
    const key = { ...await body("pidog-000008"), "x-device": "t-embed-ffffff" };
    expect((await at("/api/self")).status).toBe(403);
    expect((await at("/api/self", { headers: key })).status).toBe(200);
    expect((await at("/api/ai/talk", { method: "POST", headers: key, body: JSON.stringify({ text: "hi", speak: false }) })).status).not.toBe(403);
    expect((await at("/api/ai/voice/none", { headers: key })).status).toBe(404);
    const ids = (await (await here("/api/devices")).json()).devices.map((d: any) => d.id);
    expect(ids).toContain("pidog-000008");
    expect(ids).not.toContain("t-embed-ffffff");
  });
});

it("a PiDog has a name (C-571)", () => expect(deviceName({ id: "pidog-a1b2c3" })).toBe("PiDog"));
