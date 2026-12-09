// C-795: the app's CHAT client -- the turns this phone holds until the hub has them (app/state/chatTurns.ts), which mind
// answers and which never may (app/platform/chatClient.ts), and what is never queued (app/platform/press.ts).
import { describe, expect, it, vi } from "vitest";
import { STAYS, UNSAID } from "../src/answersafe.js";

// the app's files, by paths the server's typecheck does not follow (they are checked by the app's own tsc)
const app = (f: string) => import(/* @vite-ignore */ new URL(`../../app/${f}`, import.meta.url).pathname) as Promise<any>;
const { merged, lately, Turns, uuid } = await app("state/chatTurns.ts");
const { makeChat } = await app("platform/chatClient.ts");
const { hold, keepable } = await app("platform/press.ts");
const { refusal } = await app("platform/refused.ts");

const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 12, n)).toISOString();
const T = (n: number, more: object = {}) => ({ turn: `t${n}`, said: `said ${n}`, answer: `answer ${n}`, at: at(n), ...more });
const away = () => Object.assign(new Error("home did not answer"), { name: "Unreachable" });
const no = (status: number, code?: string) => refusal(status, { error: code ?? "no", ...(code ? { code } : {}) });
const tick = () => new Promise((ok) => setTimeout(ok, 5));
// a disk that outlives the app
const disk = (files: Record<string, any[]> = {}) => ({ files, load: () => JSON.parse(JSON.stringify(files)),
  write: (d: number, ts: any[]) => { if (ts.length) files[d] = JSON.parse(JSON.stringify(ts)); else delete files[d]; } });

describe("merged", () => {
  it("shows a turn both have once, the hub's", () => {
    const m = merged([T(1, { answer: "the hub's" })], [T(1, { answer: "the phone's", by: "this phone" })]);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ answer: "the hub's" });
    expect(m[0].by).toBeUndefined();
  });
  it("keeps whose the words were when they are the same words", () => {
    expect(merged([T(1)], [T(1, { by: "this phone" })])[0].by).toBe("this phone");
  });
  it("clears a failure the hub has since answered", () => {
    expect(merged([T(1)], [T(1, { answer: null, why: "it took too long" })])[0]).toEqual(T(1));
  });
  it("is in the order said, whichever order they came in", () => {
    expect(merged([T(3), T(1)], [T(4), T(2)]).map((t: any) => t.turn)).toEqual(["t1", "t2", "t3", "t4"]);
  });
  it("shows what only this phone has", () => {
    expect(merged([], [T(2), T(1)]).map((t: any) => t.turn)).toEqual(["t1", "t2"]);
  });
});

it("hands a model the last few answered turns, oldest first, never the one being asked", () => {
  const h = [T(5), T(2), T(1), T(3, { answer: null, why: "no" }), T(4, { said: "x".repeat(900) })];
  const l = lately(h, "t5", 2, 100);
  expect(l.map((x: any) => x.answer)).toEqual(["answer 2", "answer 4"]);
  expect(l[1].said.length).toBe(100);
});

it("makes a turn's id a UUID", () => {
  expect(uuid(new Uint8Array(16).fill(255))).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
});

describe("never queued by net.ts", () => {
  it("say is never queued, nor keep, nor forget", () => {
    for (const p of ["/api/chat/say", "/api/chat/say?async=1", "/api/chat/keep", "/api/chat/forget"]) expect(keepable(p)).toBe(false);
    expect(keepable("/api/goals")).toBe(true);
    expect(keepable("/api/sing/own?async=1")).toBe(false);            // a song asked for now is not sung later, to nobody
  });
  it("and were one held, two keeps are two", () => {
    expect(hold(hold([], "/api/chat/keep", T(1)), "/api/chat/keep", T(2))).toHaveLength(2);
  });
});

describe("a NO the hub gave", () => {
  it("keeps its code and status", () => {
    expect(refusal(409, { error: "it is home", code: "home" })).toMatchObject({ message: "it is home", status: 409, code: "home" });
    expect(refusal(500, {})).toMatchObject({ message: "the server answered 500", status: 500 });
  });
  it("tells a page an older hub does not have from a daemon that is gone", () => {
    expect(refusal(404, { error: "not found" }).code).toBe("old hub");
    expect(refusal(404, { error: "that daemon is not with you", code: "gone" }).code).toBe("gone");
  });
});

describe("the turns this phone holds", () => {
  it("two keeps wait as two, and go oldest first, one at a time", async () => {
    const t = new Turns(disk());
    t.hold(7, T(2)); t.hold(8, T(1)); t.hold(7, T(3));
    const sent: string[] = []; let now = 0, most = 0;
    await t.send(async (_d: number, x: any) => { most = Math.max(most, ++now); await tick(); now--; sent.push(x.turn); });
    expect(sent).toEqual(["t1", "t2", "t3"]);
    expect(most).toBe(1);
  });
  it("sends none twice when asked twice at once", async () => {
    const t = new Turns(disk()), sent: string[] = [];
    t.hold(7, T(1));
    const keep = async (_d: number, x: any) => { await tick(); sent.push(x.turn); };
    await Promise.all([t.send(keep), t.send(keep)]);
    await t.send(keep);
    expect(sent).toEqual(["t1"]);
  });
  it("survives a 503 and the app closing, and goes the next time", async () => {
    const d = disk(), t = new Turns(d);
    t.hold(7, T(1)); t.hold(7, T(2));
    const asked: string[] = [];
    await t.send(async (_d: number, x: any) => { asked.push(x.turn); throw no(503, "quiet"); });
    expect(asked).toEqual(["t1"]);                       // in order: the next waits for it
    const again = new Turns(d), sent: string[] = [];
    await again.send(async (_d: number, x: any) => { sent.push(x.turn); });
    expect(sent).toEqual(["t1", "t2"]);
  });
  it("a daemon gone holds back no other's, and keeps its own", async () => {
    const t = new Turns(disk()), sent: string[] = [];
    t.hold(7, T(1)); t.hold(7, T(2)); t.hold(8, T(3));
    await t.send(async (d: number, x: any) => { if (d === 7) throw no(404, "gone"); sent.push(x.turn); });
    expect(sent).toEqual(["t3"]);
    expect(t.of(7)).toHaveLength(2);
  });
  it("one the hub will not read holds back none after it", async () => {
    const t = new Turns(disk()), sent: string[] = [];
    t.hold(7, T(1)); t.hold(7, T(2));
    await t.send(async (_d: number, x: any) => { if (x.turn === "t1") throw no(400); sent.push(x.turn); });
    expect(sent).toEqual(["t2"]);
    expect(t.of(7).map((x: any) => x.turn)).toContain("t1");
  });
  it("one passed over rests before it is tried again, longer each time", async () => {
    let now = 0;
    const t = new Turns(disk(), () => now), asked: string[] = [];
    t.hold(7, T(1)); t.hold(8, T(2));
    const keep = async (d: number, x: any) => { asked.push(x.turn); throw d === 7 ? no(404, "gone") : no(400); };
    await t.send(keep); await t.send(keep); await t.send(keep);
    expect(asked).toEqual(["t1", "t2"]);
    now += 5 * 60_000; await t.send(keep); await t.send(keep);
    expect(asked).toHaveLength(4);
    now += 5 * 60_000; await t.send(keep);
    expect(asked).toHaveLength(4);
    now += 5 * 60_000; await t.send(keep);
    expect(asked).toHaveLength(6);
  });
  it("a 500 is waited on, but not for ever: after three, those behind it go", async () => {
    const t = new Turns(disk()), sent: string[] = [];
    t.hold(7, T(1)); t.hold(7, T(2));
    const keep = async (_d: number, x: any) => { if (x.turn === "t1") throw no(500); sent.push(x.turn); };
    await t.send(keep); await t.send(keep);
    expect(sent).toEqual([]);
    await t.send(keep);
    expect(sent).toEqual(["t2"]);
    expect(t.owed().map((x: any) => x.held.turn)).toEqual(["t1"]);
  });
  it("a hub that is only quiet, or out of reach, is never the turn's fault", async () => {
    const t = new Turns(disk()), asked: string[] = [];
    t.hold(7, T(1)); t.hold(7, T(2));
    for (const e of [no(503, "quiet"), Object.assign(away(), { code: "away" }), no(401), no(404, "old hub"), no(503, "quiet")])
      await t.send(async (_d: number, x: any) => { asked.push(x.turn); throw e; });
    expect(asked).toEqual(["t1", "t1", "t1", "t1", "t1"]);
  });
  it("holds what the hub has until a page shows it, then lets it go", () => {
    const d = disk(), t = new Turns(d);
    t.hold(7, T(1), at(1)); t.hold(7, T(2));
    expect(t.owed().map((x: any) => x.held.turn)).toEqual(["t2"]);
    t.seen(7, ["t1", "t2"]);
    expect(t.of(7)).toEqual([]);
    expect(d.files).toEqual({});
  });
  it("lets one go that the hub had and a later page does not show (deleted on another phone), never one it has not had", () => {
    const t = new Turns(disk());
    t.hold(7, T(1), at(1)); t.hold(7, T(2)); t.hold(7, T(3), at(9));
    t.seen(7, [], at(5));
    expect(t.of(7).map((x: any) => x.turn)).toEqual(["t2", "t3"]);
  });
});

// ---- the client, its hub and its minds given to it ----
const PIP = { daemon: 7, nickname: "PIP", species: 1, level: 9, out: true, last: null };
function client(o: any = {}) {
  const asked: string[] = [], ids: string[] = [], keeps: any[] = [], prompts: any[] = [], d = o.disk ?? disk();
  let n = 0;
  const hub = { say: async (_b: any): Promise<any> => ({ answer: "from the hub", at: at(30), by: "tiiny:x" }), keep: async (_b: any): Promise<any> => ({ kept: true }),
                forget: async (): Promise<any> => ({ forgot: 1 }), talk: async (): Promise<any> => ({ status: "done", answer: "later", at: at(30), by: "module:x" }), ...o.hub };
  let labels: any[] = [];
  const raw = o.deps?.read ?? (async (p: string) => { if (p === "/api/chats") return { chats: [PIP] }; return { daemon: 7, nickname: "PIP", species: 1, out: true, turns: [], more: false }; });
  const deps = {
    labels: { load: () => labels, write: (l: any[]) => { labels = l; } }, clear: vi.fn(() => { for (const k of Object.keys(d.files)) delete d.files[k]; labels = []; }),
    onPhone: true, alone: () => false, offline: () => false, waitMs: 60, pollMs: 2,
    live: async (p: string, b?: any) => {
      if (p.startsWith("/api/chat/say")) { asked.push("hub"); ids.push(b.turn); return hub.say(b); }
      if (p === "/api/chat/keep") { keeps.push(b); return hub.keep(b); }
      if (p === "/api/chat/forget") return hub.forget();
      if (p.startsWith("/api/device/talk/")) return hub.talk();
      if (p.startsWith("/api/self")) return { text: `You are PIP ${p.includes("short") ? "short" : "day"}` };
      throw no(404);
    },
    drop: vi.fn(),
    ring: async () => "anywhere", lent: async () => "charging",
    endpoint: async () => ({ name: "MINE", home: false }),
    askEndpoint: async (self: string, history: any[], said: string) => { asked.push("endpoint"); prompts.push({ self, history, said }); return "from the endpoint"; },
    canThink: async () => ({ mind: true }),
    askPhone: async (self: string, history: any[], said: string) => { asked.push("phone"); prompts.push({ self, history, said }); return "from the phone"; },
    hubBy: (by: string) => by, carried: async () => null, selfKept: () => null, keepSelf: vi.fn(), born: (c: any) => `born ${c.nickname}`,
    id: () => `id${++n}`, now: () => new Date(at(20)), ...o.deps, disk: d,
    // as net.ts's api(): the hub's answer is told of (liveHeard); one the phone had kept is not
    read: async (p: string) => { const asked = new Date().toISOString(), r = await raw(p); if (r !== o.stale) chat.heard(p, r, asked); return r; },
  };
  const chat = makeChat(deps);
  return { chat, asked, ids, keeps, prompts, files: d.files, deps, hub };
}
const down = { hub: { say: async () => { throw away(); }, keep: async () => { throw away(); } } };
const broken = async () => { throw new Error("broken"); };

describe("which mind answers, by the ring", () => {
  it("anywhere: the hub, then the endpoint, then this phone", async () => {
    const c = client({ ...down, deps: { askEndpoint: async () => { c.asked.push("endpoint"); throw new Error("broken"); } } });
    expect((await c.chat.sayTo(PIP, "hi", [])).by).toBe("this phone");
    expect(c.asked).toEqual(["hub", "endpoint", "phone"]);
  });
  it("home: an endpoint that leaves the house is never asked", async () => {
    const c = client({ ...down, deps: { ring: async () => "home" } });
    expect((await c.chat.sayTo(PIP, "hi", [])).by).toBe("this phone");
    expect(c.asked).toEqual(["hub", "phone"]);
  });
  it("home, away: with the relay not allowed it, this phone answers at once while the hub is out of reach that way", async () => {
    let ring = "home", up = false;
    const homeOnly = () => Object.assign(new Error("not home"), { name: "Unreachable", homeOnly: true });
    const c = client({ hub: { say: async () => { if (!up) throw homeOnly(); return { answer: "from the hub", at: at(30), by: "x" }; }, keep: async () => { throw homeOnly(); } },
      deps: { ring: async () => ring, endpoint: async () => null } });
    const order = async () => { c.asked.length = 0; await c.chat.sayTo(PIP, "hi", []); return c.asked.join(); };
    expect([await order(), await order()]).toEqual(["hub,phone", "phone"]);
    ring = "anywhere"; expect(await order()).toBe("hub,phone");
    ring = "home"; await c.chat.chatPage(7);                             // the hub gave a page: it is in reach again
    up = true; expect(await order()).toBe("hub");
  });
  it("home: an endpoint in the house is", async () => {
    const c = client({ ...down, deps: { ring: async () => "home", endpoint: async () => ({ name: "MINE", home: true }) } });
    await c.chat.sayTo(PIP, "hi", []);
    expect(c.asked).toEqual(["hub", "endpoint"]);
  });
  it("phone: only this phone thinks, and the household's hub keeps it", async () => {
    const c = client({ deps: { ring: async () => "phone" } });
    const r = await c.chat.sayTo(PIP, "hi", []);
    await tick();
    expect(c.asked).toEqual(["phone"]);
    expect(c.keeps).toEqual([{ daemon: 7, turn: r.turn.turn, said: "hi", answer: "from the phone", at: at(20) }]);
  });
  it("phone: one that cannot think asks no one else", async () => {
    const c = client({ deps: { ring: async () => "phone", canThink: async () => ({ mind: false, why: "too old" }) } });
    await expect(c.chat.sayTo(PIP, "hi", [])).rejects.toMatchObject({ code: "quiet", message: expect.stringContaining("too old") });
    expect(c.asked).toEqual([]);
  });
  it("NEVER in the mesh: this phone does not think, whatever the ring", async () => {
    const c = client({ ...down, deps: { ring: async () => "home", lent: async () => "never" } });
    await expect(c.chat.sayTo(PIP, "hi", [])).rejects.toMatchObject({ code: "away" });
    expect(c.asked).toEqual(["hub"]);
  });
  it("the site has the hub only, and holds nothing", async () => {
    const c = client({ ...down, deps: { onPhone: false } });
    await expect(c.chat.sayTo(PIP, "hi", [])).rejects.toMatchObject({ code: "away" });
    expect(c.asked).toEqual(["hub"]);
    expect(c.files).toEqual({});
  });
  it("with the hub lost a moment ago, the others are asked first", async () => {
    const c = client({ ...down, deps: { ring: async () => "home", offline: () => true } });
    await c.chat.sayTo(PIP, "one", []); await c.chat.sayTo(PIP, "two", []);
    expect(c.asked).toEqual(["hub", "phone", "phone"]);
  });
});

describe("a NO, and a silence", () => {
  for (const [status, code] of [[409, "home"], [404, "gone"]] as const)
    it(`${code} is never answered by another mind`, async () => {
      const c = client({ hub: { say: async () => { throw no(status, code); } } });
      await expect(c.chat.sayTo(PIP, "hi", [])).rejects.toMatchObject({ code });
      expect(c.asked).toEqual(["hub"]);
      expect(c.files).toEqual({});
    });
  it("one known to be home is not answered by this phone either", async () => {
    const c = client({ deps: { ring: async () => "phone" } });
    await expect(c.chat.sayTo({ ...PIP, out: false }, "hi", [])).rejects.toMatchObject({ code: "home" });
    const b = client(down);
    await expect(b.chat.sayTo({ ...PIP, out: false }, "hi", [])).rejects.toMatchObject({ code: "away" });
    expect(b.asked).toEqual(["hub"]);
  });
  it("an older hub says so, and is told from gone", async () => {
    const old = async () => { throw refusal(404, { error: "not found" }); };
    const c = client({ hub: { say: old }, deps: { read: old } });
    await expect(c.chat.sayTo(PIP, "hi", [])).rejects.toMatchObject({ code: "old hub" });
    expect(c.asked).toEqual(["hub"]);
    expect(await c.chat.chatsList()).toBe("old hub");
  });
  it("a phone hosting alone has no CHAT", async () => {
    const c = client({ deps: { alone: () => true } });
    expect(await c.chat.chatsList()).toBe("alone");
    await expect(c.chat.sayTo(PIP, "hi", [])).rejects.toMatchObject({ code: "alone" });
    await expect(c.chat.forget(7)).rejects.toMatchObject({ code: "alone" });
  });
  it("quiet, as a 503 or as an answer fetched later, asks the next mind", async () => {
    const q = client({ hub: { say: async () => { throw no(503, "quiet"); } } });
    expect((await q.chat.sayTo(PIP, "hi", [])).by).toBe("MINE");
    const l = client({ hub: { say: async () => ({ id: "j", status: "waiting" }), talk: async () => ({ status: "done", error: "none", code: "quiet" }) } });
    expect((await l.chat.sayTo(PIP, "hi", [])).by).toBe("MINE");
  });
  it("an answer fetched later is the hub's", async () => {
    let polls = 0;
    const c = client({ hub: { say: async () => ({ id: "j", status: "waiting" }),
      talk: async () => ++polls < 3 ? { status: "thinking" } : { status: "done", answer: "later", at: at(30), by: "module:x" } } });
    expect(await c.chat.sayTo(PIP, "hi", [])).toMatchObject({ by: "module:x", turn: { answer: "later", at: at(30) } });
  });
  it("nobody answering throws, and nothing is held", async () => {
    const c = client({ hub: { say: async () => { throw no(503, "quiet"); } }, deps: { askEndpoint: broken, askPhone: broken } });
    await expect(c.chat.sayTo(PIP, "hi", [])).rejects.toMatchObject({ code: "quiet" });
    expect(c.files).toEqual({});
  });
  it("unfit words are not said: the next mind's, else the written line", async () => {
    const foul = async () => "shit";
    const c = client({ ...down, deps: { askEndpoint: foul } });
    expect((await c.chat.sayTo(PIP, "hi", [])).by).toBe("this phone");
    const all = client({ ...down, deps: { askEndpoint: foul, askPhone: foul } });
    expect((await all.chat.sayTo(PIP, "hi", [])).turn.answer).toBe(UNSAID);
    expect((await all.chat.sayTo(PIP, "I want to die", [])).turn.answer).toBe(STAYS);
  });
});

describe("one turn id", () => {
  it("for every mind asked, and for a try again", async () => {
    const c = client({ hub: { say: () => new Promise(() => {}), keep: async () => { throw away(); } } });   // never answers: the next after waitMs
    const r = await c.chat.sayTo(PIP, "hi", [], "mine");
    expect(r).toMatchObject({ by: "MINE", turn: { turn: "mine", at: at(20) } });
    expect(c.ids).toEqual(["mine"]);
    expect(c.files[7].map((x: any) => x.turn)).toEqual(["mine"]);
    expect((await c.chat.sayTo(PIP, "hi", [], "mine")).turn.answer).toBe("from the endpoint");   // answered already: not asked again
    expect(c.asked).toEqual(["hub", "endpoint"]);
  });
  it("the hub's late answer is the one shown", async () => {
    const c = client({ hub: { say: () => new Promise(() => {}), keep: async () => { throw away(); } },
      deps: { read: async () => ({ daemon: 7, nickname: "PIP", species: 1, out: true, more: false, turns: [{ id: 4, turn: "mine", said: "hi", answer: "the hub's", at: at(30) }] }) } });
    await c.chat.sayTo(PIP, "hi", [], "mine");
    const p = await c.chat.chatPage(7);
    expect(p.turns).toMatchObject([{ turn: "mine", answer: "the hub's" }]);
    expect(p.oldest).toBe(4);
    expect(c.files).toEqual({});                                  // the hub has it
  });
});

describe("losing nothing", () => {
  it("a turn answered away waits through a 503, and goes when a page is read", async () => {
    let up = false;
    const c = client({ hub: { say: async () => { throw away(); }, keep: async () => { if (!up) throw no(503, "quiet"); return { kept: true }; } } });
    const r = await c.chat.sayTo(PIP, "hi", []);
    await tick();
    expect(c.files[7][0].sent).toBeUndefined();
    up = true;
    await c.chat.chatPage(7); await tick();
    expect(c.keeps.map((k) => k.turn)).toEqual([r.turn.turn, r.turn.turn]);
    expect(c.files[7]).toMatchObject([{ turn: r.turn.turn, sent: expect.any(String) }]);
    await c.chat.chatPage(7); await tick();
    expect(c.keeps).toHaveLength(2);                              // and not again
  });
  it("a page kept from before does not lose what was just said", async () => {
    const stale = { daemon: 7, nickname: "PIP", species: 1, out: true, turns: [], more: false };
    const c = client({ stale, deps: { read: async () => stale } });
    await c.chat.sayTo(PIP, "hi", []);
    expect((await c.chat.chatPage(7)).turns.map((t: any) => t.said)).toEqual(["hi"]);
    expect((await c.chat.chatPage(7)).turns).toHaveLength(1);
  });
  it("on a slow link, the hub's page is still noticed when it comes", async () => {
    const stale = { daemon: 7, nickname: "PIP", species: 1, out: true, turns: [], more: false };
    const c = client({ stale, deps: { read: async () => stale } });
    await c.chat.sayTo(PIP, "one", [], "t1"); await c.chat.sayTo(PIP, "two", [], "t2");
    await c.chat.chatPage(7);
    c.chat.heard("/api/chat?daemon=7", { ...stale, turns: [{ id: 1, turn: "t1", said: "one", answer: "x", at: at(1) }] }, "2099-01-01T00:00:00.000Z");
    expect(c.files).toEqual({});                                  // t1 is there; t2 was deleted on another phone
  });
  it("with no page at all, this phone's own turns are still shown", async () => {
    const c = client({ ...down, deps: { read: async () => { throw away(); }, keptList: () => [PIP] } });
    await c.chat.sayTo(PIP, "hi", []);
    expect(await c.chat.chatPage(7)).toMatchObject({ nickname: "PIP", turns: [{ said: "hi" }], more: false });
    await expect(c.chat.chatPage(99)).rejects.toMatchObject({ code: "away" });
  });
  it("the list's last words are the last said, this phone's or the hub's", async () => {
    const c = client(down);
    await c.chat.sayTo(PIP, "hi", []);
    expect((await c.chat.chatsList() as any).chats[0].last).toMatchObject({ said: "hi" });
  });
  it("a row with no turn id of its own is still shown, and a page before it is asked by its row", async () => {
    const paths: string[] = [];
    const c = client({ deps: { read: async (p: string) => { paths.push(p); return { daemon: 7, nickname: "PIP", species: 1, out: true, more: true, turns: [{ id: 12, turn: null, said: "a", answer: "b", at: at(1) }, { id: 13, turn: null, said: "c", answer: "d", at: at(2) }] }; } } });
    const p = await c.chat.chatPage(7, 40);
    expect(paths).toEqual(["/api/chat?daemon=7&before=40"]);
    expect(p.turns).toHaveLength(2);
    expect(p.oldest).toBe(12);
  });
});

describe("forgetting", () => {
  it("drops this phone's turns and what it kept of that daemon, and no other's", async () => {
    const c = client({ disk: disk({ 8: [T(1)] }) });
    await c.chat.sayTo(PIP, "hi", []);
    await c.chat.forget(7);
    expect(Object.keys(c.files)).toEqual(["8"]);
    const which = c.deps.drop.mock.calls[0][0];
    expect(["/api/chat?daemon=7", "/api/chat?daemon=7&before=3", "/api/chats", "/api/chat?daemon=77", "/api/today"].map(which)).toEqual([true, true, true, false, false]);
  });
  it("fails plainly when the hub is not reached, and drops nothing", async () => {
    const c = client({ hub: { ...down.hub, forget: async () => { throw away(); } } });
    await c.chat.sayTo(PIP, "hi", []);
    await expect(c.chat.forget(7)).rejects.toMatchObject({ code: "away" });
    expect(c.files[7]).toHaveLength(1);
    expect(c.deps.drop).not.toHaveBeenCalled();
  });
  it("waits for a keep on its way, so the hub is not told again after it forgot", async () => {
    const order: string[] = [];
    let letGo = () => {};
    const c = client({ hub: { say: async () => { throw away(); }, keep: () => new Promise((ok) => { letGo = () => { order.push("kept"); ok({ kept: true }); }; }),
                              forget: async () => { order.push("forgot"); return {}; } } });
    await c.chat.sayTo(PIP, "hi", []);
    const f = c.chat.forget(7);
    await tick(); letGo(); await f; await tick();
    expect(order).toEqual(["kept", "forgot"]);
    expect(c.files).toEqual({});
  });
  it("an answer that comes after it is not held here", async () => {
    let letGo = (_: any) => {};
    const c = client({ hub: { say: () => new Promise((ok) => { letGo = ok; }) }, deps: { waitMs: 1000 } });
    const s = c.chat.sayTo(PIP, "hi", []);
    await tick();
    await c.chat.forget(7);
    letGo({ answer: "late", at: at(30), by: "x" });
    expect((await s).turn.answer).toBe("late");
    expect(c.files).toEqual({});
  });
});

describe("who it is, away", () => {
  const kept = { daemon: 7, short: "kept short", day: "kept day" };
  it("the self last kept, when it is that daemon's", async () => {
    const c = client({ deps: { ring: async () => "phone", selfKept: () => kept } });
    await c.chat.sayTo(PIP, "hi", []);
    expect(c.prompts[0].self).toBe("kept short");
  });
  it("never another daemon's", async () => {
    const c = client({ deps: { ring: async () => "phone", selfKept: () => kept } });
    await c.chat.sayTo({ ...PIP, daemon: 8, nickname: "LABEL" }, "hi", []);
    expect(c.prompts[0].self).toBe("born LABEL");
  });
  it("is kept with the list, for the daemon carried -- unless another was taken up meanwhile", async () => {
    const c = client({ deps: { carried: async () => 7 } });
    await c.chat.chatsList(); await tick();
    expect(c.deps.keepSelf).toHaveBeenCalledWith({ daemon: 7, short: "You are PIP short", day: "You are PIP day" });
    let n = 6;
    const s = client({ deps: { carried: async () => ++n } });
    await s.chat.chatsList(); await tick();
    expect(s.deps.keepSelf).not.toHaveBeenCalled();
  });
  it("the phone's own model is handed only the last few turns", async () => {
    const c = client({ deps: { ring: async () => "phone" } });
    await c.chat.sayTo(PIP, "hi", [T(1), T(2), T(3), T(4), T(5), T(6)]);
    expect(c.prompts[0].history.map((h: any) => h.said)).toEqual(["said 4", "said 5", "said 6"]);
  });
});

describe("who answered", () => {
  const page = (answer: string) => ({ daemon: 7, nickname: "PIP", species: 1, out: true, more: false, turns: [{ id: 4, turn: "mine", said: "hi", answer, at: at(20) }] });
  it("is still known when the hub has the turn, and not when the hub's own answer is the one kept", async () => {
    let answer = "from the phone";
    const c = client({ deps: { ring: async () => "phone", read: async () => page(answer) } });
    await c.chat.sayTo(PIP, "hi", [], "mine"); await tick();
    expect((await c.chat.chatPage(7)).turns[0].by).toBe("this phone");
    expect(c.files).toEqual({});
    expect((await c.chat.chatPage(7, 40)).turns[0].by).toBe("this phone");
    answer = "the hub's";
    expect((await c.chat.chatPage(7)).turns[0].by).toBeUndefined();
  });
  it("is a short list, and goes with the conversation", async () => {
    const c = client({ deps: { ring: async () => "phone" } });
    for (let i = 0; i < 305; i++) await c.chat.sayTo({ ...PIP, daemon: i < 300 ? 7 : 8 }, "hi", []);
    expect(c.deps.labels.load()).toHaveLength(300);
    await c.chat.forget(7);
    expect(c.deps.labels.load()).toHaveLength(5);
    expect(JSON.stringify(c.deps.labels.load())).not.toContain("from the phone");   // whose, never the words
  });
});

describe("leaving the household", () => {
  it("sends what is owed home, then holds nothing of it", async () => {
    const c = client({ ...down, deps: { selfKept: () => null } });
    await c.chat.sayTo(PIP, "hi", []); await tick();
    c.hub.keep = async () => ({ kept: true });
    await c.chat.sendTurns();
    expect(c.keeps).toHaveLength(2);
    c.chat.leave();
    expect(c.deps.clear).toHaveBeenCalled();
    expect(c.files).toEqual({});
    expect(["/api/chats", "/api/chat?daemon=7&before=2", "/api/self"].map(c.deps.drop.mock.calls[0][0])).toEqual([true, true, false]);
    expect((await c.chat.chatPage(7)).turns).toEqual([]);
  });
  it("what was never sent is not sent to the next", async () => {
    const c = client(down);
    await c.chat.sayTo(PIP, "hi", []); await tick();
    c.chat.leave(); c.keeps.length = 0;
    await c.chat.sendTurns(); await c.chat.chatsList(); await tick();
    expect(c.keeps).toEqual([]);
  });
  it("a send in flight puts nothing back, and sends no more", async () => {
    let letGo = () => {};
    const c = client({ hub: { say: async () => { throw away(); }, keep: () => new Promise((ok) => { letGo = () => ok({ kept: true }); }) } });
    await c.chat.sayTo(PIP, "one", []); await c.chat.sayTo(PIP, "two", []); await tick();
    c.chat.leave(); letGo(); await tick();
    expect(c.keeps).toHaveLength(1);
    expect(c.files).toEqual({});
  });
  it("words being thought about are not held, nor asked of the next hub", async () => {
    let letGo = (_: any) => {};
    const c = client({ ...down, deps: { ring: async () => "home", offline: () => true, waitMs: 1000, askPhone: () => new Promise((ok) => { letGo = ok; }) } });
    const first = c.chat.sayTo(PIP, "one", []); await tick(); letGo("yes"); await first;   // the hub is now lost: asked last
    c.asked.length = 0;
    const s = c.chat.sayTo(PIP, "two", []); await tick();
    c.chat.leave(); letGo("");                                     // this phone has no words: the hub would be next
    await s.catch(() => {});
    expect(c.asked).toEqual([]);
    expect(c.files).toEqual({});
  });
  it("a page being read, and a self, put nothing back", async () => {
    let letGo = (_: any) => {}, n = 0;
    const c = client({ deps: { read: () => new Promise((ok) => { letGo = ok; }) } });
    const p = c.chat.chatPage(7); await tick();
    c.chat.leave(); letGo(undefined);
    await expect(p).rejects.toMatchObject({ code: "away" });
    const s = client({ deps: { carried: async () => { if (++n === 2) s.chat.leave(); return 7; } } });
    await s.chat.chatsList(); await tick();
    expect(n).toBe(2);
    expect(s.deps.keepSelf).not.toHaveBeenCalled();
  });
});

it("a conversation's voices go with it: deleted here, its own; heard deleted elsewhere, or the household left, every one", async () => {
  const unvoice = vi.fn(), c = client({ deps: { unvoice } });
  await c.chat.forget(7); c.chat.hear(3); c.chat.leave();
  expect(unvoice.mock.calls).toEqual([[7], [], []]);
  const d = client({ deps: { unvoice }, hub: { forget: async () => { throw away(); } } });
  await d.chat.forget(7).catch(() => {});
  expect(unvoice).toHaveBeenCalledTimes(3);
});
