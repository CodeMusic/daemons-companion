// C-795: CHAT's screens, the part that is not drawing -- a conversation as it is shown and kept (app/state/chatRoom.ts), what
// the screens say (app/state/chatWords.ts), and one sound at a time (app/sound/oneSound.ts).
import { describe, expect, it } from "vitest";

const app = (f: string) => import(/* @vite-ignore */ new URL(`../../app/${f}`, import.meta.url).pathname) as Promise<any>;
const { ChatRoom, SAID_MOST } = await app("state/chatRoom.ts");
const W = await app("state/chatWords.ts");
const { OneSound } = await app("sound/oneSound.ts");
const { playing, LOAD_MS } = await app("sound/playing.ts");

const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 12, n)).toISOString();
const T = (n: number, more: object = {}) => ({ turn: `t${n}`, said: `said ${n}`, answer: `answer ${n}`, at: at(n), ...more });
const PIP = { daemon: 7, nickname: "PIP", species: 1, level: 5, out: true };
const pageOf = (turns: any[], o: object = {}) => ({ nickname: "PIP", species: 1, out: true, turns, more: false, oldest: null, ...o });
const no = (code: string, message = "") => Object.assign(new Error(message), { code });
const tick = () => new Promise((ok) => setTimeout(ok, 2));
const gate = <T,>() => { let yes!: (v: T) => void, bad!: (e: unknown) => void; const p = new Promise<T>((a, b) => { yes = a; bad = b; }); return { p, yes, bad }; };

function room(o: any = {}, who: any = PIP, begun = false, kept: Record<number, any> = {}) {
  const said: any[] = [];
  let n = 0;
  const deps = {
    page: async () => pageOf([]), forget: async () => {}, id: () => `id${++n}`, onPhone: true, now: () => at(30 + n),
    load: (d: number) => kept[d] ?? null, keep: (d: number, k: any) => { if (k) kept[d] = JSON.parse(JSON.stringify(k)); else delete kept[d]; },
    say: async (w: any, text: string, history: any[], turn: string) => { said.push({ text, turn, history: history.map((t) => t.turn) }); return { turn: { turn, said: text, answer: `re: ${text}`, at: at(40 + said.length) } }; },
    ...o,
  };
  const r = new ChatRoom(who, begun, deps);
  return { r, said, kept, deps, now: () => r.look() as any, ids: () => r.look().turns.map((t: any) => t.turn) };
}

describe("a conversation", () => {
  it("is new where nothing was said, at once; and read first where something was", async () => {
    expect(room().now().is).toBe("new");
    const x = room({ page: async () => pageOf([T(1)]) }, PIP, true);
    expect(x.now().is).toBe("reading");
    await x.r.refresh();
    expect(x.now().is).toBe("talk");
  });
  it("says why it could not be read, and shows nothing as new that has begun", async () => {
    const x = room({ page: async () => { throw no("away"); } }, PIP, true);
    await x.r.refresh();
    expect(x.now()).toMatchObject({ is: "stuck", why: expect.stringContaining("cannot be reached") });
  });
  it("shows what was typed at once, thinking, and then its answer", async () => {
    const g = gate<any>(), x = room({ say: () => g.p });
    x.r.type(" hi there ");
    expect(x.r.send()).toBe(true);
    expect(x.now()).toMatchObject({ is: "talk", draft: "", thinking: "id1", turns: [{ turn: "id1", said: "hi there", answer: null }] });
    x.r.type("more");
    expect(x.r.send()).toBe(false);                                   // one at a time; what is typed meanwhile stays
    g.yes({ turn: { turn: "id1", said: "hi there", answer: "hello", at: at(50) } });
    await tick();
    expect(x.now()).toMatchObject({ thinking: null, draft: "more", turns: [{ turn: "id1", answer: "hello" }] });
    expect(x.kept[7]).toEqual({ draft: "more", unsaid: [] });
  });
  it("sends nothing of spaces, and nothing to one at home", () => {
    const x = room(); x.r.type("  \n");
    expect(x.r.send()).toBe(false);
    const y = room({}, { ...PIP, out: false }); y.r.type("hi");
    expect(y.r.send()).toBe(false);
  });
  it("a failure keeps the words and says why; tried again, the same id and the same words", async () => {
    const tried: any[] = [];
    const x = room({ say: async (_w: any, text: string, _h: any, turn: string) => { tried.push([text, turn]); if (tried.length === 1) throw no("quiet"); return { turn: { turn, said: text, answer: "yes", at: at(50) } }; } });
    x.r.type("are you there?"); x.r.send();
    await tick();
    expect(x.now()).toMatchObject({ thinking: null, turns: [{ said: "are you there?", answer: null, why: "PIP did not answer just now." }] });
    expect(x.kept[7].unsaid).toHaveLength(1);
    x.r.again("id1");
    expect(x.now().turns[0].why).toBeUndefined();
    await tick();
    expect(tried).toEqual([["are you there?", "id1"], ["are you there?", "id1"]]);
    expect(x.now().turns).toEqual([{ turn: "id1", said: "are you there?", answer: "yes", at: at(50) }]);
    expect(x.kept[7]).toBeUndefined();
  });
  it("one that failed can go back in the box, before what is there", async () => {
    const x = room({ say: async () => { throw no("quiet"); } });
    x.r.type("one"); x.r.send(); await tick();
    x.r.type("two"); x.r.edit("id1");
    expect(x.now()).toMatchObject({ draft: "one\ntwo", turns: [], is: "new" });
  });
  it("gone home mid-conversation: the words back in the box, and nothing more to be sent", async () => {
    const x = room({ say: async () => { throw no("home"); } });
    x.r.type("wait for me"); x.r.send(); await tick();
    expect(x.now()).toMatchObject({ draft: "wait for me", turns: [], thinking: null, who: { out: false } });
    expect(x.kept[7]).toEqual({ draft: "wait for me", unsaid: [] });
    expect(x.r.send()).toBe(false);
  });
  it("keeps what is past the most that can be said at once", async () => {
    const x = room(); x.r.type("a".repeat(SAID_MOST) + "the rest"); x.r.send();
    expect(x.now().draft).toBe("the rest");
    await tick();
    expect(x.said[0].text).toHaveLength(SAID_MOST);
  });
  it("comes back as it was when the app is opened again: the draft, and what was never answered", async () => {
    const kept = {}, x = room({ say: () => new Promise(() => {}) }, PIP, false, kept);
    x.r.type("hello?"); x.r.send(); x.r.type("half a th");
    const y = room({ page: async () => pageOf([]) }, PIP, false, kept);
    expect(y.now()).toMatchObject({ draft: "half a th", thinking: null, turns: [{ turn: "id1", said: "hello?", why: "This was not answered." }] });
    const z = room({ page: async () => pageOf([T(1, { turn: "id1", said: "hello?" })]) }, PIP, false, kept);
    await z.r.refresh();                                              // the hub had answered it after all
    expect(z.now().turns).toEqual([T(1, { turn: "id1", said: "hello?" })]);
    expect(kept).toEqual({ 7: { draft: "half a th", unsaid: [] } });
  });
  it("dictated words go after what is there", () => {
    const x = room(); x.r.add("hello"); x.r.add(" there "); x.r.add(" ");
    expect(x.now().draft).toBe("hello there");
  });
  it("gives the history it has, never one that failed", async () => {
    const x = room({ page: async () => pageOf([T(1), T(2)]) }); await x.r.refresh();
    x.r.type("hi"); x.r.send(); await tick();
    expect(x.said[0].history).toEqual(["t1", "t2"]);
  });
});

describe("its pages", () => {
  it("one deleted elsewhere is gone from here, but not what was never answered", async () => {
    let p = pageOf([T(1), T(2)]);
    const x = room({ page: async () => p, say: async () => { throw no("quiet"); } }); await x.r.refresh();
    x.r.type("hi"); x.r.send(); await tick();
    p = pageOf([]);
    await x.r.refresh();
    expect(x.ids()).toEqual(["id1"]);
  });
  it("an answer that comes while a page is on its way is not lost by it", async () => {
    const g = gate<any>(), x = room({ page: () => g.p });
    const read = x.r.refresh();
    x.r.type("hi"); x.r.send(); await tick();
    g.yes(pageOf([T(1)])); await read;
    expect(x.ids()).toEqual(["t1", "id1"]);
  });
  it("the older of two reads, landing last, changes nothing", async () => {
    const a = gate<any>(), b = gate<any>(), q = [a, b], x = room({ page: () => q.shift()!.p });
    const one = x.r.refresh(), two = x.r.refresh();
    b.yes(pageOf([T(1), T(2)])); await two;
    a.yes(pageOf([T(1)])); await one;
    expect(x.ids()).toEqual(["t1", "t2"]);
  });
  it("earlier ones come on request, and stay as the newest is read again", async () => {
    let newest = pageOf([T(3), T(4)], { more: true, oldest: 3 });
    const x = room({ page: async (_d: number, before?: number) => (before === 3 ? pageOf([T(1), T(2)], { oldest: 1 }) : newest) });
    await x.r.refresh();
    expect(x.now().more).toBe(true);
    await x.r.earlier();
    expect(x.ids()).toEqual(["t1", "t2", "t3", "t4"]);
    expect(x.now().more).toBe(false);
    newest = pageOf([T(4), T(5)], { more: true, oldest: 4 });         // one more, and one slid off it
    await x.r.refresh();
    expect(x.ids()).toEqual(["t1", "t2", "t3", "t4", "t5"]);
    expect(x.now().more).toBe(false);
    newest = pageOf([T(9)], { more: true, oldest: 9 });               // nothing it knows: not joined across a gap
    await x.r.refresh();
    expect(x.ids()).toEqual(["t9"]);
    expect(x.now().more).toBe(true);
  });
  it("a page that could not be had can be asked for again", async () => {
    let bad = true;
    const x = room({ page: async (_d: number, before?: number) => { if (before && bad) throw no("away"); return before ? pageOf([T(1)]) : pageOf([T(2)], { more: true, oldest: 2 }); } });
    await x.r.refresh(); await x.r.earlier();
    expect(x.now()).toMatchObject({ more: true, reading: false, noEarlier: "The hub cannot be reached.", why: null });
    const again = x.r.earlier();
    expect(x.now()).toMatchObject({ reading: true, noEarlier: null });
    await again;
    expect(x.now().noEarlier).toBe("The hub cannot be reached.");
    await x.r.refresh();                                              // the hub is there again
    expect(x.now()).toMatchObject({ more: true, noEarlier: null });
    bad = false; await x.r.earlier();
    expect(x.ids()).toEqual(["t1", "t2"]);
    expect(x.now().noEarlier).toBeNull();
  });
  it("says whether it is home, as the page does, and its name as it is now", async () => {
    const x = room({ page: async () => pageOf([T(1)], { out: false, nickname: "PIPPA" }) }); await x.r.refresh();
    expect(x.now().who).toMatchObject({ out: false, nickname: "PIPPA", level: 5 });
  });
});

describe("leaving the companion", () => {
  it("says what would be lost, and nothing of it when nothing would", () => {
    expect(W.leaveSaid(0)).toBe("Everything stays on the companion");
    expect(W.leaveSaid(1)).toMatch(/^1 message in CHAT has not reached the companion, and will be lost/);
    expect(W.leaveSaid(3)).toMatch(/^3 messages in CHAT have not reached the companion, and will be lost/);
  });
  it("counts a message once, whether it is owed, unanswered, or both", () => {
    const kept = [{ draft: "x", unsaid: [{ turn: "a" }, { turn: "b" }] }, { draft: "only" }, null, "rot"];
    expect(W.unsent(["a", "c"], kept)).toBe(3);
    expect(W.unsent([], [])).toBe(0);
  });
});

describe("one answered after all", () => {
  it("found on an earlier page, it is its answer that is shown, and it is not owed any more", async () => {
    const kept = { 7: { draft: "", unsaid: [{ turn: "t1", said: "said 1", at: at(1), why: "no" }] } };
    const x = room({ page: async (_d: number, before?: number) => (before ? pageOf([T(1)]) : pageOf([T(5)], { more: true, oldest: 5 })) }, PIP, true, kept);
    await x.r.refresh();
    expect(x.now().turns[0]).toMatchObject({ turn: "t1", answer: null });
    await x.r.earlier();
    expect(x.now().turns[0]).toMatchObject({ turn: "t1", answer: "answer 1" });
    expect(x.now().turns[0].why).toBeUndefined();
    expect(x.kept[7]).toBeUndefined();
  });
  it("read while it was still being waited for, its words are shown, and are not put back in the box", async () => {
    const g = gate<any>(), x = room({ say: () => g.p, page: async () => pageOf([{ turn: "id1", said: "hi", answer: "hello", at: at(30) }]) });
    x.r.type("hi"); x.r.send();
    await x.r.refresh();
    expect(x.now()).toMatchObject({ thinking: "id1", turns: [{ turn: "id1", answer: "hello" }] });
    expect(W.drawnAs(x.now().turns[0], true)).toBe("answer");           // never the dots and the answer both
    g.bad(no("home"));
    await tick();
    expect(x.now()).toMatchObject({ thinking: null, draft: "" });
  });
  it("dots while there is no answer and it is thought about; why not, when it is not", () => {
    expect(W.drawnAs({ answer: null }, true)).toBe("dots");
    expect(W.drawnAs({ answer: null }, false)).toBe("failed");
    expect(W.drawnAs({ answer: "yes" }, false)).toBe("answer");
  });
});

describe("deleted", () => {
  it("is all gone here, and a page read before it does not bring it back", async () => {
    const g = gate<any>(), pages = [Promise.resolve(pageOf([T(1)], { more: true, oldest: 1 })), g.p], x = room({ page: () => pages.shift()! }, PIP, true);
    await x.r.refresh();
    const late = x.r.refresh();
    await x.r.forget();
    g.yes(pageOf([T(1)])); await late;
    expect(x.now()).toMatchObject({ is: "new", turns: [], more: false });
  });
  it("is all still here when the hub would not", async () => {
    const x = room({ page: async () => pageOf([T(1)]), forget: async () => { throw no("away"); } }); await x.r.refresh();
    await expect(x.r.forget()).rejects.toMatchObject({ code: "away" });
    expect(x.ids()).toEqual(["t1"]);
  });
  it("a household left: an answer that comes after keeps nothing", async () => {
    const g = gate<any>(), x = room({ say: () => g.p });
    x.r.type("hi"); x.r.send();
    x.r.close(); delete x.kept[7];
    g.bad(no("quiet")); await tick();
    expect(x.kept).toEqual({});
  });
});

describe("what CHAT says", () => {
  const C = (o: object = {}) => ({ nickname: "PIP", level: 5, out: true, last: null, ...o });
  it("a row: the last line, or hello", () => {
    expect(W.lastLine(C())).toBe("Say hello");
    expect(W.lastLine(C({ last: { answer: "one\n\ntwo " } }))).toBe("one two");
    expect(W.rowSaid(C({ out: false, last: { answer: "bye" } }))).toBe("PIP, home in the game. bye");
  });
  it("those out, then those home", () => {
    const l = [C({ nickname: "A", out: false }), C({ nickname: "B" }), C({ nickname: "C" })], s = W.inOrder(l);
    expect([s.out.map((c: any) => c.nickname), s.home.map((c: any) => c.nickname)]).toEqual([["B", "C"], ["A"]]);
  });
  it("why, for each kind of no", () => {
    const why = (code: string, o: object = {}, phone = true) => W.whyNot({ code, ...o }, "PIP", phone);
    const all = ["home", "gone", "old hub", "alone", "refused", "away", "quiet"].map((c) => why(c));
    expect(new Set(all).size).toBe(7);
    expect(why("refused", { status: 401 })).toContain("Pair");
    expect(why("quiet", { message: "This phone cannot think for itself: x." })).toBe("This phone cannot think for itself: x.");
    expect(why("quiet", { message: "ECONNREFUSED" })).not.toContain("ECONN");
    expect(why("away", {}, false)).not.toContain("phone");
  });
  it("home, instead of the box; and that what was written is kept", () => {
    expect(W.readOnly("PIP", false, "")).not.toContain("kept");
    expect(W.readOnly("PIP", false, "hi")).toContain("kept");
    expect(W.readOnly("PIP", true, "")).toContain("save");
  });
  it("VoiceOver hears who speaks, and DAY-mons", () => {
    expect(W.saidBy("You", "hi")).toBe("You: hi");
    expect(W.saidBy("PIP", "a daemon")).toBe("PIP: a daymon");
  });
  it("by this iPhone, only when it was", () => {
    expect(W.answeredBy("this phone", "iPhone")).toBe("Answered by this iPhone");
    expect([W.answeredBy("the Tiiny", "iPhone"), W.answeredBy(undefined, "iPhone")]).toEqual([null, null]);
  });
  it("a day's heading once a day", () => {
    const d = (n: number, h = 12) => ({ at: new Date(2026, 11, n, h).toISOString() });
    expect(W.dayHeads([d(1), d(7), d(8, 1), d(8, 23)], new Date(2026, 11, 8, 23, 30))).toEqual([expect.stringMatching(/1/), "Yesterday", "Today", null]);
  });
  it("sings of the last thing said, and of hello with nothing", () => {
    expect(W.singAbout([])).toBe("saying hello");
    expect(W.singAbout([T(1, { said: "the\nsea" }), T(2, { answer: null })])).toBe("the sea");
  });
  it("draws a sprite's pixels whole", () => {
    expect([W.crisp(44, 3), W.crisp(44, 1), W.crisp(300, 2)]).toEqual([128 / 3, 44, 288]);
  });
});

describe("one sound at a time", () => {
  const until = () => { const g = gate<void>(); return { ...g, stopped: 0 }; };
  it("made, heard, over", async () => {
    const s = new OneSound(), g = until();
    const p = s.toggle("a", async (h: any) => { h.begun("la"); await g.p; });
    expect(s.look().on).toEqual({ key: "a", doing: "sounding", words: "la" });
    g.yes(); await p;
    expect(s.look()).toEqual({ on: null, failed: null });
  });
  it("asked for again, it stops; another stops it", async () => {
    const s = new OneSound(); let stopped = 0;
    const long = async (h: any) => { h.onStop(() => { stopped++; }); await new Promise(() => {}); };
    void s.toggle("a", long); void s.toggle("a", long);
    expect([stopped, s.look().on]).toEqual([1, null]);
    void s.toggle("a", long); void s.toggle("b", long);
    expect([stopped, s.look().on?.key]).toEqual([2, "b"]);
  });
  it("one stopped while it was being made never sounds", async () => {
    const s = new OneSound(), g = gate<void>(); let stopped = 0, still: boolean | null = null;
    const p = s.toggle("a", async (h: any) => { await g.p; still = h.still(); h.onStop(() => { stopped++; }); h.begun(); });
    s.stop(); g.yes(); await p;
    expect([still, stopped, s.look().on]).toEqual([false, 1, null]);
  });
  it("says why it could not be, until the next", async () => {
    const s = new OneSound();
    await s.toggle("a", async () => { throw new Error("no voice"); });
    expect(s.look()).toEqual({ on: null, failed: { key: "a", why: "no voice" } });
    await s.toggle("b", async () => {});
    expect(s.look().failed).toBeNull();
  });
  it("waits for what must be over first, and is not made if it is stopped meanwhile", async () => {
    const s = new OneSound(), g = gate<void>(), did: string[] = [];
    s.before.add(() => g.p.then(() => { did.push("recording over"); }));
    const a = s.toggle("a", async () => { did.push("made"); });
    expect(s.look().on).toMatchObject({ key: "a", doing: "making" });
    g.yes(); await a;
    expect(did).toEqual(["recording over", "made"]);
    const h = gate<void>(); s.before.clear(); s.before.add(() => h.p);
    const b = s.toggle("b", async () => { did.push("b"); });
    s.stop(); h.yes(); await b;
    expect(did).not.toContain("b");
  });
  it("one stopped from outside is over; one only waiting for more of itself is not, yet", () => {
    const go = { playing: true, buffering: false }, off = { playing: false, buffering: false };
    const r = playing(0);
    expect([r({ ...off, at: 0 }, 100), r({ ...go, at: 0.1 }, 200), r({ ...go, at: 1 }, 1000)]).toEqual(["loading", "begun", "going"]);
    expect(r({ ...off, at: 1 }, 2000)).toBe("going");
    expect(r({ ...go, at: 1.2 }, 4500)).toBe("going");                  // a short call declined: it goes on
    expect(r({ playing: false, buffering: true, at: 1.2 }, 12_000)).toBe("going");
    expect(r({ ...off, at: 1.2 }, 12_100)).toBe("stopped");
    expect(playing(0)({ ...off, at: 0 }, LOAD_MS + 1)).toBe("failed");
  });
});
