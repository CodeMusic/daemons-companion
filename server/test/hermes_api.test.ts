// C-744: /api/hermes/* on the hub -- who may text the Hermes agent, and at what level. On a synthetic save; only
// +1 555 01xx handles and @example.com addresses.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { ROVERBYTE } from "../src/damagotchi/hermesbook.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "hermes-api-"));
const savePath = join(dir, "copy.sav"), database = join(dir, "c.db");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7,
  slots: [{ counter: 1, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, away: true, metPlace: 88 },
                                { personality: 98, otId: 7, species: 4, nickname: "EMB", level: 5 }] }, { counter: 0, party: [] }] }));
const server = makeServer({ ...DEFAULTS, database, savePath, edition: "CONTEXT" as const });
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const get = (p: string, h: Record<string, string> = {}) => fetch(base + p, { headers: h });
const post = (p: string, b: unknown, h: Record<string, string> = {}) =>
  fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });
const OWNER = "+1 555 0100", STRANGER = "+1 555 0123";

// C-749: a daemon's card, sprite, voice and own song. The voice is a fake Tiiny that records what it was asked to read.
describe("/api/hermes daemons, card, art, speak and song (C-749)", () => {
  let tiiny: import("node:http").Server;
  const asked: { input: string }[] = [], thought: any[] = [];
  let mind = "I am Rovercub. A daemon, found in the grass.";
  const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(40), Buffer.from([1, 2, 3])]);
  beforeAll(async () => {
    const { createServer } = await import("node:http");
    tiiny = createServer((req, res) => {
      if (req.url === "/v1/models") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ data: [{ id: "tiiny-voice" }, { id: "tiiny-9b" }] })); }
      if (req.url === "/v1/audio/speech") {
        let raw = ""; req.on("data", (c) => { raw += c; });
        return req.on("end", () => { try { asked.push(JSON.parse(raw)); } catch { /* not ours */ } res.setHeader("content-type", "audio/wav"); res.end(wav); });
      }
      if (req.url === "/v1/chat/completions") {
        let raw = ""; req.on("data", (c) => { raw += c; });
        return req.on("end", () => { thought.push(JSON.parse(raw)); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { content: mind } }] })); });
      }
      res.statusCode = 404; res.end();
    });
    await new Promise<void>((r) => tiiny.listen(0, "127.0.0.1", () => r()));
    await post("/api/talk/settings", { tiiny: { url: `http://127.0.0.1:${(tiiny.address() as AddressInfo).port}/v1`, tts: "tiiny-voice", model: "tiiny-9b" } });
  });
  afterAll(async () => { await post("/api/talk/settings", { tiiny: { url: "" } }); tiiny.close(); });
  const ihdrWidth = (b: Buffer) => b.readUInt32BE(16);

  it("lists RoverByte first, then each daemon sent to the companion", async () => {
    const { daemons } = await get("/api/hermes/daemons").then((r) => r.json());
    expect(daemons.map((d: any) => d.species)).toEqual([ROVERBYTE, 1]);
    expect(daemons[0].name).toBe("ROVERBYTE");
  });
  it("gives a card for a listed daemon, and 404 for one not sent", async () => {
    const c = await get("/api/hermes/card?species=1").then((r) => r.json());
    expect(c).toMatchObject({ species: 1, name: "ROVERCUB", category: "PORTABLE", types: ["GROWTH"] });
    expect(typeof c.entry).toBe("string");
    expect(c.entry.length).toBeGreaterThan(10);
    expect(c).toHaveProperty("said");
    expect((await get("/api/hermes/card?species=4")).status).toBe(404);
    expect((await get("/api/hermes/card?species=zzz")).status).toBe(404);
    expect((await get("/api/hermes/card")).status).toBe(404);
  });
  it("draws the art four times as wide, a PNG", async () => {
    const plain = Buffer.from(await get("/art/species/1.png").then((r) => r.arrayBuffer()));
    const r = await get("/api/hermes/art?species=1");
    expect(r.headers.get("content-type")).toBe("image/png");
    const big = Buffer.from(await r.arrayBuffer());
    expect(big.subarray(1, 4).toString()).toBe("PNG");
    expect(ihdrWidth(big)).toBe(4 * ihdrWidth(plain));
    expect((await get("/api/hermes/art?species=4")).status).toBe(404);
  });
  it("refuses a line past 300 characters, or none, or a daemon not sent", async () => {
    expect((await post("/api/hermes/speak", { species: 1, text: "x".repeat(301) })).status).toBe(400);
    expect((await post("/api/hermes/speak", { species: 1, text: "  " })).status).toBe(400);
    expect((await post("/api/hermes/speak", { species: 4, text: "hello" })).status).toBe(404);
  });
  it("speaks through sayable(): the voice is never asked to read the frightening word", async () => {
    asked.length = 0;
    const r = await post("/api/hermes/speak", { species: 1, text: "I am a DAEMON, and so are daemons." }).then((x) => x.json());
    expect(["audio/mp4", "audio/wav"]).toContain(r.mime);
    expect(typeof r.audioBase64).toBe("string");
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.at(-1)!.input).not.toMatch(/daemon/i);
    expect(asked.at(-1)!.input).toMatch(/daymon/i);
  });
  it("answers what is in braces as the persona, then says the answer (C-762)", async () => {
    asked.length = thought.length = 0;
    const r = await post("/api/hermes/speak", { species: 1, text: "Hello Mom! {who are you}" });
    expect(r.status).toBe(200);
    expect(thought.length).toBe(1);
    const told = JSON.stringify(thought[0].messages);
    expect(told).toContain("ROVER found you at Blanche Town");
    expect(told).toContain("the mainland");
    expect(told).not.toContain("Your person is working on");
    expect(asked.at(-1)!.input).toMatch(/^Hello Mom! I am Rovercub\. A daymon/i);
    await post("/api/hermes/speak", { species: 1, text: "just words" });
    expect(thought.length).toBe(1);
    mind = "";
    asked.length = 0;
    expect((await post("/api/hermes/speak", { species: 1, text: "{who are you}" })).status).toBe(502);
    expect(asked.length).toBe(0);
  });
  it("sings RoverByte whole, and a sent daemon at its share", async () => {
    const r = await get(`/api/hermes/song?species=${ROVERBYTE}`).then((x) => x.json());
    expect(r.share).toBe(1);
    expect(r.stage).toBeGreaterThan(0);
    expect(["audio/mp4", "audio/wav"]).toContain(r.mime);
    expect(r.audioBase64.length).toBeGreaterThan(100);
    const own = await get("/api/hermes/song?species=1").then((x) => x.json());
    expect(own.share).toBeGreaterThanOrEqual(0);
    expect(own.share).toBeLessThanOrEqual(1);
    expect((await get("/api/hermes/song?species=4")).status).toBe(404);
  });
});

describe("/api/hermes", () => {
  it("knows the owner once trusted, and not a stranger", async () => {
    await post("/api/text/settings", { trainer: OWNER });
    const o = await get(`/api/hermes/who?handle=${encodeURIComponent(OWNER)}&chat=c1`).then((r) => r.json());
    expect(o).toMatchObject({ known: true, level: { id: "owner" }, pool: "owner", form: ROVERBYTE });
    const s = await get(`/api/hermes/who?handle=${encodeURIComponent(STRANGER)}&chat=c1`).then((r) => r.json());
    expect(s).toMatchObject({ known: false, level: null });
    expect((await get("/api/hermes/who?chat=c1")).status).toBe(400);
  });
  it("holds a stranger's first text, shows it without digits, and adds them from it", async () => {
    const r = await post("/api/hermes/request", { handle: STRANGER, text: "hello there" }).then((x) => x.json());
    expect(r).toMatchObject({ shown: "…0123", count: 1 });
    const state = await get("/api/hermes/state").then((x) => x.json());
    expect(state.requests).toHaveLength(1);
    expect(state.types.map((t: any) => t.id)).toContain("friend");
    const text = JSON.stringify(state);
    expect(text).not.toContain("5550123");
    expect(text).not.toContain("555 0123");
    const p = await post("/api/hermes/people", { name: "Pat", type: "friend", hash: r.hash }).then((x) => x.json());
    expect(p).toMatchObject({ name: "Pat", type: "friend", shown: ["…0123"] });
    const after = await get("/api/hermes/state").then((x) => x.json());
    expect(after.requests).toHaveLength(0);
    expect(JSON.stringify(after)).not.toContain("5550123");
    const w = await get(`/api/hermes/who?handle=${encodeURIComponent(STRANGER)}&chat=c1`).then((x) => x.json());
    expect(w).toMatchObject({ known: true, level: { id: "friend" } });
    expect((await post(`/api/hermes/people/${p.id}`, { type: "family" })).status).toBe(200);
    expect((await post(`/api/hermes/people/${p.id}`, { type: "nope" })).status).toBe(400);
    expect((await post(`/api/hermes/people/${p.id}`, { join: "nope" })).status).toBe(400);
    const q = await post("/api/hermes/people", { name: "Pat 2", type: "family", hash: "b".repeat(16) }).then((x) => x.json());
    expect(await post(`/api/hermes/people/${p.id}`, { join: q.id, name: "Pat" }).then((x) => x.json())).toEqual({ ok: true });
    expect((await get("/api/hermes/state").then((x) => x.json())).people).toMatchObject([{ id: p.id, name: "Pat" }]);
    expect((await fetch(`${base}/api/hermes/people/${p.id}`, { method: "DELETE" })).status).toBe(200);
    const gone = await get(`/api/hermes/who?handle=${encodeURIComponent(STRANGER)}&chat=c1`).then((x) => x.json());
    expect(gone.known).toBe(false);
  });
  it("names the hash it keeps for a handle in who, the same one a request carries (C-745: the plugin matches by it)", async () => {
    const h = "+1 555 0144";
    const r = await post("/api/hermes/request", { handle: h, text: "hi" }).then((x) => x.json());
    const w = await get(`/api/hermes/who?handle=${encodeURIComponent(h)}&chat=c1`).then((x) => x.json());
    expect(w.hash).toBe(r.hash);
    expect(JSON.stringify(w)).not.toContain("5550144");
    await post("/api/hermes/decline", { hash: r.hash });     // leave the list as the next test expects it
  });
  it("declines a request, which blocks the handle", async () => {
    const h = "+1 555 0177";
    const r = await post("/api/hermes/request", { handle: h, text: "psst" }).then((x) => x.json());
    expect((await post("/api/hermes/decline", { hash: r.hash })).status).toBe(200);
    expect((await get("/api/hermes/state").then((x) => x.json())).requests).toHaveLength(0);
    expect((await post("/api/hermes/decline", {})).status).toBe(400);
  });
  it("saves a type, and refuses to delete the Owner or one in use", async () => {
    const t = { id: "guest", name: "Guest", tools: "chat", memory: "none", notifyNewDaemon: false, canSwitchDaemon: false, dailyLimit: 5, web: false, unknownReply: "silent" };
    expect((await post("/api/hermes/types", t)).status).toBe(200);
    expect((await post("/api/hermes/types", { ...t, id: "bad", tools: "root" })).status).toBe(400);
    expect((await post("/api/hermes/types", { ...t, id: "owner" })).status).toBe(409);
    expect((await fetch(`${base}/api/hermes/types/owner`, { method: "DELETE" })).status).toBe(409);
    await post("/api/hermes/people", { name: "Gus", type: "guest", hash: "a".repeat(16) });
    expect((await fetch(`${base}/api/hermes/types/guest`, { method: "DELETE" })).status).toBe(409);
    expect((await fetch(`${base}/api/hermes/types/friend`, { method: "DELETE" })).status).toBe(200);
  });
  it("sets a chat's form to RoverByte, null, or a daemon sent to the companion -- no other", async () => {
    expect((await post("/api/hermes/form", { chat: "c2", species: 4 })).status).toBe(409);      // in the party, not away
    expect((await post("/api/hermes/form", { chat: "c2", species: 1 })).status).toBe(200);      // away
    expect(await get("/api/hermes/who?handle=" + encodeURIComponent(OWNER) + "&chat=c2").then((r) => r.json())).toMatchObject({ form: 1 });
    expect(await post("/api/hermes/form", { chat: "c2", species: null }).then((r) => r.json())).toEqual({ form: ROVERBYTE });
    expect(await post("/api/hermes/form", { chat: "c2", species: ROVERBYTE }).then((r) => r.json())).toEqual({ form: ROVERBYTE });
    expect((await post("/api/hermes/form", { chat: "c2" })).status).toBe(400);
  });
  it("carries the commands, and sets who hears of new daemons", async () => {
    const state = await get("/api/hermes/state").then((x) => x.json());
    expect(state.commands.map((c: any) => c.id)).toEqual(["speak", "look", "sing", "which", "become", "back", "stopNew"]);
    expect((await post("/api/hermes/notify", { handle: "+1 555 0178", on: true })).status).toBe(404);
    expect((await post("/api/hermes/notify", { handle: "+1 555 0178" })).status).toBe(400);
    const r = await post("/api/hermes/request", { handle: "+1 555 0178", text: "hi" }).then((x) => x.json());
    await post("/api/hermes/people", { name: "Pal", type: "family", hash: r.hash });
    expect(await post("/api/hermes/notify", { handle: "+1 555 0178", on: false }).then((x) => x.json())).toEqual({ ok: true });
    const n = await get("/api/hermes/notify").then((x) => x.json());
    expect(n.people.find((p: any) => p.hashes.includes(r.hash))).toMatchObject({ on: false });
    expect(JSON.stringify(n)).not.toContain("5550178");
  });
  it("is closed through the relay, for every route", async () => {
    const relay = { "x-companion-relay": "anything" };
    for (const [m, p] of [["GET", "/api/hermes/who?handle=x&chat=y"], ["GET", "/api/hermes/state"], ["POST", "/api/hermes/request"],
      ["POST", "/api/hermes/people"], ["POST", "/api/hermes/people/x"], ["DELETE", "/api/hermes/people/x"], ["POST", "/api/hermes/decline"],
      ["POST", "/api/hermes/types"], ["DELETE", "/api/hermes/types/x"], ["POST", "/api/hermes/form"],
      ["GET", "/api/hermes/notify"], ["POST", "/api/hermes/notify"], ["GET", "/api/hermes/daemons"], ["GET", "/api/hermes/card?species=1"],
      ["GET", "/api/hermes/art?species=1"], ["POST", "/api/hermes/speak"], ["GET", "/api/hermes/song?species=1"]]) {
      const r = await fetch(base + p, { method: m, headers: { "content-type": "application/json", ...relay }, body: m === "POST" ? "{}" : undefined });
      expect(r.status, `${m} ${p}`).toBe(403);
    }
  });
  it("is closed through the relay even with its right secret and a paired phone's key (final review M11)", async () => {
    const { code } = await post("/api/pair/code", {}).then((r) => r.json());
    const { token } = await post("/api/pair", { code, name: "a phone" }).then((r) => r.json());
    const secret = (await get("/api/settings/relay").then((r) => r.json())).secret as string;
    const away = { authorization: `Bearer ${token}`, "x-companion-relay": secret };
    expect((await get("/api/mind/tasks", away)).status).toBe(200);          // the key and the secret are good ones
    expect((await get("/api/hermes/state", away)).status).toBe(403);
    expect((await get(`/api/hermes/who?handle=${encodeURIComponent(OWNER)}&chat=c1`, away)).status).toBe(403);
  });
});
