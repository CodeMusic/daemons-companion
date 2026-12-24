// C-795: what app/platform/net.ts does for CHAT, run here as a phone runs it (Android: no widget): leaving a household, the
// hub's answer noticed however late, and what was kept let go; and as the site runs it: a hub that is not reached.
import Module from "node:module";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const on = vi.hoisted(() => ({ OS: "android", kept: new Map<string, string>(), order: [] as string[] }));
vi.mock("../../app/node_modules/react-native", () => ({ Platform: on }));
vi.mock("../../app/node_modules/expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 0, getItemAsync: async (k: string) => on.kept.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { on.kept.set(k, v); }, deleteItemAsync: async (k: string) => { on.kept.delete(k); on.order.push(`-${k}`); } }));
vi.mock("../../app/node_modules/expo-file-system", () => ({ Paths: {}, Directory: class {}, File: class { exists = true; create() {} write() {} } }));
vi.mock("../../app/state/dev", () => ({ devRoute: () => null, onSession: () => {} }));

// the phone-only modules net.ts require()s
const load = (Module as any)._load;
const PHONE = { handheld: null, meeting: null, keepInStep: async () => {}, dropCopy: () => {}, forgetKeys: async () => {}, fromCopy: () => null };
// C-696: an Android phone carries a daemon by an id of its own too (widget.ts), with no widget to draw
const WIDGET = { widgetId: async () => null, shareWithWidget: async () => {}, redrawWidget: () => {}, hostAlone: async () => {}, drawAlone: async () => {}, keepForLater: () => {} };
(Module as any)._load = function (name: string, ...rest: unknown[]) { return name === "./widget" ? WIDGET : /^\.\/(handheld|beacon|local|vault)$/.test(name) ? PHONE : load.call(this, name, ...rest); };

const file = new URL("../../app/platform/net.ts", import.meta.url).pathname;
async function net(os: string): Promise<any> {
  vi.resetModules(); on.OS = os; on.kept.clear(); on.order.length = 0;
  const n = await import(/* @vite-ignore */ file);
  n.setConnection({ server: "http://old:1", token: "old-key" });
  return n;
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
let fetched: { url: string; body?: string }[], answer: () => Promise<Response>;
beforeEach(() => {
  fetched = []; answer = async () => json({});
  vi.stubGlobal("fetch", async (url: string, init?: any) => {
    if (url.includes("/api/version")) return json({});            // the tailnet's address, asked for once a run
    fetched.push({ url, body: init?.body });
    return answer();
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
afterAll(() => { (Module as any)._load = load; });
const chats = (p: string) => p.startsWith("/api/chat");

describe("pairing again", () => {
  it("sends home first, then clears, before the pairing goes", async () => {
    const n = await net("android");
    n.leaving.add({ send: async () => { on.order.push("sent"); }, clear: () => { on.order.push("cleared"); } });
    await n.pairAgain();
    expect(on.order.slice(0, 2)).toEqual(["sent", "cleared"]);
    expect(on.order.indexOf("-server")).toBeGreaterThan(1);
    expect(on.order.at(-1)).toBe("cleared");                      // and what came meanwhile
    expect(on.order).toContain("-tailnet");
    expect(n.TAILNET).toBeNull();
  });
  it("does not wait long on a home that does not answer", async () => {
    const n = await net("android");
    let cleared = 0;
    n.leaving.add({ send: () => new Promise(() => {}), clear: () => { cleared++; } });
    vi.useFakeTimers();
    const p = n.pairAgain();
    await vi.advanceTimersByTimeAsync(5000);
    await p;
    expect(cleared).toBe(2);
  });
  it("a request in flight never reaches the next hub", async () => {
    const n = await net("android");
    await n.keepTailnet("http://old-tail:1");
    let fail = (_: Error) => {};
    answer = () => new Promise((_, no) => { fail = no; });
    const p = n.apiLive("/api/chat/keep", { said: "ours" }).catch((e: Error) => e.name);
    await vi.waitFor(() => expect(fetched).toHaveLength(1));
    const left = n.pairAgain(); await left;
    n.setConnection({ server: "http://new:1", token: "new-key", away: "http://new-relay" });
    fail(new Error("cut"));
    expect(await p).toBe("Unreachable");
    expect(fetched.map((f) => f.url)).toEqual(["http://old:1/api/chat/keep"]);
  });
  it("a page in flight is not kept", async () => {
    const n = await net("android");
    let give = (_: Response) => {};
    answer = () => new Promise((ok) => { give = ok; });
    const p = n.api("/api/chat?daemon=7");
    await vi.waitFor(() => expect(fetched).toHaveLength(1));
    n.dropKept(chats); give(json({ turns: ["ours"] })); await p;
    expect(n.KEPT.paths).toEqual({});
  });
});

describe("CHAT's words and the relay", () => {
  let home: string | null, relayed: string[], onHome: () => void;
  const away = async (ring: string | null) => {
    const n = await net("android");
    n.setConnection({ away: "http://relay/x" });
    if (ring) on.kept.set("mind.ring.talk", ring);
    home = null; relayed = []; onHome = () => {};
    vi.stubGlobal("fetch", async (url: string, init?: any) => {
      if (url.startsWith("http://relay")) { relayed.push(JSON.parse(init.body).path); return json({ by: "relay", id: "job1", status: "waiting" }); }
      if (!url.includes("/api/version")) { fetched.push({ url }); onHome(); }
      if (home === null) throw new Error("no way home");
      return json({ by: "home", id: home, status: "waiting" });
    });
    return n;
  };
  const sent = () => relayed.filter((p) => p !== "/api/version");
  const WORDS: [string, unknown?][] = [["/api/chats"], ["/api/chat?daemon=7"], ["/api/chat?daemon=7&before=3"], ["/api/chat/say?async=1", { text: "x" }],
    ["/api/chat/keep", { said: "x" }], ["/api/ai/speak?async=1", { text: "x", personality: 7 }], ["/api/sing/own?async=1", { about: "x", personality: 7 }], [`/api/sung/${"a".repeat(32)}/voice?about=1`],
    ["/api/ai/hear?async=1", { audioBase64: "x", chat: true }]];
  const OTHERS: [string, unknown?][] = [["/api/chat/forget", { daemon: 7 }], ["/api/ai/talk?async=1", { text: "x" }], ["/api/ai/hear", {}], ["/api/ai/speak", { text: "x", daemon: true }], ["/api/today"]];
  for (const ring of ["home", "phone"])
    it(`${ring}: go home or nowhere, and the app is not called offline for it`, async () => {
      for (const known of [false, true]) {                            // known: the relay answered a moment ago
        const n = await away(ring);
        if (known) { await n.apiLive("/api/today"); relayed.length = 0; }
        for (const [p, b] of WORDS) {
          await expect(n.api(p, b)).rejects.toMatchObject({ name: "Unreachable", homeOnly: true });
          await expect(n.apiLive(p, b)).rejects.toMatchObject({ name: "Unreachable" });
        }
        expect([sent(), n.OFFLINE]).toEqual([[], null]);
        for (const [p, b] of OTHERS) await n.apiLive(p, b);
        expect(sent()).toEqual(OTHERS.map(([p]) => p));
        home = "j";
        for (const [p, b] of WORDS) expect(await n.apiLive(p, b)).toMatchObject({ by: "home" });
      }
    });
  it("anywhere, or never chosen: by the relay, as anything is", async () => {
    for (const ring of ["anywhere", null]) {
      const n = await away(ring);
      for (const [p, b] of WORDS) await n.apiLive(p, b);
      expect(sent()).toEqual(WORDS.map(([p]) => p));
    }
  });
  it("what cannot be read is not guessed at", async () => {
    const n = await away("anywhere"), was = on.kept.get;
    on.kept.get = () => { throw new Error("locked"); };
    try { await expect(n.apiLive("/api/chats")).rejects.toMatchObject({ name: "Unreachable" }); } finally { on.kept.get = was; }
    expect(sent()).toEqual([]);
  });
  it("an answer waited for goes by the ring too, however it was asked for", async () => {
    let n = await away("home");
    for (const [p, b] of [["/api/chat/say?async=1", { text: "x" }], ["/api/ai/hear?async=1", { chat: true }]]) {
      home = `job${p}`.replace(/\W/g, ""); await n.apiLive(p, b);
      const job = home;
      home = null; await expect(n.apiLive(`/api/device/talk/${job}`)).rejects.toMatchObject({ name: "Unreachable" });
    }
    await n.apiLive("/api/device/talk/another");                      // a talk's
    expect(sent()).toEqual(["/api/device/talk/another"]);
    n = await away("anywhere");
    await n.apiLive("/api/chat/say?async=1", { text: "x" });
    on.kept.set("mind.ring.talk", "home");
    await expect(n.apiLive("/api/device/talk/job1")).rejects.toMatchObject({ name: "Unreachable" });
    expect(sent()).toEqual(["/api/chat/say?async=1"]);
  });
  it("the ring changed while home is waited on: not by the relay", async () => {
    const n = await away("anywhere");
    onHome = () => on.kept.set("mind.ring.talk", "home");
    await expect(n.apiLive("/api/chat/keep", { said: "x" })).rejects.toMatchObject({ name: "Unreachable" });
    expect(sent()).toEqual([]);
  });
  it("a page that was kept is shown", async () => {
    const n = await away("home");
    n.KEPT.paths["/api/chats"] = { chats: [1] }; n.KEPT.at = "2026-12-08T00:00:00.000Z";
    expect(await n.api("/api/chats")).toEqual({ chats: [1] });
    expect([sent(), n.OFFLINE]).toEqual([[], null]);
  });
});

it("the hub's answer is told of when it comes, though what was kept was shown first", async () => {
  const n = await net("android"), heard: unknown[] = [];
  n.liveHeard.add((path: string, a: unknown) => heard.push([path, a]));
  n.KEPT.paths["/api/chat?daemon=7"] = { turns: [] };
  let give = (_: Response) => {};
  answer = () => new Promise((ok) => { give = ok; });
  expect(await n.api("/api/chat?daemon=7")).toEqual({ turns: [] });
  expect(heard).toEqual([]);
  give(json({ turns: [1] }));
  await vi.waitFor(() => expect(heard).toEqual([["/api/chat?daemon=7", { turns: [1] }]]));
});
it("whom a phone carries, changed here, is known at once: what is said to it next is its", async () => {
  const n = await net("android");
  n.KEPT.paths["/api/devices"] = { devices: [], yours: { personality: 1 } };
  answer = async () => json({ devices: [], yours: { personality: 2 } });
  await n.api("/api/devices/carry", { id: "x", personality: 2 });
  expect(n.KEPT.paths["/api/devices"].yours.personality).toBe(2);
  answer = async () => json({ error: "no" }, 400);
  await n.api("/api/devices/carry", {}).catch(() => {});
  expect(n.KEPT.paths["/api/devices"].yours.personality).toBe(2);
});
it("reached again, what was queued goes", async () => {
  const n = await net("android");
  n.setOffline("2026-12-08T00:00:00.000Z"); n.KEPT.queue.push({ path: "/api/goals", body: {} });
  n.reached();
  expect(n.OFFLINE).toBeNull();
  await vi.waitFor(() => expect(n.KEPT.queue).toEqual([]));
});
it("on the site, a hub that is not reached is Unreachable", async () => {
  const n = await net("web");
  answer = async () => { throw new TypeError("Failed to fetch"); };
  await expect(n.api("/api/chats")).rejects.toMatchObject({ name: "Unreachable" });
});
