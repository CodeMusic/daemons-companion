// C-860: a TV pairs with its own key, which opens only /api/daevo/, and at home.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { DAEVO_DOOR, addTv, isTv, tvOfKey } from "../src/daevo/tvs.js";
import { makeServer, relaySecret } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { assign } from "../src/damagotchi/carry.js";
import { Devices } from "../src/devices/devices.js";

describe("the TVs' table", () => {
  it("knows a TV by its key and its device id, on a bare store", () => {
    const s = new Store(":memory:");
    expect(isTv(s, "tv-1")).toBe(false);
    expect(tvOfKey(s, "no-such-key")).toBeNull();
    addTv(s, "key-one", "tv-1", "Den");
    expect(isTv(s, "tv-1")).toBe(true);
    expect(isTv(s, "watch-1")).toBe(false);
    expect(tvOfKey(s, "key-one")).toEqual({ device: "tv-1", name: "Den" });
  });

  it("keeps one key to a TV: pairing it again replaces the old one", () => {
    const s = new Store(":memory:");
    addTv(s, "key-one", "tv-1", "Den");
    addTv(s, "key-two", "tv-1", "Living room");
    expect(tvOfKey(s, "key-one")).toBeNull();
    expect(tvOfKey(s, "key-two")).toEqual({ device: "tv-1", name: "Living room" });
  });

  it("opens only paths under /api/daevo/", () => {
    expect(DAEVO_DOOR("/api/daevo/party")).toBe(true);
    expect(DAEVO_DOOR("/api/daevo")).toBe(false);
    expect(DAEVO_DOOR("/api/daevoparty")).toBe(false);
    expect(DAEVO_DOOR("/api/hoard/files")).toBe(false);
  });
});

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const PHONE = "daevo-phone-key-0123456789abcdef";
let hub = "";
beforeAll(async () => {
  store.addPhone(PHONE, "Ada's phone");
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

async function call(method: string, p: string, key: string | null, b?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(hub + p, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json", ...headers },
    body: b === undefined ? undefined : JSON.stringify(b) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}
// fetch will not send a Host of the caller's choosing, and the outside door is told apart by it
const fromOutside = (p: string, key: string) => new Promise<number>((done, fail) => {
  request(hub + p, { headers: { authorization: `Bearer ${key}`, "x-forwarded-for": "203.0.113.9", host: "engine.daemons.codemusic.ca" } },
    (r) => { r.resume(); done(r.statusCode ?? 0); }).on("error", fail).end();
});
const postFromOutside = (p: string, key: string) => new Promise<{ status: number; body: any }>((done, fail) => {
  request(hub + p, { method: "POST", headers: { authorization: `Bearer ${key}`, "x-forwarded-for": "203.0.113.9", host: "engine.daemons.codemusic.ca" } },
    (r) => {
      let text = "";
      r.setEncoding("utf8").on("data", (d) => { text += d; }).on("end", () => done({ status: r.statusCode ?? 0, body: JSON.parse(text || "{}") }));
    }).on("error", fail).end();
});
const newCode = async () => (await call("POST", "/api/pair/code", PHONE)).body.code as string;
const pairTv = async (device: string, name = "Den") => (await call("POST", "/api/pair", null, { code: await newCode(), name, only: "tv", device })).body.token as string;

describe("a TV's key on the hub", () => {
  it("pairs a TV with a code", async () => {
    const r = await call("POST", "/api/pair", null, { code: await newCode(), name: "Den", only: "tv", device: "tv-1" });
    expect(r.status).toBe(200);
    expect(r.body.name).toBe("Den");
    expect(typeof r.body.token).toBe("string");
    expect(tvOfKey(store, r.body.token)).toEqual({ device: "tv-1", name: "Den" });
  });

  it("refuses a TV with no device id", async () => {
    const r = await call("POST", "/api/pair", null, { code: await newCode(), name: "Den", only: "tv" });
    expect(r.status).toBe(400);
  });

  it("refuses an id that is already another kind of device, and keeps the code", async () => {
    new Devices(store).seen("watch-5", "wifi");
    assign(store, "watch-6", 101);
    store.addBody("daevo-pair-body-key-0123456789", "pidog-1", "Rex");
    const code = await newCode();
    for (const device of ["watch-5", "watch-6", "pidog-1"]) {
      expect((await call("POST", "/api/pair", null, { code, name: "Den", only: "tv", device })).status).toBe(400);
      expect(isTv(store, device)).toBe(false);
    }
    expect((await call("POST", "/api/pair", null, { code, name: "Den", only: "tv", device: "tv-8" })).status).toBe(200);
  });

  it("pairs again a TV the hub also knows as a device, and replaces its key", async () => {
    const old = await pairTv("tv-9");
    new Devices(store).seen("tv-9", "wifi");
    const next = await pairTv("tv-9", "Loft");
    expect(tvOfKey(store, old)).toBeNull();
    expect(tvOfKey(store, next)).toEqual({ device: "tv-9", name: "Loft" });
  });

  // from the home network, saying which device it is -- as a TV does, and as loopback tests never showed
  async function fromHome<T>(work: () => Promise<T>): Promise<T> {
    const lan = (req: import("node:http").IncomingMessage) => { Object.defineProperty(req.socket, "remoteAddress", { value: "192.168.1.50", configurable: true }); };
    server.prependListener("request", lan);
    try { return await work(); } finally { server.off("request", lan); }
  }
  const says = (device: string) => ({ "x-device": device, connection: "close" });
  const pairAs = async (device: string, b: object) => {
    const code = await newCode();
    return fromHome(() => call("POST", "/api/pair", null, { code, name: "Den", device, ...b }, says(device)));
  };
  const listed = () => new Devices(store).list().map((d) => d.id);

  it("pairs a TV that says which device it is, and does not list it among the devices", async () => {
    expect((await pairAs("tv-20", { only: "tv" })).status).toBe(200);
    expect(listed()).not.toContain("tv-20");
  });

  it("pairs again a forgotten TV that went on asking with its old key", async () => {
    const old = (await pairAs("tv-21", { only: "tv" })).body.token as string;
    expect((await call("POST", "/api/daevo/tvs/forget", PHONE, { device: "tv-21" })).status).toBe(200);
    expect((await fromHome(() => call("POST", "/api/daevo/party", old, { op: "add", personality: 1 }, says("tv-21")))).status).toBe(403);
    expect(listed()).not.toContain("tv-21");
    expect((await pairAs("tv-21", { only: "tv" })).status).toBe(200);
  });

  it("still refuses a TV a handheld's id, from the home network too", async () => {
    new Devices(store).seen("watch-22", "wifi");
    expect((await pairAs("watch-22", { only: "tv" })).status).toBe(400);
    expect(isTv(store, "watch-22")).toBe(false);
  });

  it("still lists a body among the devices as it pairs", async () => {
    expect((await pairAs("pidog-23", { only: "body" })).status).toBe(200);
    expect(listed()).toContain("pidog-23");
  });

  it("opens only DAEVO", async () => {
    const tv = await pairTv("tv-2");
    expect((await call("GET", "/api/daevo/party", tv)).status).toBe(200);
    expect((await call("GET", "/api/hoard/files", tv)).status).toBe(403);
    expect((await call("GET", "/api/self", tv)).status).toBe(403);
    expect((await call("POST", "/api/pair/code", tv)).status).toBe(403);
  });

  it("is refused a daemon by the devices' way, as a bad device id is", async () => {
    await pairTv("tv-7");
    const tv = await call("POST", "/api/devices/carry", PHONE, { id: "tv-7", personality: null });
    const bad = await call("POST", "/api/devices/carry", PHONE, { id: "?", personality: null });
    expect(tv.status).toBe(400);
    expect(tv).toEqual(bad);
  });

  it("opens DAEVO from the home network, not only from the hub's own machine", async () => {
    const tv = await pairTv("tv-3");
    const fromTheNetwork = (req: import("node:http").IncomingMessage) => { Object.defineProperty(req.socket, "remoteAddress", { value: "192.168.1.50", configurable: true }); };
    server.prependListener("request", fromTheNetwork);
    try {
      expect((await call("GET", "/api/daevo/party", tv, undefined, { connection: "close" })).status).toBe(200);
      expect((await call("GET", "/api/daevo/party", "no-such-key", undefined, { connection: "close" })).status).toBe(403);
    } finally { server.off("request", fromTheNetwork); }
  });

  it("is refused through the relay and from outside", async () => {
    const tv = await pairTv("tv-4");
    expect((await call("GET", "/api/daevo/party", tv, undefined, { "x-companion-relay": relaySecret(store) })).status).toBe(403);
    expect(await fromOutside("/api/daevo/party", tv)).toBe(403);
  });

  it("refuses a used code", async () => {
    const code = await newCode();
    expect((await call("POST", "/api/pair", null, { code, name: "Den", only: "tv", device: "tv-5" })).status).toBe(200);
    expect((await call("POST", "/api/pair", null, { code, name: "Den", only: "tv", device: "tv-6" })).status).toBe(403);
    expect(isTv(store, "tv-6")).toBe(false);
  });
});

describe("a TV's code, asked for by a phone (C-870)", () => {
  const AT_HOME = "a TV is paired at home, on the home network or the tailnet";
  const tvCode = async () => (await call("POST", "/api/daevo/tvs/code", PHONE)).body;
  it("answers a code, its minutes and the address", async () => {
    const b = await tvCode();
    expect(b.code).toMatch(/^\d{6}$/);
    expect(b.minutes).toBe(10);
    expect(b.lan).toHaveProperty("port");
  });
  it("pairs a TV, and nothing else", async () => {
    const { code } = await tvCode();
    const asPhone = await call("POST", "/api/pair", null, { code, name: "Not a TV" });
    expect(asPhone.status).toBe(403);
    expect(asPhone.body.error).toBe("that code is not right, or has run out -- show a new one on the site");
    expect((await call("POST", "/api/pair", null, { code, name: "Thinker", only: "think" })).status).toBe(403);
    expect((await call("POST", "/api/pair", null, { code, name: "Den", only: "tv", device: "tv-870" })).status).toBe(200);
  });
  it("is not given to a TV's key, through the relay, or outside", async () => {
    const tvKey = await pairTv("tv-871");
    expect((await call("POST", "/api/daevo/tvs/code", tvKey)).status).toBe(403);
    const relayed = await call("POST", "/api/daevo/tvs/code", PHONE, {}, { "x-companion-relay": relaySecret(store) });
    expect(relayed.status).toBe(403);
    expect(relayed.body).toEqual({ error: AT_HOME });
    expect(await postFromOutside("/api/daevo/tvs/code", PHONE)).toEqual({ status: 403, body: { error: AT_HOME } });
  });
  it("is given to the hub's own machine, which may forget a TV too", async () => {
    const r = await call("POST", "/api/daevo/tvs/code", null);
    expect(r.status).toBe(200);
    expect((await call("POST", "/api/pair", null, { code: r.body.code, name: "Den", only: "tv", device: "tv-872" })).status).toBe(200);
    expect(isTv(store, "tv-872")).toBe(true);
    expect((await call("POST", "/api/daevo/tvs/forget", null, { device: "tv-872" })).status).toBe(200);
    expect(isTv(store, "tv-872")).toBe(false);
  });
  it("is refused to a body, and still pairs a TV", async () => {
    const { code } = await tvCode();
    const body = await call("POST", "/api/pair", null, { code, name: "Rex", only: "body", device: "pidog-870" });
    expect(body.status).toBe(403);
    expect(body.body.token).toBeUndefined();
    expect((await call("POST", "/api/pair", null, { code, name: "Den", only: "tv", device: "tv-873" })).status).toBe(200);
  });
});
