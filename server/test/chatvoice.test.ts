// C-795: CHAT's voice and song, by name -- POST /api/ai/speak and /api/sing/own with {personality} speak and sing as the
// daemon out of the game that is named, not as the one the asking device carries. A stand-in Tiiny (its chat, its voice and
// what each was asked) and a stand-in n8n that must never be asked; on a synthetic save, never the user's own.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

const spoken: { input: string; instructions?: string }[] = [], chatted: any[] = [];
const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(40), Buffer.from([1, 2, 3])]);
const listen = (s: Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    if (req.url === "/v1/audio/speech") { spoken.push(JSON.parse(b)); res.writeHead(200, { "content-type": "audio/wav" }); return void res.end(wav); }
    if (req.url?.endsWith("/chat/completions")) {
      chatted.push(JSON.parse(b)); res.writeHead(200, { "content-type": "application/json" });
      return void res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: Array(16).fill("la la la la la la la la").join("\n") } }] }));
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
  server = makeServer({ ...DEFAULTS, database: ":memory:", savePath, edition: "CONTEXT" as const,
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
});
