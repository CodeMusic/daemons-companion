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
import { Chats, Once } from "../src/damagotchi/chat.js";
import { assign, hostNone } from "../src/damagotchi/carry.js";
import { Devices } from "../src/devices/devices.js";
import { House } from "../src/machine/house.js";
import { preferTiiny } from "../src/machine/tiinyfirst.js";
import { wavOf } from "../src/machine/voice.js";
import { textsSaid } from "../src/psyche/memory.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Texts } from "../src/shared/texts.js";
import { buildSave } from "./build_save.js";
import { fakeModule } from "./fake_module.js";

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
const n8nAsked: string[] = [];
const n8n = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    if (req.url?.includes("daemon/talk")) n8nAsked.push(b);
    res.writeHead(n8nSays ? 200 : 503, { "content-type": "application/json" }); res.end(JSON.stringify(n8nSays ? { answer: n8nSays, provider: "openrouter" } : { error: "down" }));
  });
});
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
  save(); assign(store, ME, PIP); says = "hello from the lake"; n8nSays = null; gate = null; asked.length = n8nAsked.length = 0; model("fake"); store.setSetting("tiiny.asr", "");
  store.db.exec("DELETE FROM texts"); store.setSetting("chat.forgot", null);
});
const model = (m: string) => { for (const k of ["model", "quick"]) store.setSetting(`tiiny.${k}`, m); };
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
  it("what is typed next is told of it", async () => {
    await talk({ turn: randomUUID(), text: "I saw a heron" });
    await post("/api/chat/say", { daemon: PIP, text: "what did I see?", turn: randomUUID() }, key);
    expect(asked.at(-1).messages.map((m: any) => m.content)).toContain("I saw a heron");
  });

  // what was typed in CHAT: only ever to a mind that stays home, whatever the ring
  const typed = async () => {
    await post("/api/chat/say", { daemon: PIP, text: "a typed secret", turn: randomUUID() }, key);
    asked.length = 0;
  };
  const told = () => asked.at(-1).messages.slice(1).map((m: any) => m.content);
  const sent = [{ said: "spoken", answer: "aye" }];
  for (const ring of [undefined, "anywhere", "home"])
    it(`ring ${ring ?? "not said"}: the Tiiny at home is told what was typed, in place of what was sent; a cloud behind n8n is told only that`, async () => {
      await typed();
      await talk({ turn: randomUUID(), text: "what did I say?", history: sent, ring });
      expect(told()).toEqual(["a typed secret", "hello from the lake", "what did I say?"]);
      says = null; n8nSays = "from a cloud";                          // the Tiiny fails: n8n
      expect((await talk({ turn: randomUUID(), text: "and now?", history: sent, ring })).answer).toBe("from a cloud");
      expect(n8nAsked).toHaveLength(1);
      expect(n8nAsked[0]).not.toContain("typed secret");
      expect(JSON.parse(n8nAsked[0]).history).toEqual(sent);
    });
  it("a Tiiny whose thinker goes out is told only what was sent, at any ring that lets it think", async () => {
    await typed(); model("seer-talk");
    await talk({ turn: randomUUID(), text: "what did I say?", history: sent, ring: "anywhere" });
    expect(asked.at(-1).model).toBe("seer-talk");
    expect(told()).toEqual(["spoken", "aye", "what did I say?"]);
  });
  it("n8n chosen is told only what was sent, and with none sent, what was spoken", async () => {
    await typed(); n8nSays = "from a cloud"; store.setSetting("talk.provider", "openrouter");
    try { await talk({ turn: randomUUID(), text: "one", history: sent }); await talk({ turn: randomUUID(), text: "two" }); } finally { store.setSetting("talk.provider", "tiiny"); }
    expect(n8nAsked).toHaveLength(2);
    expect(n8nAsked.join()).not.toContain("typed secret");
    expect(JSON.parse(n8nAsked[0]).history).toEqual(sent);
  });
  it("the lock screen, which sends none, is told it too, each turn once", async () => {
    await typed();
    await talk({ turn: randomUUID(), text: "spoken now" });
    await talk({ turn: randomUUID(), text: "and then?", history: [{ said: "spoken now", answer: "hello from the lake" }] });
    expect(told()).toEqual(["a typed secret", "hello from the lake", "spoken now", "hello from the lake", "and then?"]);
  });
  it("a turn the phone had already kept is not told as its own past", async () => {
    const turn = randomUUID();
    await typed();
    await post("/api/chat/keep", { daemon: PIP, turn, said: "asked once", answer: "by the phone", at: new Date().toISOString() }, key);
    await talk({ turn, text: "asked once" });
    expect(told()).toEqual(["a typed secret", "hello from the lake", "asked once"]);
  });
  describe("a conversation deleted", () => {
    const del = (h: Record<string, string> = key) => post(`/api/chat/forget?device=${ME}`, { daemon: PIP }, h);
    for (const [by, h] of [["this phone", () => key], ["the site", () => ({})]] as const)
      it(`by ${by} is told again to no mind: not the Tiiny, not n8n`, async () => {
        await talk({ turn: randomUUID(), text: "a spoken secret" });
        if (by === "this phone") await del(h()); else await post("/api/chat/forget", { daemon: PIP }, h());
        await talk({ turn: randomUUID(), text: "after" });
        expect(told()).toEqual(["after"]);
        await talk({ turn: randomUUID(), text: "a spoken secret" });
        if (by === "this phone") await del(h()); else await post("/api/chat/forget", { daemon: PIP }, h());
        says = null; n8nSays = "from a cloud";
        await talk({ turn: randomUUID(), text: "after" });
        expect(n8nAsked).toHaveLength(1);
        expect(n8nAsked[0]).not.toContain("secret");
        expect(JSON.parse(n8nAsked[0]).history).toEqual([]);
      });
    it("from the site, after the phone it was said to took up another: told to no mind", async () => {
      await talk({ turn: randomUUID(), text: "a spoken secret" });
      assign(store, ME, EMB);
      await post("/api/chat/forget", { daemon: PIP });
      n8nSays = "from a cloud";
      await talk({ turn: randomUUID(), text: "after" });
      says = null;
      await talk({ turn: randomUUID(), text: "and after" });
      await talk({ text: "and with no turn" });
      expect([n8nAsked.length >= 2, JSON.stringify([asked, n8nAsked]).includes("after")]).toEqual([true, true]);
      expect(JSON.stringify([asked.slice(1), n8nAsked])).not.toContain("secret");
    });
    it("a talk sent from before it, by a phone that has not heard, is told to no mind; from after, it is", async () => {
      const history = [{ said: "a spoken secret", answer: "aye" }], none = async (b: object) => {
        asked.length = n8nAsked.length = 0; says = "x"; n8nSays = "from a cloud"; model("seer-talk");       // a Tiiny told only what is sent
        await talk({ turn: randomUUID(), text: "hi", history, ring: "anywhere", ...b });
        says = null;
        await talk({ turn: randomUUID(), text: "hi", history, ring: "anywhere", ...b });
        expect([asked.length > 1, n8nAsked.length]).toEqual([true, 1]);
        return !JSON.stringify([asked, n8nAsked]).includes("secret");
      };
      const heard = async () => (await (await fetch(`${base}/api/mind`)).json()).forgets;
      expect([await heard(), await none({}), await none({ forgets: 0 })]).toEqual([0, false, false]);
      expect((await post("/api/chat/forget", { daemon: PIP })).forgets).toBe(1);                              // the site
      expect([await heard(), await none({}), await none({ forgets: 0 }), await none({ forgets: 1 })]).toEqual([1, true, true, false]);
      expect((await talk({ turn: randomUUID() })).forgets).toBe(1);
      expect(await talk({})).not.toHaveProperty("forgets");
      const again = makeServer({ ...DEFAULTS, database: ":memory:", savePath, edition: "CONTEXT" as const }, store), was = base;
      try { base = await listen(again); expect(await heard()).toBe(1); } finally { base = was; again.close(); }
    });
    it("while a talk with no turn is thought about: that talk is not told again", async () => {
      let go = () => {};
      gate = new Promise((r) => { go = r; });
      const p = talk({ text: "a secret" });
      await vi.waitFor(() => expect(asked.length).toBe(1));
      await del(); go(); await p; gate = null;
      await talk({ text: "after" });
      expect(told()).toEqual(["after"]);
    });
    it("is counted where it is kept, so a hub begun again counts on", () => {
      const s: Record<string, string | null> = {}, c = () => new Chats(new Texts(new Store(":memory:")), (k) => s[k] ?? null, (k, v) => { s[k] = v; });
      c().forget(7); c().forget(8);
      expect(c().deleted()).toBe(2);
    });
    it("while a turn of it is thought about, that turn is not written back, spoken or typed", async () => {
      for (const ask of [() => talk({ turn: randomUUID(), text: "remind me about the secret tomorrow" }), () => post("/api/chat/say", { daemon: PIP, text: "remind me of the secret later", turn: randomUUID() }, key)]) {
        let go = () => {};
        gate = new Promise((r) => { go = r; }); asked.length = 0;
        const p = ask();
        await vi.waitFor(() => expect(asked.length).toBe(1));
        await del(); go();
        const r = await p;
        expect(r.answer).toBe("hello from the lake");
        if ("keptFor" in r) expect(r.keptFor).toBeNull();
        gate = null;
        expect(rows()).toEqual([]);
      }
      expect(store.workingMemory(PIP).held().filter((x) => x.words.includes("secret"))).toEqual([]);
      await talk({ turn: randomUUID(), text: "after" });
      expect(told()).toEqual(["after"]);
      expect(rows()).toHaveLength(1);
    });
  });
  it("a daemon newly carried is not told the last one's talk", async () => {
    await talk({ turn: randomUUID(), text: "for PIP" });
    assign(store, ME, EMB);
    await talk({ turn: randomUUID(), text: "for EMB", history: sent });
    expect(told()).toEqual(["for EMB"]);
  });
  it("a turn kept from the phone is held in mind if it was said today, once, and not again by a talk of it", async () => {
    const keep = (said: string, at: string, turn: string = randomUUID()) => post("/api/chat/keep", { daemon: PIP, turn, said, answer: "ok", at }, key);
    const now = new Date(), mind = (w: string) => store.workingMemory(PIP).held().filter((h) => h.words.includes(w));
    const turn = randomUUID(), said = "remind me to oil the gate tomorrow";
    await keep(said, now.toISOString(), turn);
    const was = mind("oil the gate");
    expect(was).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 5));
    await keep(said, now.toISOString(), turn);
    await talk({ turn, text: said });
    expect(mind("oil the gate")).toEqual(was);
    await keep("remind me to paint the fence tomorrow", new Date(now.getTime() - 2 * 86400_000).toISOString());
    await keep("remind me to sweep the yard tomorrow", new Date(now.getTime() - 60 * 86400_000).toISOString());
    expect([mind("fence"), mind("yard")]).toEqual([[], []]);
  });
  it("without a turn, or by a board, no CHAT is told", async () => {
    await typed();
    await talk({ text: "hi", history: sent });
    expect(told()).toEqual(["spoken", "aye", "hi"]);
    await talk({ turn: randomUUID(), text: "hi", history: sent }, { authorization: `Bearer ${new Devices(store).keyFor("t-watch-ultra-36f484")}` });
    expect(told()).toEqual(["spoken", "aye", "hi"]);
  });
  it("the House's boards are told it only where the House may not go out", async () => {
    const was: any[] = [], board = fakeModule({ asked: was }), url = await listen(board);
    await typed(); says = null; store.setSetting("ai.modules", JSON.stringify([{ url, name: "b" }]));
    try {
      for (const ring of ["home", "anywhere"]) await talk({ turn: randomUUID(), text: `asked ${ring}`, history: sent, ring });
      const [home, any] = ["asked home", "asked anywhere"].map((x) => JSON.stringify(was.find((m) => JSON.stringify(m).includes(x))));
      expect(home).toContain("a typed secret");
      expect(any).not.toContain("a typed secret");
      expect(any).toContain("spoken");
    } finally { store.setSetting("ai.modules", "[]"); board.close(); }
  });
  it("a recording kept home is never heard by a Tiiny out in the world", async () => {
    const real = fetch, far: string[] = [], was = store.getSetting("tiiny.url");
    vi.stubGlobal("fetch", async (u: any, o: any) => {
      if (!String(u).includes(".example.com")) return real(u, o);
      far.push(String(u));
      return new Response(JSON.stringify(String(u).endsWith("transcriptions") ? { text: "heard" } : { choices: [{ message: { content: "yes" } }], data: [{ id: "fake" }] }), { headers: { "content-type": "application/json" } });
    });
    try {
      store.setSetting("tiiny.url", "https://tiiny.example.com/v1"); store.setSetting("tiiny.asr", "ear");
      const audio = { text: undefined, audioBase64: wavOf(Buffer.alloc(32000)).toString("base64"), audioMime: "audio/wav" };
      await talk({ ...audio, ring: "home" });
      expect(far.filter((u) => /transcriptions|completions/.test(u))).toEqual([]);
      await talk({ ...audio, ring: "anywhere" });                    // and where it may, it does
      expect(far.some((u) => u.endsWith("transcriptions"))).toBe(true);
    } finally { vi.unstubAllGlobals(); store.setSetting("tiiny.url", was); }
  });
});

// where the House itself is asked to talk (the Tiiny failed first, or a board is chosen)
it("the House keeps a home recording, and the words of an answer to it, from a Tiiny out in the world", async () => {
  const far: string[] = [];
  vi.stubGlobal("fetch", async (u: any) => { far.push(String(u)); return new Response(JSON.stringify({ text: "heard", choices: [{ message: { content: "yes" } }] }), { headers: { "content-type": "application/json" } }); });
  try {
    const h = new House(() => []), ep = { e: { id: "1", name: "Home", url: "http://10.0.0.9/v1", key: "", model: "m" }, model: "m", home: true } as any;
    h.transcribe = async () => "by a board"; h.voice = async () => null;
    h.talk = async () => ({ answer: "a board's", heard: null, audio: null, provider: "module:x", firstMs: 1 });
    const t = preferTiiny(h, () => ({ at: { url: "https://tiiny.example.com/v1", key: "", model: "m", quick: "", tts: "voice", asr: "ear", voice: "" }, model: "m" }), undefined, () => [ep]);
    const ask = { wav: new Uint8Array(100), history: [], daemon: { nickname: "PIP" }, speak: true };
    expect(await t.talk({ ...ask, home: true })).toMatchObject({ heard: "by a board", provider: "endpoint:Home:m" });
    expect(far.filter((u) => u.includes("example.com"))).toEqual([]);
    expect((await t.talk(ask)).heard).toBe("heard");
  } finally { vi.unstubAllGlobals(); }
});

describe("Once", () => {
  it("shares what is being done and a few good answers; what was no good is done again", async () => {
    const o = new Once<any>((r) => !!r.answer, 60_000, 2);
    let n = 0;
    const go = (k: string, r: any = { answer: "a" }) => o.do(k, async () => { n++; await tick(); if (r instanceof Error) throw r; return r; });
    await Promise.all([go("x"), go("x")]); await go("x");
    expect(n).toBe(1);
    for (const bad of [{}, { error: "no" }, new Error("no")]) { n = 0; await go("y", bad).catch(() => {}); await tick(); await go("y", bad).catch(() => {}); expect(n).toBe(2); }
    await go("p"); await go("q"); n = 0;
    await go("q"); expect(n).toBe(0);
    await go("x"); expect(n).toBe(1);                                 // two kept, the oldest let go
  });
  it("one let go early, and done again, is kept its whole time", async () => {
    vi.useFakeTimers();
    try {
      const o = new Once<any>(() => true, 1000, 1);
      let n = 0;
      const go = async (k: string) => { await o.do(k, async () => ++n); await vi.advanceTimersByTimeAsync(0); };
      await go("x"); await vi.advanceTimersByTimeAsync(600);
      await go("y"); await go("x");                                   // x let go for y, and done again
      await vi.advanceTimersByTimeAsync(600);
      n = 0; await go("x"); expect(n).toBe(0);
      await vi.advanceTimersByTimeAsync(600);
      await go("x"); expect(n).toBe(1);
    } finally { vi.useRealTimers(); }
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
  it("says which turns the hub has not had", async () => {
    const c = await client({ down: true });
    expect(c.chat.owed()).toEqual([]);
    const a = await c.chat.aloud(); a.keep(mine);
    (await c.chat.aloud()).keep({ ...mine, kept: 9 }); await tick();
    expect(c.chat.owed()).toEqual([a.turn]);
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
  it("whom it was said to is settled as it is said, if it is known then; only if not, the hub is asked", async () => {
    for (const [known, want] of [[7, [7]], [null, []], [undefined, [8]]]) {
      const c = await client({ carriedKept: async () => known, carried: async () => 8 }), a = await c.chat.aloud();
      await tick(); a.keep(mine); await tick();
      expect(c.keeps.map((k) => k.daemon)).toEqual(want);
    }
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
  it("what an older hub never takes is held up to a bound, the oldest let go", async () => {
    const { Turns } = await app("state/chatTurns.ts");
    let wrote = 0;
    const t = new Turns({ load: () => ({}), write: () => { wrote++; } });
    for (let i = 0; i < 230; i++) t.hold(7, { turn: `o${i}`, said: "a", answer: "b", at: new Date(Date.UTC(2026, 11, 9) + i).toISOString() });
    expect([t.of(7).length, t.of(7)[0].turn, wrote]).toEqual([200, "o30", 230]);
  });
  it("is written one copy at a time, and a write cut short leaves the one before it", async () => {
    const { twoCopies } = await app("state/chatTurns.ts"), files: Record<string, string> = {};
    let cut = false, wrote = 0;
    const io = { read: (f: string) => files[f] ?? null, write: (f: string, s: string) => { wrote++; files[f] = cut ? s.slice(0, 4) : s; }, remove: (f: string) => { delete files[f]; } };
    const t = twoCopies(io);
    t.write("7", [1]); t.write("7", [1, 2]);
    expect([wrote, t.read("7")]).toEqual([2, [1, 2]]);
    cut = true; twoCopies(io).write("7", [1, 2, 3]); cut = false;      // a new run of the app, and a write cut short
    expect(twoCopies(io).read("7")).toEqual([1, 2]);
    twoCopies(io).write("7", [9]);
    expect(twoCopies(io).read("7")).toEqual([9]);
    t.write("7", null);
    expect([files, t.read("7")]).toEqual([{}, null]);
  });
  it("is gone wherever a removal is cut short, once it began", async () => {
    const { twoCopies } = await app("state/chatTurns.ts");
    for (const writes of [1, 2, 3]) for (const at of [0, 1]) {
      const files: Record<string, string> = {};
      let removed = 0, dying = false;
      const io = { read: (f: string) => files[f] ?? null, write: (f: string, s: string) => { files[f] = s; }, remove: (f: string) => { if (dying && removed++ === at) throw new Error("killed"); delete files[f]; } };
      for (let i = 1; i <= writes; i++) twoCopies(io).write("7", [i]);
      dying = true; expect(() => twoCopies(io).write("7", null)).toThrow("killed"); dying = false;
      expect(twoCopies(io).read("7")).toBeNull();
      twoCopies(io).write("7", [9]); expect(twoCopies(io).read("7")).toEqual([9]);
    }
  });
  it("told of a deletion elsewhere, lets go what the hub had, here and as it was read; never what it is owed", async () => {
    let wrote = 2;
    const c = await client({ down: true, forgets: { load: () => wrote, write: (n: number) => { wrote = n; } } });
    (await c.chat.aloud()).keep({ ...mine, kept: 7 }); (await c.chat.aloud()).keep({ ...mine, said: "owed" }); await tick();
    const a = await c.chat.aloud();
    for (const n of [2, undefined, null, "3", NaN, -1]) expect(c.chat.hear(n)).toBe(false);
    expect([c.files[7].length, c.deps.drop.mock.calls.length]).toEqual([2, 0]);
    expect(c.chat.hear(3)).toBe(true);
    expect([c.files[7].map((t: any) => t.said), wrote, c.chat.deleted()]).toEqual([["owed"], 3, 3]);
    const [gone] = c.deps.drop.mock.calls[0];
    expect(["/api/chats", "/api/chat?daemon=7", "/api/chat?daemon=9&before=4", "/api/devices"].map(gone)).toEqual([true, true, true, false]);
    expect(a.keep(mine)).toBe(true);                                  // said as it was heard of: the phone's own is still kept
  });
  it("its own deletion is not news to it, and one by another meanwhile is", async () => {
    for (const [n, drops] of [[1, 1], [2, 2], [undefined, 1]]) {
      const c = await client({ live: async () => ({ forgets: n }) });
      await c.chat.forget(7);
      expect([c.deps.drop.mock.calls.length, c.chat.hear(n)]).toEqual([drops, false]);
    }
  });
  it("a household left is forgotten the count of", async () => {
    const c = await client(); c.chat.hear(4); c.chat.leave();
    expect(c.chat.deleted()).toBe(0);
  });
});

// ---- meshTalk, its minds and ears stood in for ----
const M = vi.hoisted(() => ({ ring: "anywhere", sent: [] as any[], ears: [] as string[], hub: (async () => ({})) as (p: string, b: any) => Promise<any>,
  far: (async () => "from the endpoint") as () => Promise<string>, speak: (async () => ({})) as () => Promise<any>, mind: (async () => ({})) as () => Promise<any>, up: true, thinks: true, deaf: false, words: "by apple", end: null as any, ended: [] as any[], only: null as null | (() => Promise<string>), thought: [] as any[], think: async (): Promise<string> => "from the phone" }));
vi.mock("../../app/node_modules/expo-secure-store", () => ({ AFTER_FIRST_UNLOCK: 0, getItemAsync: async (k: string) => (k.startsWith("mind.ring") ? M.ring : null),
  setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
vi.mock("../../app/platform/net", () => ({ ALONE: false, OFFLINE: null, ON_PHONE: true, homeBase: () => "", authHeader: () => ({}), api: async () => ({}),
  apiLive: async (p: string) => { if (p === "/api/mind") return M.mind(); if (p === "/api/talk/settings" && !M.up) throw new Error("away"); return {}; },
  apiLater: async (p: string, b: any) => { M.sent.push([p, b]); return p === "/api/ai/speak" ? M.speak() : M.hub(p, b); } }));
vi.mock("../../app/platform/mind", () => ({ canHear: () => !M.deaf, canThink: async () => ({ mind: M.thinks }), mindHere: () => true, sayHere: () => {}, selfText: async () => "self",
  hearHere: async () => { M.ears.push("apple"); return M.words; }, hearOnlyHere: () => M.only,
  thinkHere: async (_s: string, h: any[], said: string) => { M.thought.push({ h, said }); return M.think(); } }));
vi.mock("../../app/platform/endpoint", () => ({ endpoint: async () => M.end, endpointThink: async (_s: string, h: any[]) => { M.ended.push(h); return M.far(); }, staysHome: (e: any) => e.home }));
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
    Object.assign(M, { far: async () => "from the endpoint", speak: async () => ({}), mind: async () => ({}), ring: "anywhere", up: true, thinks: true, deaf: false, words: "by apple", end: null, only: null, hub: async () => ({ answer: "from the hub", provider: "tiiny:x", keptFor: 7 }), think: async () => "from the phone" });
    M.ended.length = M.sent.length = M.ears.length = M.thought.length = begun.length = 0; kept = []; past = null;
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
  it("the conversation is told only to a mind that stays home; the hub and any other, this session's talk", async () => {
    const say = (text: string) => mesh.meshTalk({ kind: "talk", name: "PIP", text });
    const spoken = { said: "one", answer: "from the hub" };
    past = [{ said: "typed", answer: "a secret" }];
    await say("one"); await say("two");
    expect(asked().map((b) => b.history)).toEqual([undefined, [spoken]]);
    M.ring = "phone"; await say("three");
    expect(M.thought.at(-1).h).toEqual(past);                           // this phone's own model
    M.ring = "anywhere"; M.hub = async () => ({ error: "down" });
    for (const home of [false, true]) { M.end = { url: "x", model: "m", name: "MINE", home }; await say("more"); }
    expect(JSON.stringify(M.ended[0])).not.toContain("secret");
    expect(M.ended[0][0]).toEqual(spoken);
    expect(M.ended[1]).toEqual(past);
    expect(JSON.stringify(M.sent)).not.toContain("secret");
  });
  it("whose is not known, or its keeping fails: this session's talk; and deleted, it is not", async () => {
    mesh.onTalk(async () => { throw new Error("broken"); });             // a talk is never lost to its keeping
    for (const text of ["one", "two"]) await mesh.meshTalk({ kind: "talk", name: "PIP", text });
    expect(asked().at(-1).history).toEqual([{ said: "one", answer: "from the hub" }]);
    mesh.forgetTalk();
    await mesh.meshTalk({ kind: "talk", name: "PIP", text: "three" });
    expect(asked().at(-1)).not.toHaveProperty("history");
  });
  describe("a conversation deleted", () => {
    const say = async (text: string) => { await (await mesh.meshTalk({ kind: "talk", name: "PIP", text })).voice; };
    let known = 0;
    beforeEach(() => {
      known = 0;
      mesh.onTalk(async () => ({ turn: "T", lately: () => null, keep: () => true }),
        { hear: (n: any) => { if (typeof n === "number" && n !== known) { known = n; mesh.forgetTalk(); } }, known: () => known });
    });
    it("elsewhere: heard of as a talk begins, it is sent nowhere, to the hub or an endpoint", async () => {
      await say("a secret");
      M.mind = async () => ({ forgets: 1 });
      await say("after");
      expect(asked().at(-1)).toMatchObject({ text: "after", forgets: 1 });
      expect(asked().at(-1)).not.toHaveProperty("history");
      M.end = { url: "x", model: "m", name: "MINE", home: false };
      await say("a secret"); M.mind = async () => ({ forgets: 2 }); await say("after");
      expect(M.ended.at(-1)).toEqual([]);
    });
    it("a talk waits on no word of it: not while the last was asked a moment ago, nor the hub out of reach", async () => {
      let asks = 0;
      M.mind = async () => { asks++; throw new Error("no"); };
      M.up = false;
      for (const text of ["one", "two", "three"]) await say(text);
      expect(asks).toBe(1);
    });
    it("but history goes to an endpoint out in the world only once the hub is asked again; if it is out of reach, as it was", async () => {
      M.hub = async () => ({ answer: "yes", keptFor: 7 });
      M.speak = () => new Promise(() => {});                           // the last talk is still being said: its ask is a moment old
      const talk = () => mesh.meshTalk({ kind: "talk", name: "PIP", text: "after" });
      await mesh.meshTalk({ kind: "talk", name: "PIP", text: "a secret" });
      M.end = { url: "x", model: "m", name: "MINE", home: false };
      await talk();
      expect(M.ended.at(-1)).toHaveLength(1);
      M.mind = async () => ({ forgets: 1 });
      await talk();
      expect(M.ended.at(-1)).toEqual([]);
      M.mind = async () => { throw new Error("no"); };
      await talk(); await talk();
      expect(M.ended.at(-1).length).toBeGreaterThan(0);
    });
    it("the hub is told what was known when the history was taken, not when it is sent", async () => {
      await say("one");
      M.end = { url: "x", model: "m", name: "MINE", home: true };
      M.far = async () => { known = 9; throw new Error("down"); };    // asked first, and heard of meanwhile
      await say("two");
      expect(asked().at(-1)).toMatchObject({ text: "two", forgets: 0 });
    });
    it("elsewhere, and not heard of: the hub is told how many this phone knows of", async () => {
      await say("one"); await say("two");
      expect(asked().map((b) => [b.forgets, b.history?.length])).toEqual([[0, undefined], [0, 1]]);
      await mesh.meshTalk({ kind: "guide", name: "G", text: "hi" });
      expect(asked().at(-1)).not.toHaveProperty("forgets");
    });
    it("while a turn is answered, here or as the answer tells: the turn is not told again; the guide's is", async () => {
      for (const during of [() => ({ forgets: 5 }), () => { mesh.forgetTalk(); return {}; }]) {
        M.hub = async (p) => (p === "/api/ai/talk" ? { answer: "yes", keptFor: null, ...during() } : {});
        await say("a secret");
        M.hub = async () => ({ answer: "yes", keptFor: 7 });
        await say("after"); await say("later");
        expect(JSON.stringify(asked().filter((b) => b.text !== "a secret"))).not.toContain("secret");
        expect(asked().at(-1).history.map((h: any) => h.said)).toContain("after");
      }
      M.hub = async () => { mesh.forgetTalk(); return { answer: "yes" }; };
      for (const text of ["g1", "g2"]) await mesh.meshTalk({ kind: "guide", name: "G", text });
      expect(asked().at(-1).history).toEqual([{ said: "g1", answer: "yes" }]);
    });
  });
  it("only this phone: heard here or refused, and never sent", async () => {
    M.ring = "phone"; M.only = async () => "by here";
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).heard).toBe("by here");
    for (const only of [null, async () => { throw new Error("cannot"); }]) {
      M.only = only;
      await expect(mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).rejects.toThrow(/set to THIS PHONE/);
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
  it("what is dictated in CHAT is marked as CHAT's wherever the hub hears it, and a talk's is not", async () => {
    M.hub = async () => ({ heard: "by the hub" });
    for (const [ring, set] of [["home", { only: null }], ["home", { only: async () => "" }], ["anywhere", { deaf: true }], ["anywhere", { words: "" }]] as const) {
      Object.assign(M, { deaf: false, words: "by apple" }, { ring }, set); M.sent.length = 0;
      for (const chat of [true, undefined]) expect(await mesh.meshHear("file", rec.audioBase64, chat && { chat })).toBe("by the hub");
      expect(M.sent.map(([p, b]) => [p, b.ring, b.chat])).toEqual([["/api/ai/hear", ring, true], ["/api/ai/hear", ring, undefined]]);
    }
  });
  it("with the ring not to be read, CHAT's goes no further than home", async () => {
    const { chatRing, ringOf } = await app("platform/ring.ts");
    Object.defineProperty(M, "ring", { configurable: true, get() { throw new Error("locked"); } });
    try {
      expect([await chatRing(), await ringOf("talk")]).toEqual(["home", "anywhere"]);
      M.only = null; M.hub = async () => ({ heard: "by the hub" });
      await mesh.meshHear("file", rec.audioBase64, { chat: true });
      expect([M.ears, M.sent[0][1].ring]).toEqual([[], "home"]);
    } finally { Object.defineProperty(M, "ring", { configurable: true, writable: true, value: "anywhere" }); }
  });
  it("its own song about something is refused under only this phone, and nothing is sent", async () => {
    const { run } = await app("platform/commandsRun.ts"), sing = () => run({ kind: "singOwnAbout", rest: "my secret" }, { name: "PIP", setTab: () => {}, close: () => {} });
    M.ring = "phone";
    expect((await sing()).line).toMatch(/set to THIS PHONE/);
    expect(M.sent).toEqual([]);
    M.ring = "home"; M.hub = async () => { throw new Error("asked"); };
    await expect(sing()).rejects.toThrow("asked");
    expect(M.sent).toMatchObject([["/api/sing/own", { about: "my secret", ring: "home" }]]);
  });
  it("nothing said, and the hub out of reach: nothing was heard, not no one to hear it", async () => {
    M.up = false; M.words = "";
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).error).toMatch(/Nothing was heard/);
    M.ring = "home"; M.only = async () => "";
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).error).toMatch(/Nothing was heard/);
  });
  it("anywhere: heard as it was", async () => {
    expect((await mesh.meshTalk({ kind: "talk", name: "PIP", ...rec })).heard).toBe("by apple");
  });
});
