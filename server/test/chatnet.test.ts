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
(Module as any)._load = function (name: string, ...rest: unknown[]) { return /^\.\/(handheld|beacon|local|vault)$/.test(name) ? PHONE : load.call(this, name, ...rest); };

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
