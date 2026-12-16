// C-795: CHAT's voice and song, by name -- POST /api/ai/speak and /api/sing/own with {personality} speak and sing as the
// daemon out of the game that is named, not as the one the asking device carries. A stand-in Tiiny (its chat, its voice and
// what each was asked) and a stand-in n8n that must never be asked; on a synthetic save, never the user's own.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import speciesJson from "../data/species.json" with { type: "json" };
import { buildSave } from "./build_save.js";

const PIP = 0xdeadbe10, TIDE = 0x00000b22, EMB = 77, PLAIN = 88;   // PLAIN has no nickname of its own: its species' name
const NAMES = speciesJson as unknown as Record<string, { name: string }>;   // PIP is carried (the first out); EMB is named; TIDE is at home
const dir = mkdtempSync(join(tmpdir(), "chatvoice-")), savePath = join(dir, "copy.sav");
const save = (o: { emb?: boolean } = {}) => writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7, slots: [{ counter: 1, party: [
  { personality: PIP, otId: 7, species: 1, nickname: "PIP", level: 5, away: true },
  { personality: TIDE, otId: 7, species: 4, nickname: "TIDE", level: 9 },
  { personality: EMB, otId: 7, species: 7, nickname: "EMBER", level: 40, exp: 64000, away: o.emb !== false },
  { personality: PLAIN, otId: 7, species: 7, nickname: NAMES["7"].name, level: 4, away: true }] }, { counter: 0, party: [] }] }));

let thinkMs = 0;
let tiinyDown = false;                 // its thinking alone
const spoken: { input: string; instructions?: string }[] = [], chatted: any[] = [];
const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(40), Buffer.from([1, 2, 3])]);
const listen = (s: Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    if (req.url === "/v1/audio/speech") { spoken.push(JSON.parse(b)); res.writeHead(200, { "content-type": "audio/wav" }); return void res.end(wav); }
    if (req.url?.endsWith("/chat/completions")) {
      if (tiinyDown) { res.writeHead(503); return void res.end("{}"); }
      chatted.push(JSON.parse(b)); res.writeHead(200, { "content-type": "application/json" });
      return void setTimeout(() => res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: Array(16).fill("la la la la la la la la").join("\n") } }] })), thinkMs);
    }
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ data: [{ id: "fake" }, { id: "fake-tts" }] }));
  });
});
const n8nAsked: string[] = [], n8n = createServer((req, res) => { n8nAsked.push(req.url ?? ""); res.end("{}"); });

const store = new Store(":memory:");
let server: Server, base = "";
beforeAll(async () => {
  process.env.CHAT_TEST_SECRET = "x";
  store.setSetting("ai.moduleLink", "off");
  save();
  const tiinyAt = await listen(tiiny);
  store.setSetting("tiiny.url", `${tiinyAt}/v1`);
  for (const k of ["model", "quick"]) store.setSetting(`tiiny.${k}`, "fake");
  store.setSetting("tiiny.tts", "fake-tts");
  server = makeServer({ ...DEFAULTS, database: join(dir, "c.db"), savePath, edition: "CONTEXT" as const,
                        talk: { url: `${await listen(n8n)}/webhook`, secretEnv: "CHAT_TEST_SECRET" } }, store);
  base = await listen(server);
});
afterAll(() => { for (const s of [server, tiiny, n8n]) s.close(); rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => {
  save(); spoken.length = chatted.length = n8nAsked.length = 0;
  store.setSetting("voice.recipe.1", "PIP-OWN-VOICE"); store.setSetting("voice.recipe.7", "EMBER-OWN-VOICE");
  store.db.exec("DELETE FROM interactions");
  store.db.exec("DELETE FROM settings WHERE key LIKE 'evolved.%' OR key LIKE 'voice.recipe.9'");
});
const post = async (p: string, b: unknown) => {
  const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  return { ...(await r.json()), status: r.status };
};
const later = async (id: string) => {
  for (let i = 0; i < 100; i++) { const g = await (await fetch(base + `/api/device/talk/${id}`)).json(); if (g.status === "done" || g.status === "failed") return g; await new Promise((k) => setTimeout(k, 20)); }
  throw new Error("never answered");
};

describe("its voice, by name (C-795)", () => {
  it("says the line in the named daemon's recipe, whole -- not the carried one's", async () => {
    const r = await post("/api/ai/speak", { text: "Hello from the ember.", personality: EMB });
    expect(r.status).toBe(200);
    expect(typeof r.audioBase64).toBe("string");
    expect(spoken).toHaveLength(1);
    expect(spoken[0].instructions).toContain("EMBER-OWN-VOICE");
    expect(spoken[0].instructions).not.toContain("PIP-OWN-VOICE");
  });
  it("wins over daemon, reader and voice", async () => {
    await post("/api/ai/speak", { text: "Who speaks.", personality: EMB, daemon: true, reader: true, voice: "player" });
    expect(spoken.at(-1)?.instructions).toContain("EMBER-OWN-VOICE");
  });
  it("asked without personality, the carried daemon's voice is as it was", async () => {
    await post("/api/ai/speak", { text: "Hello from the carried one.", daemon: true });
    expect(spoken.at(-1)?.instructions).toContain("PIP-OWN-VOICE");
    expect(spoken.at(-1)?.instructions).not.toContain("EMBER-OWN-VOICE");
  });
  it("streams in the named daemon's recipe", async () => {
    const r = await post("/api/ai/speak", { text: "One. Two, and then three.", personality: EMB, stream: true });
    expect(r.stream).toMatch(/^\/api\/ai\/voice\//);
    expect(spoken).toHaveLength(1);
    expect(spoken[0].instructions).toContain("EMBER-OWN-VOICE");
  });
  it("is shaded by its own feelings: a care given to another daemon does not reach it", async () => {
    for (let i = 0; i < 6; i++) store.logInteraction("feed", null, new Date(), PIP);   // PIP has been fed; EMBER has not
    await post("/api/ai/speak", { text: "A line.", personality: EMB });
    expect(spoken.at(-1)?.instructions).not.toContain("smiling as it speaks");
    await post("/api/ai/speak", { text: "A line.", personality: PIP });
    expect(spoken.at(-1)?.instructions).toContain("smiling as it speaks");
  });
  it("home ring: only the house's voices, never n8n", async () => {
    const r = await post("/api/ai/speak", { text: "Said at home.", personality: EMB, ring: "home" });
    expect(r.status).toBe(200);
    expect(spoken.at(-1)?.instructions).toContain("EMBER-OWN-VOICE");
    expect(n8nAsked).toEqual([]);
  });
  it("is 409 with code home for a daemon not out, also async and streamed -- and 400 for no number", async () => {
    for (const q of ["", "?async=1"]) for (const extra of [{}, { stream: true }, { ring: "home" }]) {
      const r = await post(`/api/ai/speak${q}`, { text: "Anyone?", personality: TIDE, ...extra });
      expect([r.status, r.code, typeof r.error]).toEqual([409, "home", "string"]);
    }
    expect((await post("/api/ai/speak", { text: "x", personality: 123456 })).status).toBe(409);
    for (const bad of ["pip", -1, 1.5, 2 ** 32, {}, true]) expect((await post("/api/ai/speak", { text: "x", personality: bad })).status).toBe(400);
    expect(spoken).toEqual([]);
    expect(n8nAsked).toEqual([]);
  });
  it("answers ?async=1 for the named one, in its voice", async () => {
    const r = await post("/api/ai/speak?async=1", { text: "Later.", personality: EMB });
    expect(r.status).toBe(202);
    expect((await later(r.id)).status).toBe("done");
    expect(spoken.at(-1)?.instructions).toContain("EMBER-OWN-VOICE");
  });
});

describe("what it has become, until SYNC writes it (C-795)", () => {
  const became = (p: number, from: number, to: number) => store.setSetting(`evolved.${p}`, JSON.stringify({ from, to, at: new Date().toISOString() }));
  it("speaks in the voice of the form it became, and shows it so in its chats", async () => {
    store.setSetting("voice.recipe.9", "BECAME-OWN-VOICE");
    became(EMB, 7, 9); became(PLAIN, 7, 9);
    await post("/api/ai/speak", { text: "I am more now.", personality: EMB });
    expect(spoken.at(-1)?.instructions).toContain("BECAME-OWN-VOICE");
    const { chats } = await (await fetch(base + "/api/chats")).json();
    expect(chats.find((x: any) => x.daemon === EMB)).toMatchObject({ species: 9, nickname: "EMBER" });   // a nickname is kept
    expect(chats.find((x: any) => x.daemon === PLAIN)).toMatchObject({ species: 9, nickname: NAMES["9"].name });   // none: its new name
    const page = await (await fetch(base + `/api/chat?daemon=${PLAIN}`)).json();
    expect(page).toMatchObject({ species: 9, nickname: NAMES["9"].name });
  });
  it("sings the song of the form it became", async () => {
    const before = await post("/api/sing/own", { about: "the sea", personality: EMB });
    became(EMB, 7, 9);
    const after = await post("/api/sing/own", { about: "the sea", personality: EMB });
    expect(after.status).toBe(200);
    expect(after.part).not.toEqual(before.part);
  });
});

describe("its own telling, by name (C-795)", () => {
  it("{own: true, personality} is that daemon's telling in its voice, never the carried one's", async () => {
    const r = await post("/api/ai/speak", { own: true, personality: EMB });
    expect(r.status).toBe(200);
    expect(spoken.at(-1)?.instructions).toContain("EMBER-OWN-VOICE");
    expect(spoken.at(-1)?.instructions).not.toContain("PIP-OWN-VOICE");
    expect((await post("/api/ai/speak", { own: true, personality: TIDE })).status).toBe(409);
  });
});

describe("its song, by name (C-795)", () => {
  it("sings the named daemon's own song and share, under its nickname -- not the carried one's", async () => {
    const mine = await post("/api/sing/own", { about: "the sea" });
    const his = await post("/api/sing/own", { about: "the sea", personality: EMB });
    expect(his.status).toBe(200);
    expect(mine.status).toBe(200);
    expect(his.part).not.toEqual(mine.part);
    expect(his.share).not.toBe(mine.share);
    expect(JSON.stringify(chatted.at(-1))).toContain("You are EMBER,");
    expect(JSON.stringify(chatted[0])).toContain("You are PIP,");
  });
  it("is 409 home for a daemon not out, 400 for no number, before any words are asked", async () => {
    const r = await post("/api/sing/own", { about: "the sea", personality: TIDE });
    expect([r.status, r.code]).toEqual([409, "home"]);
    expect((await post("/api/sing/own", { about: "the sea", personality: "pip" })).status).toBe(400);
    expect(chatted).toEqual([]);
  });
  // C-801: its words can take a minute, and the phone lets a request go at 45 seconds
  it("asked for later (?async=1) answers at once, and the song is fetched when it is written", async () => {
    thinkMs = 600;
    try {
      const began = Date.now(), r = await post("/api/sing/own?async=1", { about: "the sea", personality: EMB });
      expect(Date.now() - began).toBeLessThan(500);
      expect([r.status, typeof r.id]).toEqual([202, "string"]);
      let got: any;
      for (let i = 0; i < 50 && got?.status !== "done"; i++) {
        await new Promise((ok) => setTimeout(ok, 100));
        got = await (await fetch(`${base}/api/device/talk/${r.id}`)).json();
      }
      expect(got).toMatchObject({ status: "done", sung: null });
      expect(got.lines.length).toBeGreaterThan(0);
      expect(got.part.notes.length).toBeGreaterThan(0);
    } finally { thinkMs = 0; }
  });
  it("asked for later, what cannot be sung is still refused at once, and words that do not come leave its melody alone", async () => {
    const no = await post("/api/sing/own?async=1", { about: "the sea", personality: TIDE });
    expect([no.status, no.code]).toEqual([409, "home"]);
    tiinyDown = true;
    try {
      const r = await post("/api/sing/own?async=1", { about: "the sea", personality: EMB });
      let got: any;
      for (let i = 0; i < 50 && got?.status !== "done"; i++) {
        await new Promise((ok) => setTimeout(ok, 100));
        got = await (await fetch(`${base}/api/device/talk/${r.id}`)).json();
      }
      expect(got).toMatchObject({ status: "done", lines: [], sung: null });
      expect(got.part.notes.length).toBeGreaterThan(0);
    } finally { tiinyDown = false; }
  });
});

// the words a song is made from are the player's own, out of their chat: written at home, sung at home, said at home
describe("a song's words stay in the house (C-795)", () => {
  const farAsked: string[] = [], real = globalThis.fetch;
  const far = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c)).on("end", () => {
      if (/the sea|my secret/.test(b)) farAsked.push(b);                 // not its trial as it is given
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "far" }], choices: [{ message: { role: "assistant", content: Array(16).fill("far far far far far far far far").join("\n") } }] }));
    });
  });
  let id = "";
  beforeAll(async () => {
    const r = await post("/api/talk/settings", { endpoint: { name: "FAR", url: `${await listen(far)}/v1`, model: "far", world: true } });
    id = r.endpoints?.find((e: any) => e.name === "FAR")?.id;
    expect(id).toBeTruthy();
    globalThis.fetch = (async (u: any, o: any) => {                     // a singing door, or a Tiiny, given somewhere out in the world
      if (!String(u).includes(".example.com")) return real(u, o);
      farAsked.push(`${u} ${o?.body ?? ""}`);
      return new Response("{}", { status: 500 });
    }) as typeof fetch;
  });
  beforeEach(() => { farAsked.length = 0; tiinyDown = true; });
  afterAll(async () => { globalThis.fetch = real; tiinyDown = false; store.setSetting("sing.url", null); await post("/api/talk/settings", { forgetEndpoint: id }); far.close(); });

  it("with no ring given and no daemon named, the endpoint out in the world may write them, as before", async () => {
    expect((await post("/api/sing/own", { about: "the sea" })).status).toBe(200);
    expect(farAsked.length).toBeGreaterThan(0);
    farAsked.length = 0;
    expect((await post("/api/sing/words", { about: "the sea", lines: [8, 8] })).status).toBe(200);
    expect(farAsked.length).toBeGreaterThan(0);
  });
  it("CHAT's, a daemon named: it is never asked, whatever ring is said", async () => {
    for (const more of [{}, { ring: "home" }, { ring: "anywhere" }]) {
      expect((await post("/api/sing/own", { about: "my secret", personality: EMB, ...more })).status).toBe(503);
      expect(farAsked).toEqual([]);
    }
  });
  it("TALK's, only at home: it is never asked", async () => {
    expect((await post("/api/sing/own", { about: "my secret", ring: "home" })).status).toBe(503);
    expect(farAsked).toEqual([]);
  });
  it("nor are the words sent to a singing door out in the world; one at home, they are said to", async () => {
    tiinyDown = false;
    store.setSetting("sing.url", "https://sing.example.com");
    for (const b of [{ personality: EMB }, { ring: "home" }]) {
      const r = await post("/api/sing/own", { about: "my secret", ...b });
      expect([r.status, r.sung]).toEqual([200, null]);
    }
    await new Promise((k) => setTimeout(k, 50));
    expect(farAsked).toEqual([]);
    expect((await post("/api/sing/own", { about: "the sea" })).sung).not.toBeNull();   // anywhere: as before
    await new Promise((k) => setTimeout(k, 50));
    expect(farAsked.some((x) => x.includes("sing.example.com"))).toBe(true);
  });
  it("nor said, nor heard, by a Tiiny out in the world, only at home", async () => {
    const was = store.getSetting("tiiny.url")!;
    store.setSetting("tiiny.url", "https://tiiny.example.com/v1");
    try {
      for (const stream of [false, true]) await post("/api/ai/speak", { text: "my secret song", personality: EMB, ring: "home", stream });
      expect(farAsked).toEqual([]);
      expect(n8nAsked).toEqual([]);
      store.setSetting("tiiny.asr", "fake-asr");
      const hear = (more: object) => post("/api/ai/hear", { audioBase64: wav.toString("base64"), audioMime: "audio/wav", ...more });
      await hear({ ring: "home" });
      expect(farAsked).toEqual([]);
      await hear({});
      expect(farAsked.length).toBeGreaterThan(0);                       // anywhere: as before
    } finally { store.setSetting("tiiny.url", was); store.setSetting("tiiny.asr", null); }
  });
});

// C-801: away, the phone reaches the hub only through the relay, which carries JSON and no file
describe("its sung voice as the relay can carry it (C-801)", () => {
  const m4a = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from("ftypM4A "), Buffer.alloc(60, 7)]);
  const door = createServer((req, res) => {
    req.resume();
    if (req.url?.endsWith(".m4a")) return void res.end(m4a);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url?.endsWith("/make") ? { job: "j" } : { state: "done", seconds: 4 }));
  });
  afterAll(() => { store.setSetting("sing.url", null); door.close(); });
  it("GET /api/sung/<id>/voice is the file's own bytes, once it is sung", async () => {
    store.setSetting("sing.url", await listen(door));
    const r = await post("/api/sing/own", { about: "the sea", personality: EMB });
    expect(r.sung).toMatchObject({ state: "making" });
    const voice = `/api/sung/${r.sung.id}/voice`;
    expect(voice).toMatch(/^\/api\/[A-Za-z0-9\/_-]*$/);                // the only paths n8n's relay lets by
    expect((await fetch(base + voice)).status).toBe(404);
    await vi.waitFor(async () => expect((await fetch(base + voice)).status).toBe(200), { timeout: 15000, interval: 200 });
    const got = await (await fetch(base + voice)).json();
    expect(got.audioMime).toBe("audio/mp4");
    expect(Buffer.from(got.audioBase64, "base64").equals(m4a)).toBe(true);
    // ?personality= lists that daemon's own, carried or not; one at home is refused as CHAT's are
    expect(await (await fetch(`${base}/api/sung?personality=${EMB}`)).json()).toMatchObject({ species: 7, shiny: expect.any(Boolean) });
    expect((await fetch(`${base}/api/sung?personality=${TIDE}`)).status).toBe(409);
    expect(got.audioBase64).toMatch(/^AAAA.[GWm2]Z0eX/);             // voiceFile.ts names it .m4a by this
  }, 20000);
});
