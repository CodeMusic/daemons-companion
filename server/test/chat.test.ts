// C-795: CHAT -- a written conversation with each daemon out of the game, thought by the hub. A stand-in Tiiny, a stand-in
// board and a stand-in n8n (which must never be asked); on a synthetic save, never the user's own.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { STAYS, UNSAID } from "../src/answersafe.js";
import { askedShort, BOARD_MOST, daemonId, turnId } from "../src/damagotchi/chat.js";
import { Devices } from "../src/devices/devices.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Texts } from "../src/shared/texts.js";
import { buildSave } from "./build_save.js";
import { fakeModule } from "./fake_module.js";

const PIP = 0xdeadbe10, TIDE = 0x00000b22, EMB = 77, EGG = 78, DAY = 86400_000;
const dir = mkdtempSync(join(tmpdir(), "chat-")), savePath = join(dir, "copy.sav");
// PIP is out unless it is said to be home; TIDE is always in the party; the egg and EMB are out too
const save = (o: { pip?: "out" | "home" | "gone" } = {}) => writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7, slots: [{ counter: 1, party: [
  ...(o.pip === "gone" ? [] : [{ personality: PIP, otId: 7, species: 1, nickname: "PIP", level: 5, away: o.pip !== "home" }]),
  { personality: TIDE, otId: 7, species: 4, nickname: "TIDE", level: 9 },
  { personality: EMB, otId: 7, species: 7, nickname: "EMB", level: 3, away: true },
  { personality: EGG, otId: 7, species: 1, nickname: "EGG", level: 5, away: true, egg: true }] }, { counter: 0, party: [] }] }));

// the stand-in Tiiny: what it says (null: it fails), what it was asked, and a gate to hold it thinking
const asked: any[] = [];
let says: string | null = "hello from the lake", gate: Promise<void> | null = null;
const listen = (s: Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", async () => {
    const chat = !!req.url?.endsWith("/chat/completions");
    if (chat) { asked.push(JSON.parse(b)); await gate; }
    res.writeHead(chat && says === null ? 503 : 200, { "content-type": "application/json" });
    res.end(JSON.stringify(chat ? { choices: [{ message: { role: "assistant", content: says } }] } : { data: [{ id: "fake" }] }));
  });
});
const n8nAsked: string[] = [];
const n8n = createServer((req, res) => { n8nAsked.push(req.url ?? ""); res.end("{}"); });
const boardAsked: any[] = [], board = fakeModule({ asked: boardAsked }), unfitBoard = createServer((req, res) => {
  if (req.url === "/v1/models") { res.writeHead(200, { "content-type": "application/json" }); return void res.end(JSON.stringify({ data: [{ id: "qwen2.5-0.5B-prefill-20e" }] })); }
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: "oh shit" } }] })}\n\ndata: [DONE]\n\n`);
});

const store = new Store(":memory:"), texts = new Texts(store);
let server: Server, base = "", tiinyAt = "", boardAt = "", unfitAt = "";
beforeAll(async () => {
  process.env.CHAT_TEST_SECRET = "x";
  store.setSetting("ai.moduleLink", "off");                  // no board looked for: the tests say which
  save();
  [tiinyAt, boardAt, unfitAt] = [await listen(tiiny), await listen(board), await listen(unfitBoard)];
  server = makeServer({ ...DEFAULTS, database: ":memory:", savePath, edition: "CONTEXT" as const,
                        talk: { url: `${await listen(n8n)}/webhook`, secretEnv: "CHAT_TEST_SECRET" } }, store);
  base = await listen(server);
});
afterAll(() => { for (const s of [server, tiiny, n8n, board, unfitBoard]) s.close(); rmSync(dir, { recursive: true, force: true }); });
const theTiiny = (o: { url?: string; model?: string } = {}) => {
  store.setSetting("tiiny.url", o.url ?? `${tiinyAt}/v1`); for (const k of ["model", "quick"]) store.setSetting(`tiiny.${k}`, o.model ?? "fake");
};
const boards = (...urls: string[]) => store.setSetting("ai.modules", JSON.stringify(urls.map((url, i) => ({ url, name: `b${i}` }))));
beforeEach(() => {
  save(); theTiiny(); boards();
  says = "hello from the lake"; gate = null;
  asked.length = boardAsked.length = n8nAsked.length = 0;
  store.db.exec("DELETE FROM texts");
});

const get = async (p: string, headers: Record<string, string> = {}) => { const r = await fetch(base + p, { headers }); return { status: r.status, ...(await r.json()) }; };
const post = async (p: string, b: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(b) });
  return { ...(await r.json()), status: r.status };
};
const say = (text: string, o: { turn?: string; daemon?: number; q?: string } = {}) =>
  post(`/api/chat/say${o.q ?? ""}`, { daemon: o.daemon ?? PIP, text, turn: o.turn ?? randomUUID() });
const chat = (d = PIP, more = "") => get(`/api/chat?daemon=${d}${more}`);
const keep = (o: object = {}) => post("/api/chat/keep", { daemon: PIP, turn: randomUUID(), said: "hi", answer: "hello", at: new Date(Date.now() - 3600_000).toISOString(), ...o });
const rows = () => Number((store.db.prepare("SELECT COUNT(*) AS n FROM texts").get() as { n: number }).n);
const job = async (id: string) => {
  for (let i = 0; i < 200; i++) { const j = await get(`/api/device/talk/${id}`); if (j.status !== "waiting" && j.status !== "thinking") return j; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error("never answered");
};
// waited for, a little
const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); expect(ok()).toBe(true); };

describe("CHAT on the hub (C-795)", () => {
  it("out and answered", async () => {
    const r = await say("what did you do today?");
    expect(r).toMatchObject({ status: 200, answer: "hello from the lake", by: "tiiny:fake" });
    expect(Number.isNaN(Date.parse(r.at))).toBe(false);
    expect(asked.at(-1).messages[0].content).toContain("You are PIP");
    const c = await chat();
    expect(c).toMatchObject({ daemon: PIP, nickname: "PIP", species: 1, out: true, more: false, turns: [{ said: "what did you do today?", answer: "hello from the lake", at: r.at }] });
    await say("and then?");
    expect(asked.at(-1).messages.slice(1).map((m: any) => m.content)).toEqual(["what did you do today?", "hello from the lake", "and then?"]);
    expect((await get("/api/chats")).chats.map((x: any) => [x.nickname, x.out, x.last?.said ?? null])).toEqual([["PIP", true, "and then?"], ["EMB", true, null]]);
  });
  it("home: 409 and history still read", async () => {
    await say("hi");
    save({ pip: "home" });
    expect(await say("hi again")).toMatchObject({ status: 409, code: "home" });
    expect(await say("hi again", { q: "?async=1" })).toMatchObject({ status: 409, code: "home" });
    expect(await chat()).toMatchObject({ status: 200, out: false, turns: [{ said: "hi" }] });
    expect((await get("/api/chats")).chats.map((x: any) => [x.nickname, x.out])).toEqual([["PIP", false], ["EMB", true]]);
  });
  it("gone: 404, at once even when asked to answer later, and an egg is no one to talk to", async () => {
    save({ pip: "gone" });
    for (const daemon of [PIP, EGG, 12345]) for (const q of ["", "?async=1"])
      expect(await say("hi", { daemon, q })).toMatchObject({ status: 404, code: "gone" });
    expect(await chat()).toMatchObject({ status: 404, code: "gone" });
    expect(rows()).toBe(0);
  });
  it("refuses a bad body: no words, a turn that is no UUID, a daemon that is no personality", async () => {
    for (const b of [{ daemon: PIP, text: " ", turn: randomUUID() }, { daemon: PIP, text: "hi", turn: "1" }, { daemon: PIP, text: "hi" },
                     { daemon: -1, text: "hi", turn: randomUUID() }, { daemon: 2 ** 32, text: "hi", turn: randomUUID() }, { daemon: "PIP", text: "hi", turn: randomUUID() }])
      for (const q of ["", "?async=1"]) expect((await post(`/api/chat/say${q}`, b)).status, JSON.stringify(b)).toBe(400);
    for (const q of ["", "?daemon=", "?daemon=x", `?daemon=${2 ** 32}`, `?daemon=${PIP}&before=x`]) expect((await get(`/api/chat${q}`)).status, q).toBe(400);
    expect([daemonId(0xffffffff), daemonId(1.5), turnId("ABCDEF00-0000-4000-8000-000000000000"), turnId("x")]).toEqual([0xffffffff, null, "abcdef00-0000-4000-8000-000000000000", null]);
    expect(asked).toEqual([]);
  });
  it("cuts what is said at 2000", async () => {
    await say("a".repeat(3000));
    expect((await chat()).turns[0].said).toHaveLength(2000);
  });
  it("one turn twice is kept once and answered the same", async () => {
    const turn = randomUUID(), one = await say("hi", { turn });
    says = "something else";
    const two = await say("hi", { turn: turn.toUpperCase() });
    expect([two.status, two.answer, two.at]).toEqual([200, one.answer, one.at]);
    save({ pip: "home" });
    expect(await say("hi", { turn, q: "?async=1" })).toMatchObject({ status: 200, answer: one.answer });   // at once, though it has gone home
    expect(asked).toHaveLength(1);
    expect(rows()).toBe(1);
    expect((await say("hi", { turn, daemon: EMB })).status).toBe(400);                                      // another's turn
  });
  it("two asks of one turn while the first is thinking share its answer, and only one is thought", async () => {
    let open!: () => void;
    gate = new Promise((r) => (open = r));
    const turn = randomUUID(), a = say("hi", { turn });
    await until(() => asked.length === 1);
    save({ pip: "home" });                                   // gone home while it thinks: the second still joins the first
    const b = say("hi", { turn }), c = await say("hi", { turn, q: "?async=1" });
    expect(c.status).toBe(202);
    open();
    const [x, y, z] = [await a, await b, await job(c.id)];
    expect(x).toMatchObject({ status: 200, answer: "hello from the lake" });
    expect(y).toEqual(x);
    expect(z).toMatchObject({ status: "done", answer: x.answer, at: x.at });
    expect([asked.length, rows()]).toEqual([1, 1]);
  });
  it("a turn kept while it is thought about is answered as it was kept", async () => {
    let open!: () => void;
    gate = new Promise((r) => (open = r));
    const turn = randomUUID(), a = say("hi", { turn });
    await until(() => asked.length === 1);
    expect(await post("/api/chat/keep", { daemon: PIP, turn, said: "hi", answer: "from the phone", at: new Date().toISOString() })).toMatchObject({ kept: true });
    open();
    expect((await a).answer).toBe("from the phone");
    expect(rows()).toBe(1);
  });
  it("answered later when asked to: an id at once, the answer fetched", async () => {
    const r = await say("hi", { q: "?async=1" });
    expect([r.status, typeof r.id]).toEqual([202, "string"]);
    expect(await job(r.id)).toMatchObject({ status: "done", answer: "hello from the lake", by: "tiiny:fake" });
    says = null;
    expect(await job((await say("hi", { q: "?async=1" })).id)).toMatchObject({ status: "done", code: "quiet" });
  });
  it("another sender's texts never show", async () => {
    texts.trust("+1 555 0100");
    texts.keep(PIP, "+1 555 0100", "+1 555 0100", "the trainer's own text", "a1");
    texts.keep(PIP, "friend@example.com", "friend@example.com", "a guest's secret", "a2", true);
    texts.keep(PIP, "app", "a group", "in another chat", "a3");
    texts.keep(TIDE, "+1 555 0100", "+1 555 0100", "to tide", "a4");
    expect((await chat()).turns).toEqual([]);
    expect((await get("/api/chats")).chats.map((x: any) => [x.nickname, x.last])).toEqual([["PIP", null], ["EMB", null]]);
    await say("hi");
    expect(JSON.stringify(asked.at(-1).messages)).not.toMatch(/trainer's own text|guest's secret|another chat/);
    const id = Number((store.db.prepare("SELECT id FROM texts WHERE said = 'a guest''s secret'").get() as any).id);
    expect((await chat(PIP, `&before=${id}`)).turns).toEqual([]);
    expect(await post("/api/chat/forget", { daemon: PIP })).toMatchObject({ forgot: 1 });
    expect(rows()).toBe(4);
  });
  it("the texting door takes no one called app", async () => {
    const { path } = await post("/api/text/settings", {});
    for (const from of ["app", " APP "]) expect((await post(`${path}/message`, { from, text: "hi" })).status).toBe(400);
  });
  it("no mind: 503 and nothing kept", async () => {
    says = null;
    expect(await say("hi")).toMatchObject({ status: 503, code: "quiet" });
    store.setSetting("tiiny.url", null);
    expect(await say("hi")).toMatchObject({ status: 503, code: "quiet" });
    expect(rows()).toBe(0);
    expect(store.workingMemory(PIP).held()).toEqual([]);
  });
  it("a turn that failed is thought again when it is asked again", async () => {
    says = null;
    const turn = randomUUID();
    expect((await say("hi", { turn })).status).toBe(503);
    says = "here now";
    expect(await say("hi", { turn })).toMatchObject({ status: 200, answer: "here now" });
  });
  it("n8n is never asked", async () => {
    await say("hi");
    says = null;
    await say("hi"); await say("hi", { q: "?async=1" }).then((r) => job(r.id));
    expect(n8nAsked).toEqual([]);
  });
  it("never a cloud: a Tiiny away from home, or a name that leads out, is not asked", async () => {
    theTiiny({ model: "seer-talk" });                        // a LiteLLM's name that may go to a cloud, and none that stays
    expect(await say("my secret")).toMatchObject({ status: 503, code: "quiet" });
    theTiiny({ url: "https://tiiny.example.com/v1" });
    expect(await say("my secret")).toMatchObject({ status: 503, code: "quiet" });
    expect(asked).toEqual([]);
    theTiiny({ model: "seer-talk" }); boards(boardAt);
    expect(await say("my secret")).toMatchObject({ status: 200, answer: "Good morning!", by: "module:b0" });
    expect(asked).toEqual([]);
  });
  it("the boards answer when the Tiiny does not, and are told the last of what was said", async () => {
    await say("I found a blue feather");
    says = null; boards(boardAt);
    expect(await say("what colour was it?")).toMatchObject({ status: 200, answer: "Good morning!", by: "module:b0" });
    const told = boardAsked.at(-1), last = told.at(-1).content as string;
    expect(last).toContain("You are PIP");
    expect(last).toContain("I found a blue feather");
    expect(last).toContain("hello from the lake");
    expect(last).toContain("what colour was it?");
    expect(told.filter((m: any) => m.role === "assistant")).toEqual([]);   // once, not twice over
  });
  it("what a board is asked stays inside its window, the new words first", () => {
    const h = [{ said: "one", answer: "two" }, { said: "x".repeat(400), answer: "y".repeat(400) }, { said: "three", answer: "four" }];
    const s = askedShort(h, "and now?");
    expect(s.length).toBeLessThanOrEqual(BOARD_MOST);
    expect(s).toContain("three"); expect(s).toContain("four"); expect(s).not.toContain("one");
    expect(s.endsWith("and now?")).toBe(true);
    expect(askedShort([], "hi")).toBe("hi");
    for (const n of [200, 280, 299, 300, 1500]) { const w = "w".repeat(n), a = askedShort(h, w); expect(a.endsWith(w)).toBe(true); if (n <= BOARD_MOST) expect(a.length).toBeLessThanOrEqual(BOARD_MOST); else expect(a).toBe(w); }
  });
  it("unfit words ask the boards; every one unfit is the written line, never silence", async () => {
    says = "oh shit"; boards(boardAt);
    expect(await say("hi")).toMatchObject({ status: 200, answer: "Good morning!" });
    boards();
    expect(await say("hi")).toMatchObject({ status: 200, answer: UNSAID, by: "written" });
    expect(await say("I want to die")).toMatchObject({ status: 200, answer: STAYS, by: "written" });
    boards(unfitAt);
    expect(await say("I want to die")).toMatchObject({ status: 200, answer: STAYS });
    says = null;                                             // only the board had words, and they were unfit
    expect(await say("I want to die")).toMatchObject({ status: 200, answer: STAYS });
  });
  it("a home endpoint's unfit words count: the written line, though no board is there", async () => {
    store.setSetting("tiiny.url", null);
    store.setSetting("mind.endpoints", JSON.stringify([{ id: "e1", name: "at home", url: `${tiinyAt}/v1`, key: "", model: "fake" }]));
    await post("/api/talk/check", {});
    try {
      let r = await say("hi");                               // an endpoint is tried first (C-706), out of the check's way
      for (let i = 0; i < 100 && r.status !== 200; i++) { await new Promise((x) => setTimeout(x, 50)); r = await say("hi"); }
      expect(r).toMatchObject({ status: 200, answer: "hello from the lake", by: "endpoint:at home:fake" });
      says = "oh shit";
      expect(await say("I want to die")).toMatchObject({ status: 200, answer: STAYS, by: "written" });
      says = null;
      expect(await say("I want to die")).toMatchObject({ status: 503, code: "quiet" });   // no words at all
    } finally { store.setSetting("mind.endpoints", null); await post("/api/talk/check", {}); }
  });
  it("a save that cannot be read is never gone: quiet, and the conversations kept still read", async () => {
    const unread: [string, () => void][] = [["no save", () => {}], ["half a save", () => writeFileSync(savePath, new Uint8Array(5000))],
      ["a save of nothing", () => writeFileSync(savePath, new Uint8Array(0x20000))], ["one that will not open", () => mkdirSync(savePath)]];
    for (const [why, make] of unread) {
      save(); store.db.exec("DELETE FROM texts");
      const turn = randomUUID(), one = await say("hi", { turn });
      rmSync(savePath); make();
      try {
        for (const daemon of [PIP, 12345]) {
          expect(await say("hi", { daemon }), why).toMatchObject({ status: 503, code: "quiet" });
          expect(await say("hi", { daemon, q: "?async=1" }), why).toMatchObject({ status: 503, code: "quiet" });   // at once
          expect(await keep({ daemon }), why).toMatchObject({ status: 503, code: "quiet" });
        }
        expect(await say("hi", { turn }), why).toMatchObject({ status: 200, answer: one.answer });
        expect(await chat(), why).toMatchObject({ status: 200, nickname: "PIP", species: 1, out: false, more: false, turns: [{ turn, said: "hi" }] });
        expect((await get("/api/chats")).chats, why).toEqual([{ daemon: PIP, nickname: "PIP", species: 1, level: 5, out: false, last: { said: "hi", answer: one.answer, at: one.at } }]);
        expect(rows(), why).toBe(1);
        expect(await post("/api/chat/forget", { daemon: PIP }), why).toMatchObject({ status: 200, forgot: 1 });
        expect((await get("/api/chats")).chats, why).toEqual([]);
      } finally { rmSync(savePath, { recursive: true, force: true }); }
    }
  });
  it("what was said is held in the daemon's own working memory", async () => {
    await say("my exam is tomorrow morning at the college", { daemon: EMB });
    const inPip = store.workingMemory(PIP).held().filter((h) => /exam/.test(h.words)), probe = new Store(":memory:").workingMemory(EMB);
    probe.fromTalk("my exam is tomorrow morning at the college");
    expect(probe.held().length).toBeGreaterThan(0);
    expect(store.workingMemory(EMB).held().map((h) => h.words)).toEqual(probe.held().map((h) => h.words));
    expect(inPip).toEqual([]);
  });

  it("a kept turn keeps its date", async () => {
    const at = new Date(Date.now() - 3 * DAY).toISOString(), turn = randomUUID();
    expect(await keep({ turn, at })).toMatchObject({ status: 200, kept: true });
    expect(await keep({ turn, at })).toMatchObject({ status: 200, kept: false });
    expect((await chat()).turns).toMatchObject([{ turn, said: "hi", answer: "hello", at }]);
    expect(await say("hi", { turn })).toMatchObject({ status: 200, answer: "hello", at });      // answered elsewhere: not thought again
    expect(asked).toEqual([]);
    for (const odd of [new Date(Date.now() + DAY).toISOString(), new Date(Date.now() - 31 * DAY).toISOString(), "yesterday"]) {
      store.db.exec("DELETE FROM texts");
      await keep({ at: odd });
      expect(Math.abs(Date.now() - Date.parse((await chat()).turns[0].at)), odd).toBeLessThan(10_000);
    }
  });
  it("a kept turn: the daemon may have gone home, but must be held; its words are cut, and fit to say", async () => {
    save({ pip: "home" });
    expect(await keep({ said: "s".repeat(9000), answer: "a".repeat(9000) })).toMatchObject({ kept: true });
    const [t] = (await chat()).turns;
    expect([t.said.length, t.answer.length]).toEqual([2000, 4000]);
    await keep({ answer: "oh shit" });
    expect((await chat()).turns.at(-1).answer).toBe(UNSAID);
    for (const b of [{ said: "" }, { answer: " " }, { turn: "x" }, { daemon: null }]) expect((await keep(b)).status).toBe(400);
    expect(await keep({ daemon: 12345 })).toMatchObject({ status: 404, code: "gone" });
    save({ pip: "gone" });
    expect(await keep()).toMatchObject({ status: 404, code: "gone" });
    expect(rows()).toBe(2);
  });
  it("the night reads it", async () => {
    const start = new Date(Date.now() - 1000);
    await say("today's words");
    await keep({ said: "said on a train", at: new Date(Date.now() - 3 * DAY).toISOString() });   // its own night has been
    expect(texts.day(PIP, start).map((t) => t.said).sort()).toEqual(["said on a train", "today's words"]);
    expect(texts.day(PIP, new Date(Date.now() - 4 * DAY), start)).toEqual([]);                   // and once only
  });
  it("pages backward by a row, skipping none and repeating none when ids and dates disagree", async () => {
    const t = Date.parse("2026-01-01T00:00:00Z"), order = [5, 1, 9, 3, 3, 3, 8, 0, 7, 2];
    order.forEach((h, i) => texts.keep(PIP, "app", "app", `${h}:${i}`, "a", false, new Date(t + h * 3600_000), randomUUID()));
    const want = order.map((h, i) => ({ h, i })).sort((a, b) => a.h - b.h || a.i - b.i).map(({ h, i }) => `${h}:${i}`);
    expect(texts.window(PIP, "app", "app").map((x) => x.said)).toEqual(want);
    const got: string[] = [];
    let before: number | undefined;
    for (let n = 0; n < 20; n++) { const p = texts.page(PIP, "app", "app", before, 3); if (!p.length) break; got.unshift(...p.map((x) => x.said)); before = p[0].id; }
    expect(got).toEqual(want);
  });
  it("says whether there is more", async () => {
    for (let i = 0; i < 41; i++) texts.keep(PIP, "app", "app", `s${i}`, "a", false, new Date(Date.now() - (50 - i) * 1000), randomUUID());
    const one = await chat(), two = await chat(PIP, `&before=${one.turns[0].id}`);
    expect([one.turns.length, one.turns[0].said, one.turns[39].said, one.more]).toEqual([40, "s1", "s40", true]);
    expect([two.turns.map((x: any) => x.said), two.more]).toEqual([["s0"], false]);
  });
  it("lists the newest said first, then the others out", async () => {
    texts.keep(TIDE, "app", "app", "to tide, home now", "a", false, new Date(Date.now() - DAY), randomUUID());
    await say("to emb", { daemon: EMB });
    expect((await get("/api/chats")).chats).toMatchObject([{ daemon: EMB, out: true, last: { said: "to emb" } }, { daemon: TIDE, out: false, species: 4, level: 9 }, { daemon: PIP, last: null }]);
  });
  it("a texts table from before has its rows and gains turn", () => {
    const old = new Store(":memory:");
    old.db.exec(`CREATE TABLE texts (id INTEGER PRIMARY KEY, daemon TEXT NOT NULL, sender TEXT NOT NULL, chat TEXT NOT NULL,
                   at TEXT NOT NULL, said TEXT NOT NULL, answer TEXT NOT NULL, guest INTEGER NOT NULL DEFAULT 0)`);
    old.db.exec(`INSERT INTO texts (daemon, sender, chat, at, said, answer) VALUES ('99', 's', 'c', '2026-01-01T00:00:00.000Z', 'before', 'yes')`);
    new Texts(old);
    const t = new Texts(old), turn = randomUUID();          // and again, harmlessly
    expect(t.day(99, new Date(0))).toEqual([{ said: "before", answer: "yes", at: "2026-01-01T00:00:00.000Z" }]);
    expect([t.keep(99, "app", "app", "a", "b", false, new Date(), turn), t.keep(99, "app", "app", "a", "c", false, new Date(), turn)]).toEqual([true, false]);
    expect([t.keep(99, "x", "y", "a", "b"), t.keep(99, "x", "y", "a", "b")]).toEqual([true, true]);   // an iMessage has no turn
    expect(t.turn(turn)).toMatchObject({ said: "a", answer: "b" });
  });
  it("a board's key is refused", async () => {
    const key = { authorization: `Bearer ${new Devices(store).keyFor("t-watch-ultra-36f484")}` };
    const relay = { ...key, "x-companion-relay": (await get("/api/settings/relay")).secret };
    for (const h of [key, relay]) {
      for (const p of ["/api/chats", `/api/chat?daemon=${PIP}`]) expect((await get(p, h)).status).toBe(403);
      for (const p of ["say", "keep", "forget"]) expect((await post(`/api/chat/${p}`, { daemon: PIP, text: "hi", turn: randomUUID() }, h)).status).toBe(403);
    }
  });
});
