// C-795: said aloud, kept the same. A turn spoken to a daemon is its CHAT's turn, once, whichever mind answered: on the hub
// (/api/ai/talk with a `turn`), and on the phone (app/platform/mesh.ts meshTalk and chatClient.ts aloud). A stand-in Tiiny, on a
// synthetic save, never the user's own.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { UNSAID } from "../src/answersafe.js";
import { assign, hostNone } from "../src/damagotchi/carry.js";
import { Devices } from "../src/devices/devices.js";
import { textsSaid } from "../src/psyche/memory.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Texts } from "../src/shared/texts.js";
import { buildSave } from "./build_save.js";

const PIP = 0xdeadbe10, EMB = 77, ME = "iphone-widget-a1b2c3";
const dir = mkdtempSync(join(tmpdir(), "chattalk-")), savePath = join(dir, "copy.sav");
const save = (out = true) => writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7, slots: [{ counter: 1, party: [
  { personality: PIP, otId: 7, species: 1, nickname: "PIP", level: 5, away: out },
  { personality: EMB, otId: 7, species: 7, nickname: "EMB", level: 3, away: out }] }, { counter: 0, party: [] }] }));
const listen = (s: Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));
let says: string | null = "hello from the lake", gate: Promise<void> | null = null;
const asked: any[] = [];
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", async () => {
    const chat = !!req.url?.endsWith("/chat/completions");
    if (chat) { asked.push(JSON.parse(b)); await gate; }
    res.writeHead(chat && says === null ? 503 : 200, { "content-type": "application/json" });
    res.end(JSON.stringify(chat ? { choices: [{ message: { role: "assistant", content: says } }] } : { data: [{ id: "fake" }] }));
  });
});
let n8nSays: string | null = null;                                  // asked when the Tiiny's words are no use
const n8n = createServer((_req, res) => { res.writeHead(n8nSays ? 200 : 503, { "content-type": "application/json" }); res.end(JSON.stringify(n8nSays ? { answer: n8nSays, provider: "local" } : { error: "down" })); });
const store = new Store(":memory:"), texts = new Texts(store);
let server: Server, base = "", key: Record<string, string> = {};
const post = async (p: string, b: unknown, h: Record<string, string> = {}) => {
  const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });
  return { ...(await r.json()), status: r.status };
};
const paired = async (o: object) => ({ authorization: `Bearer ${(await post("/api/pair", { code: (await post("/api/pair/code", {})).code, ...o })).token}` });
beforeAll(async () => {
  process.env.CHATTALK_SECRET = "x";
  store.setSetting("ai.moduleLink", "off");
  save();
  const at = await listen(tiiny);
  server = makeServer({ ...DEFAULTS, database: ":memory:", savePath, edition: "CONTEXT" as const, talk: { url: `${await listen(n8n)}/webhook`, secretEnv: "CHATTALK_SECRET" } }, store);
  base = await listen(server);
  store.setSetting("tiiny.url", `${at}/v1`); for (const k of ["model", "quick"]) store.setSetting(`tiiny.${k}`, "fake");
  store.setSetting("talk.provider", "tiiny");
  await post("/api/talk/settings", { provider: "tiiny" });
  key = await paired({ name: "a phone" });
});
afterAll(() => { server.close(); tiiny.close(); n8n.close(); rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => {
  save(); assign(store, ME, PIP); says = "hello from the lake"; n8nSays = null; gate = null; asked.length = 0;
  store.db.exec("DELETE FROM texts");
});
const talk = (b: object, h = key, q = "") => post(`/api/ai/talk?device=${ME}${q}`, { text: "what did you do today?", speak: false, ...b }, h);
const rows = () => store.db.prepare("SELECT daemon, said, answer, turn FROM texts ORDER BY id").all() as any[];

describe("a talk on the hub", () => {
  it("with a turn is one row, the carried daemon's, in its CHAT", async () => {
    const turn = randomUUID();
    expect(await talk({ turn: turn.toUpperCase() })).toMatchObject({ answer: "hello from the lake", keptFor: PIP });
    expect(rows()).toMatchObject([{ daemon: String(PIP), said: "what did you do today?", answer: "hello from the lake", turn }]);
    const c = await (await fetch(`${base}/api/chat?daemon=${PIP}`)).json();
    expect(c.turns).toMatchObject([{ turn, said: "what did you do today?" }]);
    assign(store, ME, EMB);
    await talk({ turn: randomUUID() });
    expect(rows().map((r) => r.daemon)).toEqual([String(PIP), String(EMB)]);
  });
  it("without one, none; with a bad one it still talks, and keeps none", async () => {
    for (const turn of [undefined, "x", 7, null, {}, ["a"]]) {
      const r = await talk({ turn });
      expect(r).toMatchObject({ status: 200, answer: "hello from the lake" });
      expect(r).not.toHaveProperty("keptFor");
    }
    expect(rows()).toEqual([]);
  });
  it("the guide and the books keep none", async () => {
    await talk({ turn: randomUUID(), guide: true });
    await talk({ turn: randomUUID(), book: "guide" });
    expect(rows()).toEqual([]);
  });
  it("only a phone's key: a board's, a body's, one a phone carries, and no key at all keep none", async () => {
    const board = { authorization: `Bearer ${new Devices(store).keyFor("t-watch-ultra-36f484")}` };
    const robot = await paired({ name: "Rex", only: "body", device: "pidog-a1b2c3" });
    for (const h of [board, robot, {} as Record<string, string>])
      expect((await talk({ turn: randomUUID() }, h)).answer).toBe("hello from the lake");
    await talk({ turn: randomUUID() }, key, "&via=phone");
    expect(rows()).toEqual([]);
  });
  it("no daemon out, or none in this phone: none, and it says so", async () => {
    hostNone(store, ME);
    expect(await talk({ turn: randomUUID() })).toMatchObject({ answer: "hello from the lake", keptFor: null });
    save(false);
    expect(await talk({ turn: randomUUID() })).toMatchObject({ keptFor: null });
    expect(rows()).toEqual([]);
  });
  it("no answer, none; an unfit one is a turn, the written line", async () => {
    says = null;
    await talk({ turn: randomUUID() });
    expect(rows()).toEqual([]);
    says = n8nSays = "oh shit";
    const r = await talk({ turn: randomUUID() });
    expect(r).toMatchObject({ answer: UNSAID, keptFor: PIP });
    expect(rows()).toMatchObject([{ answer: UNSAID }]);
  });
  it("by talk and by keep is one row, and whichever first", async () => {
    const turn = randomUUID();
    await talk({ turn });
    expect(await post("/api/chat/keep", { daemon: PIP, turn, said: "what did you do today?", answer: "the phone's", at: new Date().toISOString() }, key)).toMatchObject({ kept: false });
    expect(rows()).toMatchObject([{ answer: "hello from the lake" }]);
  });
  it("sent again while it is thought about, or after, it is thought once, held in mind once, and the night reads it once", async () => {
    const turn = randomUUID(), said = "remind me to call the lighthouse tomorrow";
    let go = () => {};
    gate = new Promise((r) => { go = r; });
    const both = [talk({ turn, text: said }), talk({ turn, text: said })];
    await vi.waitFor(() => expect(asked.length).toBe(1));
    await new Promise((r) => setTimeout(r, 50));
    go();
    expect((await Promise.all(both)).map((r) => r.answer)).toEqual(["hello from the lake", "hello from the lake"]);
    const rehearsed = () => store.workingMemory(PIP).held().filter((h) => h.words.includes("lighthouse"));
    const was = rehearsed();
    expect(was).toHaveLength(1);
    await talk({ turn, text: said });
    await post("/api/chat/keep", { daemon: PIP, turn, said, answer: "x", at: new Date().toISOString() }, key);
    expect(asked).toHaveLength(1);
    expect(rehearsed()).toEqual(was);                                // not rehearsed again either
    const day = texts.day(PIP, new Date(Date.now() - 86400_000));
    expect(day).toHaveLength(1);
    expect(textsSaid(day).match(/lighthouse/g)).toHaveLength(1);
  });
  it("is whose it was when it was said, though another is taken up while it thinks", async () => {
    let go = () => {};
    gate = new Promise((r) => { go = r; });
    const p = talk({ turn: randomUUID() });
    await vi.waitFor(() => expect(asked.length).toBe(1));
    assign(store, ME, EMB); go();
    expect((await p).keptFor).toBe(PIP);
  });
  it("later, as the app asks it", async () => {
    const { id } = await talk({ turn: randomUUID() }, key, "&async=1");
    await vi.waitFor(async () => expect(await (await fetch(`${base}/api/device/talk/${id}`)).json()).toMatchObject({ status: "done", keptFor: PIP }), 3000);
    expect(rows()).toHaveLength(1);
  });
  it("what is typed next is told of it, and the history sent with a talk is the only one", async () => {
    await talk({ turn: randomUUID(), text: "I saw a heron" });
    await post("/api/chat/say", { daemon: PIP, text: "what did I see?", turn: randomUUID() }, key);
    expect(asked.at(-1).messages.map((m: any) => m.content)).toContain("I saw a heron");
    await talk({ turn: randomUUID(), text: "and where?", history: [{ said: "typed", answer: "yes" }] });
    expect(asked.at(-1).messages.slice(1).map((m: any) => m.content)).toEqual(["typed", "yes", "and where?"]);
  });
});

// ---- the phone ----
const app = (f: string) => import(/* @vite-ignore */ new URL(`../../app/${f}`, import.meta.url).pathname) as Promise<any>;
const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 12, n)).toISOString();
const tick = () => new Promise((ok) => setTimeout(ok, 5));

describe("the phone's outbox", () => {
  const client = async (o: any = {}) => {
    const { makeChat } = await app("platform/chatClient.ts"), keeps: any[] = [], files: any = {};
    let n = 0;
    const deps = { onPhone: true, alone: () => false, offline: () => false, drop: vi.fn(), clear: () => {},
      labels: { load: () => [], write: () => {} }, disk: { load: () => ({}), write: (d: number, ts: any[]) => { files[d] = ts; } },
      live: async (p: string, b: any) => { if (p === "/api/chat/keep") { keeps.push(b); if (o.down) throw Object.assign(new Error("no"), { name: "Unreachable" }); } return {}; },
      carried: async () => { throw new Error("not asked"); }, carriedKept: async () => 7, keptPage: () => null, id: () => `id${++n}`, now: () => new Date(at(20)), ...o };
    return { chat: makeChat(deps), keeps, files, deps };
  };
  const mine = { said: "hi", answer: "yes", by: "this phone" };

  it("another mind's answer is owed to the hub, once", async () => {
    const c = await client(), a = await c.chat.aloud();
    expect(a.keep(mine)).toBe(true); await tick();
    expect(c.keeps).toEqual([{ daemon: 7, turn: a.turn, said: "hi", answer: "yes", at: at(20) }]);
    await c.chat.sendTurns();
    expect(c.keeps).toHaveLength(1);
  });
  it("what the hub kept is held as sent, under whose it says; what it would not keep is not kept", async () => {
    const c = await client();
    (await c.chat.aloud()).keep({ ...mine, kept: 9 }); await tick();
    expect(c.keeps).toEqual([]);
    expect(c.files[9]).toMatchObject([{ said: "hi", sent: expect.any(String) }]);
    expect((await c.chat.aloud()).keep({ ...mine, kept: null })).toBe(false); await tick();
    expect([c.keeps, c.files[7]]).toEqual([[], undefined]);
  });
  it("is whose it was when it was said, though another is carried when it goes", async () => {
    let carried = 7, down = true;
    const keeps: any[] = [];
    const c = await client({ carriedKept: async () => carried, live: async (_p: string, b: any) => { if (down) throw Object.assign(new Error("no"), { name: "Unreachable" }); keeps.push(b); return {}; } });
    const a = await c.chat.aloud();
    carried = 8;
    a.keep(mine); await tick();
    down = false; await c.chat.sendTurns();
    expect(keeps.map((k) => k.daemon)).toEqual([7]);
  });
  it("the hub's own word of who is carried, if it comes in time", async () => {
    const c = await client({ carried: async () => 8 }), a = await c.chat.aloud();
    await tick(); a.keep(mine); await tick();
    expect(c.keeps.map((k) => k.daemon)).toEqual([8]);
    const none = await client({ carried: async () => null }), b = await none.chat.aloud();
    await tick();
    expect(b.keep(mine)).toBe(false);
  });
  it("not known whose, alone, on the site, nothing heard, deleted meanwhile, or the household left: nothing", async () => {
    for (const o of [{ carriedKept: async () => null }, { alone: () => true }, { onPhone: false }]) {
      const c = await client(o), a = await c.chat.aloud();
      expect(a.lately(4, 100)).toBeNull();
      expect(a.keep(mine)).toBe(false); await tick();
      expect([c.keeps, c.files]).toEqual([[], {}]);
    }
    const c = await client();
    expect((await c.chat.aloud()).keep({ ...mine, said: " " })).toBe(false);
    const d = await c.chat.aloud(); await c.chat.forget(7);
    expect(d.keep(mine)).toBe(false);
    const l = await c.chat.aloud(); c.chat.leave();
    expect(l.keep(mine)).toBe(false);
    expect(c.keeps).toEqual([]);
  });
  it("is told what was said and typed, from what is here, and reads nothing", async () => {
    const page = { turns: [{ id: 1, turn: "t1", said: "typed", answer: "one", at: at(1) }, { id: 2, turn: null, said: "x".repeat(50), answer: "two", at: at(2) }] };
    const c = await client({ down: true, keptPage: (d: number) => (d === 7 ? page : null) });
    (await c.chat.aloud()).keep(mine);
    expect((await c.chat.aloud()).lately(2, 10)).toEqual([{ said: "x".repeat(10), answer: "two" }, { said: "hi", answer: "yes" }]);
  });
  it("what the hub has is not held for ever; what it is owed is", async () => {
    const { Turns } = await app("state/chatTurns.ts");
    const t = new Turns({ load: () => ({}), write: () => {} });
    t.hold(7, { turn: "owed", said: "a", answer: "b", at: at(0) });
    for (let i = 0; i < 100; i++) t.hold(7, { turn: `s${i}`, said: "a", answer: "b", at: new Date(Date.UTC(2026, 11, 9) + i).toISOString() }, at(1));
    expect(t.of(7).length).toBe(41);
    expect([t.of(7)[0].turn, t.of(7).at(-1).turn]).toEqual(["owed", "s99"]);
  });
});

// ---- meshTalk, its minds and ears stood in for ----
const M = vi.hoisted(() => ({ ring: "anywhere", sent: [] as any[], ears: [] as string[], hub: (async () => ({})) as (p: string, b: any) => Promise<any>,
  up: true, thinks: true, deaf: false, only: null as null | (() => Promise<string>), thought: [] as any[], think: async (): Promise<string> => "from the phone" }));
vi.mock("../../app/node_modules/expo-secure-store", () => ({ AFTER_FIRST_UNLOCK: 0, getItemAsync: async (k: string) => (k.startsWith("mind.ring") ? M.ring : null),
  setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
vi.mock("../../app/platform/net", () => ({ ALONE: false, OFFLINE: null, ON_PHONE: true, homeBase: () => "", authHeader: () => ({}), api: async () => ({}),
  apiLive: async (p: string) => { if (p === "/api/talk/settings" && !M.up) throw new Error("away"); return {}; },
  apiLater: async (p: string, b: any) => { M.sent.push([p, b]); return p === "/api/ai/speak" ? {} : M.hub(p, b); } }));
vi.mock("../../app/platform/mind", () => ({ canHear: () => !M.deaf, canThink: async () => ({ mind: M.thinks }), mindHere: () => true, sayHere: () => {}, selfText: async () => "self",
  hearHere: async () => { M.ears.push("apple"); return "by apple"; }, hearOnlyHere: () => M.only,
  thinkHere: async (_s: string, h: any[], said: string) => { M.thought.push({ h, said }); return M.think(); } }));
vi.mock("../../app/platform/endpoint", () => ({ endpoint: async () => null, endpointThink: async () => "", staysHome: () => false }));
vi.mock("../../app/node_modules/expo-audio", () => ({}));
vi.mock("../../app/platform/voiceFile", () => ({}));
vi.mock("../../app/sound/ownSong", () => ({ ownSongUri: () => null }));
vi.mock("../../app/state/places", () => ({}));
vi.mock("../../app/state/siteOpen", () => ({}));
vi.mock("../../app/state/me", () => ({ deviceName: () => "", whoAmI: async () => "" }));
vi.mock("../../app/platform/lend", () => ({ lendOf: async () => "charging" }));

describe("meshTalk", () => {
  const begun: any[] = [];
  let mesh: any, kept: any[], past: any[] | null;
  beforeEach(async () => {
    vi.resetModules();
    Object.assign(M, { ring: "anywhere", up: true, thinks: true, deaf: false, only: null, hub: async () => ({ answer: "from the hub", provider: "tiiny:x", keptFor: 7 }), think: async () => "from the phone" });
    M.sent.length = M.ears.length = M.thought.length = begun.length = 0; kept = []; past = null;
    mesh = await app("platform/mesh.ts");
    mesh.onTalk(async () => { begun.push(1); return { turn: "T", lately: () => past, keep: (r: any) => { kept.push(r); return true; } }; });
  });
  const asked = () => M.sent.filter(([p]) => p === "/api/ai/talk").map(([, b]) => b);
  const rec = { recording: "file", audioBase64: async () => "AUDIO" };

  it("sends its turn to the hub, and keeps what the hub said", async () => {
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "hi" });
    expect(asked()).toMatchObject([{ turn: "T", text: "hi" }]);
    expect(kept).toMatchObject([{ said: "hi", answer: "from the hub", kept: 7, hub: true }]);
  });
  it("what the hub heard is what was said", async () => {
    M.deaf = true; M.hub = async () => ({ answer: "yes", heard: "by the hub", keptFor: 7 });
    await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec });
    expect(asked()).toMatchObject([{ audioBase64: "AUDIO", turn: "T" }]);
    expect(kept).toMatchObject([{ said: "by the hub" }]);
  });
  it("another mind's answer is kept as its own", async () => {
    M.up = false;
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "hi" });
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ said: "hi", answer: "from the phone", by: "this phone" });
    expect([kept[0].kept, !!kept[0].hub]).toEqual([undefined, false]);
  });
  it("only this phone: the hub is sent nothing said, and the turn is kept", async () => {
    M.ring = "phone";
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "hi" });
    expect(asked()).toEqual([]);
    expect(kept).toMatchObject([{ by: "this phone" }]);
  });
  it("the guide begins no turn, and a failure keeps none", async () => {
    await mesh.meshTalk({ kind: "guide", name: "G", text: "hi" });
    expect([begun, kept]).toEqual([[], []]);
    expect(asked()[0]).not.toHaveProperty("turn");
    M.thinks = false; M.hub = async () => ({ error: "nothing thinks" });
    await expect(mesh.meshTalk({ kind: "talk", name: "PIP", text: "hi" })).rejects.toThrow();
    expect(kept).toEqual([]);
  });
  it("every mind is told the conversation; not known, this session's", async () => {
    past = [{ said: "typed", answer: "one" }];
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "hi" });
    expect(asked()[0].history).toEqual(past);
    M.ring = "phone";
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "hi" });
    expect(M.thought.at(-1).h).toEqual(past);
    mesh.onTalk(async () => { throw new Error("broken"); });          // a talk is never lost to its keeping
    M.ring = "anywhere";
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "one" });
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "two" });
    expect(asked().at(-1).history).toEqual([{ said: "one", answer: "from the hub" }]);
  });
  it("only this phone: heard here or refused, and never sent", async () => {
    M.ring = "phone"; M.only = async () => "by here";
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).heard).toBe("by here");
    for (const only of [null, async () => { throw new Error("cannot"); }]) {
      M.only = only;
      await expect(mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).rejects.toThrow(/ONLY THIS PHONE/);
    }
    expect([M.ears, M.sent]).toEqual([[], []]);
  });
  it("only at home: heard here, else by the hub, told the ring; never by Apple", async () => {
    M.ring = "home"; M.only = async () => "by here";
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).heard).toBe("by here");
    M.only = null; M.sent.length = 0;
    M.hub = async (p) => (p === "/api/ai/hear" ? { heard: "by the hub" } : { answer: "yes", keptFor: 7 });
    const r = await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec });
    expect([r.heard, r.trail.heard]).toEqual(["by the hub", "by the hub"]);
    expect(M.sent[0]).toEqual(["/api/ai/hear", { audioBase64: "AUDIO", audioMime: "audio/mp4", ring: "home" }]);
    expect(asked()).toMatchObject([{ text: "by the hub", ring: "home" }]);
    expect(asked()[0]).not.toHaveProperty("audioBase64");
    M.hub = async () => ({ error: "Nothing was heard." });
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).error).toMatch(/Nothing was heard/);
    expect(M.ears).toEqual([]);
  });
  it("its own song about something is refused under only this phone, and nothing is sent", async () => {
    const { run } = await app("platform/commandsRun.ts"), sing = () => run({ kind: "singOwnAbout", rest: "my secret" }, { name: "PIP", setTab: () => {}, close: () => {} });
    M.ring = "phone";
    expect((await sing()).line).toMatch(/ONLY THIS PHONE/);
    expect(M.sent).toEqual([]);
    M.ring = "home"; M.hub = async () => { throw new Error("asked"); };
    await expect(sing()).rejects.toThrow("asked");
    expect(M.sent).toMatchObject([["/api/sing/own", { about: "my secret", ring: "home" }]]);
  });
  it("anywhere: heard as it was", async () => {
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).heard).toBe("by apple");
  });
});
