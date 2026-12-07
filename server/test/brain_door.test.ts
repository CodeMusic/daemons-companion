// C-533's second half, C-518 night 8: THE BRAIN's door, POST /api/brain/signal -- who may send, how far a signal goes,
// how many at once, and how long; each limit pinned here (docs/BRAIN-MAPPING.md 13).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { admit, base64Size, isTheHub, MOST_DEADLINE_MS, MOST_LIVE_EACH, MOST_LIVE_HOUSE, MOST_SAID, MOST_WAV, Slots,
         type Sender } from "../src/machine/brain/door.js";
import { hear } from "../src/machine/module.js";
import { tiinyHear } from "../src/machine/tiiny.js";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

const sig = (o: Record<string, unknown> = {}) => ({ id: "s1", region: "cortex.language", verb: "speak", mode: "expression", ring: "home",
                                                  from: "anyone", at: "the Zero", body: { said: "hello" }, ...o });
const phone: Sender = { kind: "phone", name: "a phone" }, board: Sender = { kind: "board", name: "board-1" }, hub: Sender = { kind: "hub", name: "the hub" };
const none = { of: () => 0, devices: () => 0 };

describe("the door's rules (door.ts)", () => {
  it("checks the signal first", () => {
    const a = admit({ id: "x" }, phone, none);
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.status).toBe(400);
  });
  it("refuses a region every object inherits, never crashing on it", () => {
    for (const region of ["toString", "constructor", "__proto__", "hasOwnProperty"])
      expect((admit(sig({ region }), phone, none) as any).status).toBe(400);
  });
  it("never carries a body signal off its device", () => {
    const a = admit(sig({ ring: "body" }), phone, none);
    expect(!a.ok && a.status).toBe(400);
  });
  it("keeps every signal home tonight, from a board, a phone or the hub", () => {
    for (const who of [board, phone, hub]) {
      const a = admit(sig({ ring: "world" }), who, none);
      expect(a.ok && a.signal.ring).toBe("home");
    }
  });
  it("names the sender by its key, never by what the signal says, and clips what reaches the ledger", () => {
    const a = admit(sig({ from: "the hub", id: "i".repeat(200), at: "a".repeat(200) }), board, none);
    expect(a.ok && a.signal.from).toBe("board-1");
    expect(a.ok && a.signal.id.length).toBe(64);
    expect(a.ok && a.signal.at.length).toBe(40);
  });
  it("serves speak, hear and select, and nothing else yet", () => {
    const a = admit(sig({ region: "hippocampus", verb: "recall" }), phone, none);
    expect(!a.ok && a.status).toBe(501);
    expect(!a.ok && a.response.error).toBe("the hub does not serve hippocampus recall yet");
  });
  it("refuses a bad body for a served verb", () => {
    for (const body of [{}, { said: "" }, { said: "x".repeat(MOST_SAID + 1) }, { said: "x", system: 3 }, { said: "x", most: 601 }, { said: "x", most: 1.5 }])
      expect((admit(sig({ body }), phone, none) as any).status).toBe(400);
    for (const body of [{}, { wav: "" }, { wav: "not base64!" }])
      expect((admit(sig({ region: "cortex.auditory", verb: "hear", body }), phone, none) as any).status).toBe(400);
    const big = "A".repeat(Math.ceil((MOST_WAV + 3) / 3) * 4);
    expect((admit(sig({ region: "cortex.auditory", verb: "hear", body: { wav: big } }), phone, none) as any).status).toBe(400);
    expect(base64Size("aGVsbG8=")).toBe(5);
  });
  it("holds a key to two at once and the house's devices to six; the hub stands apart", () => {
    const s = new Slots();
    for (let i = 0; i < MOST_LIVE_EACH; i++) expect(admit(sig(), phone, s).ok && s.take(phone)).toBeTruthy();
    expect((admit(sig(), phone, s) as any).status).toBe(429);
    const others = Array.from({ length: MOST_LIVE_HOUSE - MOST_LIVE_EACH }, (_, i): Sender => ({ kind: "board", name: `b${i}` }));
    for (const o of others) s.take(o);
    expect((admit(sig(), { kind: "board", name: "late" }, s) as any).status).toBe(429);
    expect(admit(sig(), hub, s).ok).toBe(true);
    expect(admit(sig(), { kind: "phone", name: "the hub" }, s).ok).toBe(false);   // a phone named "the hub" is a device
  });
  it("never counts a phone named \"the hub\" as the hub", () => {
    const s = new Slots();
    s.take(hub); s.take(hub);
    expect(admit(sig(), { kind: "phone", name: "the hub" }, s).ok).toBe(true);
    expect((admit(sig(), hub, s) as any).status).toBe(429);
  });
  it("gives a slot back once, however often its work says it settled", () => {
    const s = new Slots(), give = s.take(phone);
    s.take(board);
    give(); give();
    expect(s.of(phone)).toBe(0);
    expect(s.devices()).toBe(1);
  });
  it("keeps the deadline at two minutes at most", () => {
    expect((admit(sig({ deadlineMs: 10 * 60_000 }), phone, none) as any).deadlineMs).toBe(MOST_DEADLINE_MS);
    expect((admit(sig(), phone, none) as any).deadlineMs).toBe(MOST_DEADLINE_MS);
    expect((admit(sig({ deadlineMs: 5000 }), phone, none) as any).deadlineMs).toBe(5000);
  });
  it("knows the hub by its own address with nothing passed on", () => {
    expect(isTheHub("127.0.0.1", {})).toBe(true);
    expect(isTheHub("::ffff:127.0.0.1", {})).toBe(true);
    expect(isTheHub(undefined, {})).toBe(false);
    expect(isTheHub("", {})).toBe(false);
    expect(isTheHub("10.0.0.5", {})).toBe(false);
    for (const h of ["x-forwarded-for", "forwarded", "x-real-ip", "cf-connecting-ip", "tailscale-user-login"])
      expect(isTheHub("127.0.0.1", { [h]: "1.2.3.4" })).toBe(false);
  });
});

describe("hearing stops when asked (night 8)", () => {
  let slow: Server, port = 0;
  beforeAll(async () => {
    slow = createServer(() => { /* never answers */ });
    await new Promise<void>((r) => slow.listen(0, "127.0.0.1", () => r()));
    port = (slow.address() as AddressInfo).port;
  });
  afterAll(() => { slow.closeAllConnections(); slow.close(); });
  it("the house's module", async () => {
    const ctl = new AbortController(), t0 = Date.now();
    setTimeout(() => ctl.abort(), 50);
    await expect(hear(`http://127.0.0.1:${port}`, "m", Buffer.from("x"), 60_000, ctl.signal)).rejects.toThrow();
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("the Tiiny", async () => {
    const ctl = new AbortController(), t0 = Date.now();
    setTimeout(() => ctl.abort(), 50);
    const at = { url: `http://127.0.0.1:${port}/v1`, key: "", model: "m", quick: "", tts: "", asr: "asr", voice: "" };
    expect(await tiinyHear(at, new Uint8Array([1]), fetch, 60_000, ctl.signal)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe("the door itself (POST /api/brain/signal)", () => {
  const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null });
  let port = 0;
  beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "0.0.0.0", () => r())); port = (server.address() as AddressInfo).port; });
  afterAll(() => server.close());
  const post = (b: unknown, headers: Record<string, string> = {}, host = "127.0.0.1") =>
    fetch(`http://${host}:${port}/api/brain/signal`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof b === "string" ? b : JSON.stringify(b) });
  const wav = Buffer.from("RIFF....WAVE").toString("base64");

  it("answers the hub itself: no ear, no mind answered", async () => {
    const r = await post(sig({ region: "cortex.auditory", verb: "hear", body: { wav } }));
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ id: "s1", ok: false, by: "thalamus", error: "no mind answered" });
  });
  it("refuses this machine when something passed the request on", async () => {
    expect((await post(sig(), { "x-forwarded-for": "8.8.8.8" })).status).toBe(401);
    expect((await post(sig(), { "x-real-ip": "8.8.8.8" })).status).toBe(401);
  });
  it("is closed to the relay without a paired key", async () => {
    expect((await post(sig(), { "x-companion-relay": "anything" })).status).toBe(403);
  });
  it("refuses a body signal and serves nothing it does not know", async () => {
    expect((await post(sig({ ring: "body" }))).status).toBe(400);
    expect((await post(sig({ region: "cortex.visual", verb: "see" }))).status).toBe(501);
  });
  it("reads no more than three megabytes", async () => {
    expect((await post("x".repeat(3 * 1024 * 1024 + 10))).status).toBe(413);
  });
  it("asks only for POST", async () => {
    expect((await fetch(`http://127.0.0.1:${port}/api/brain/signal`)).status).toBe(405);
  });
  const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal)?.address;
  it.skipIf(!lan)("is closed to the home network without a key", async () => {
    expect((await post(sig(), {}, lan)).status).toBe(401);
  });
});
