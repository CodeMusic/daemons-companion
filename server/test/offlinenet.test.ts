// C-802: what app/platform/net.ts does when the companion is slow, away or silent, run here as a phone runs it (Android:
// no widget) and as the site does -- the kept page shown and then made fresh, a setting changed twice away going home as
// one, the relay's "not answering", the site's time limit -- and app/platform/useApi.ts's polls asking one at a time.
// The harness is chatnet.test.ts's (C-795).
import Module from "node:module";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const on = vi.hoisted(() => ({ OS: "android", kept: new Map<string, string>() }));
vi.mock("../../app/node_modules/react-native", () => ({ Platform: on }));
vi.mock("../../app/node_modules/expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 0, getItemAsync: async (k: string) => on.kept.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { on.kept.set(k, v); }, deleteItemAsync: async (k: string) => { on.kept.delete(k); } }));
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
  vi.resetModules(); on.OS = os; on.kept.clear();
  const n = await import(/* @vite-ignore */ file);
  n.setConnection({ server: "http://home:1", token: "key" });
  return n;
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
let answer: (url: string, init?: any) => Promise<Response>;
beforeEach(() => {
  answer = async () => json({});
  vi.stubGlobal("fetch", async (url: string, init?: any) => (url.includes("/api/version") ? json({}) : answer(url, init)));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
afterAll(() => { (Module as any)._load = load; });
const noWayHome = async () => { throw new TypeError("Network request failed"); };

describe("a phone away from its companion", () => {
  it("shows the page it kept, and says it is away", async () => {
    const n = await net("android");
    n.KEPT.paths["/api/today"] = { day: 1 }; n.KEPT.at = "2026-12-09T00:00:00.000Z";
    answer = noWayHome;
    expect(await n.api("/api/today")).toEqual({ day: 1 });
    expect(n.OFFLINE).toBe("2026-12-09T00:00:00.000Z");
  });
  it("a slow companion: the kept page first, then its answer kept when it comes", async () => {
    const n = await net("android");
    n.KEPT.paths["/api/today"] = { day: 1 };
    let give = (_: Response) => {};
    answer = () => new Promise((ok) => { give = ok; });
    const t0 = Date.now();
    expect(await n.api("/api/today")).toEqual({ day: 1 });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(n.KEPT_FIRST_MS - 50);
    give(json({ day: 2 }));
    await vi.waitFor(() => expect(n.KEPT.paths["/api/today"]).toEqual({ day: 2 }));
    expect(n.OFFLINE).toBeNull();
  });
  it("a setting changed twice away goes home once, carrying both", async () => {
    const n = await net("android");
    answer = noWayHome;
    await expect(n.api("/api/settings", { provider: "a" })).rejects.toThrow(/Kept on this phone/);
    await expect(n.api("/api/settings", { provider: "b", first: "x" })).rejects.toThrow(/Kept on this phone/);
    const held = n.KEPT.queue.filter((q: { path: string }) => q.path === "/api/settings");
    expect(held).toHaveLength(1);
    expect(held[0].body).toMatchObject({ provider: "b", first: "x" });
  });
  it("a refusal is not being away: nothing kept, nothing queued", async () => {
    const n = await net("android");
    answer = async () => json({ error: "no such goal" }, 404);
    await expect(n.api("/api/goal", { id: 9 })).rejects.toThrow(/no such goal/);
    expect([n.KEPT.queue, n.OFFLINE]).toEqual([[], null]);
  });
  it("the relay says the companion is not answering: that reason, and the relay rests", async () => {
    const n = await net("android");
    n.setConnection({ away: "http://relay/x" });
    answer = async (url) => (url.startsWith("http://relay") ? json({ error: "the companion is not answering" }, 502) : noWayHome());
    await expect(n.apiLive("/api/today")).rejects.toMatchObject({ name: "Unreachable", message: "the companion is not answering" });
    expect(n.relayDownUntil).toBeGreaterThan(Date.now());
  });
});

// C-197: with no relay there is no other way to ask, but a talk still waits on a silent home only as long as any request
describe("a talk on a phone with no relay", () => {
  const silent = (init: any) => new Promise<Response>((_, no) => init.signal.addEventListener("abort", () => no(new Error("aborted"))));
  it("fails after a quick question to each address of a home that is silent, never a talk's long wait", async () => {
    const n = await net("android");
    await n.keepTailnet("http://tail:1");
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string, init: any) => { asked.push(url); return silent(init); });
    vi.useFakeTimers();
    let failed: any = null;
    void n.apiLive("/api/ai/talk?async=1", {}).catch((e: Error) => { failed = e; });
    await vi.advanceTimersByTimeAsync(15000);
    expect(failed).toBeNull();
    await vi.advanceTimersByTimeAsync(1500);
    expect(failed).toMatchObject({ name: "Unreachable" });
    expect(asked).toEqual(["http://home:1/api/version", "http://tail:1/api/version"]);
  });
  it("is still given the long wait by a home that answers", async () => {
    const n = await net("android");
    answer = () => new Promise((ok) => setTimeout(() => ok(json({ answer: "hi" })), 30000));
    vi.useFakeTimers();
    const p = n.apiLive("/api/ai/talk", {});
    await vi.advanceTimersByTimeAsync(31000);
    expect(await p).toEqual({ answer: "hi" });
  });
});

describe("the site", () => {
  it("gives up on a companion that hangs, after SITE_WAIT_MS", async () => {
    const n = await net("web");
    answer = (_url, init) => new Promise((_, no) => init.signal.addEventListener("abort", () => no(new Error("aborted"))));
    vi.useFakeTimers();
    const p = n.api("/api/today").catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(n.SITE_WAIT_MS - 1000);
    let done = false; void p.then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toMatchObject({ name: "Unreachable" });
  });
});

it("the site waits on a write as before: a restore answers only when it is done", async () => {
  const n = await net("web");
  let signal: AbortSignal | undefined = new AbortController().signal;
  answer = async (_url, init) => { signal = init.signal; return json({ restored: true }); };
  expect(await n.api("/api/settings/backup/restore", {})).toEqual({ restored: true });
  expect(signal).toBeUndefined();
});

describe("a poll", () => {
  it("asks again only once its last ask has answered, a failed one too", async () => {
    vi.resetModules(); on.OS = "android";
    const { oneAtATime } = await import(/* @vite-ignore */ new URL("../../app/platform/useApi.ts", import.meta.url).pathname);
    let asked = 0, settle = (_ok: boolean) => {};
    const tick = oneAtATime(() => { asked++; return new Promise((ok, no) => { settle = (y) => (y ? ok(1) : no(new Error("down"))); }); });
    tick(); tick(); tick();
    expect(asked).toBe(1);
    settle(false); await new Promise((ok) => setTimeout(ok, 0));
    tick(); tick();
    expect(asked).toBe(2);
    settle(true); await new Promise((ok) => setTimeout(ok, 0));
    tick();
    expect(asked).toBe(3);
  });
});
