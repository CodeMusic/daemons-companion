// The T-Watch Ultra, 2026-11-16: re-paired, the watch showed STARR -- the phone's own widget's daemon. The bridge
// (app/platform/handheld.ts) asked for the board before its HELLO, with no device=, and the app named its widget instead.
import { beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
vi.mock("../../app/node_modules/react-native", () => ({ Platform: { OS: "ios" }, PermissionsAndroid: {} }));   // C-696: Android is asked for Bluetooth
vi.mock("../../app/node_modules/expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: async (k: string) => kept.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { kept.set(k, v); },
  deleteItemAsync: async (k: string) => { kept.delete(k); },
}));
vi.mock("../../app/node_modules/react-native-ble-plx", () => ({ BleManager: class {}, State: {} }));
vi.mock("../../app/node_modules/expo-audio", () => ({ createAudioPlayer: () => ({}), setAudioModeAsync: async () => {} }));
vi.mock("../../app/platform/voiceFile", () => ({ voiceFile: async () => null }));
const W = vi.hoisted(() => ({ here: [] as any[], aloud: [] as string[] }));
vi.mock("../../app/platform/watchTalk", () => ({ answerWatch: async (o: any) => { W.here.push(o); return { heard: "hi", answer: "from the phone", error: null }; } }));
vi.mock("../../app/platform/mind", () => ({ sayHere: (t: string) => { W.aloud.push(t); } }));

// the app's file, by a path the server's typecheck does not follow (it is the app's, checked by the app's own tsc)
const bridge = new URL("../../app/platform/handheld.ts", import.meta.url).pathname;
const { handheld } = await import(/* @vite-ignore */ bridge);
const link = handheld as any;
const asked: string[] = [], said: string[] = [];
const api = async (path: string) => { asked.push(path); return path.includes("/art") ? { artKey: "148" } : { daemon: { name: "EMERGENCE" } }; };

beforeEach(async () => {
  asked.length = 0; said.length = 0; kept.clear();
  link.say = (l: string) => said.push(l);
  link.queue = [];
  await link.start(api);
  await link.unknown();
});

describe("the handheld's bridge names the board, never the phone", () => {
  it("asks nothing for a board that has not said HELLO, and keeps what it sent", async () => {
    await link.handle("ART?");
    await link.sendState();
    await link.handle("TICK 3");
    expect(asked).toEqual([]);
    expect(link.queue.map((q: any) => q.path)).toEqual(["/api/device/ticks"]);
  });
  it("at its HELLO, sends it its own state and picture, and what it sent is asked under its name", async () => {
    await link.handle("TICK 3");
    await link.handle("HELLO 1 t-watch-ultra x t-watch-ultra-f351d4");
    expect(asked).toContain("/api/device/state?via=phone&device=t-watch-ultra-f351d4");
    expect(asked).toContain("/api/device/ticks?device=t-watch-ultra-f351d4");
    expect(asked).toContain("/api/device/art?device=t-watch-ultra-f351d4");
    expect(said.some((l) => l.startsWith("ART "))).toBe(true);
    expect(kept.get("handheld-id")).toBe("t-watch-ultra-f351d4");
    expect(asked.every((p) => /[?&]device=t-watch-ultra-f351d4/.test(p))).toBe(true);
  });
  it("forgets the last board's name and state when another is paired", async () => {
    await link.handle("HELLO 1 t-watch-ultra x t-watch-ultra-f351d4");
    await link.unknown();
    expect(link.deviceId).toBeNull();
    expect(link.lastState).toBeNull();
    expect(kept.has("handheld-id")).toBe(false);
  });
});

describe("C-197: a watch's talk -- the hub whenever it answers, else this phone", () => {
  const talk = async () => { for (const l of ["TALKWAV 4", "TW AAAA", "TALKEND"]) await link.handle(l); };
  const talked = () => JSON.parse(said.filter((l) => l.startsWith("TALKED ")).at(-1)!.slice(7));
  let hub: () => Promise<any>;
  beforeEach(async () => {
    W.here.length = W.aloud.length = 0;
    link.selfOf = "";
    await link.start(async (p: string) => (p.includes("/api/ai/talk") ? hub() : api(p)));
    await link.handle("HELLO 1 t-watch-ultra x t-watch-ultra-f351d4");
    said.length = 0;
  });
  it("is the hub's when it answers, and the phone thinks nothing", async () => {
    hub = async () => ({ answer: "from the hub", heard: "hi" });
    await talk();
    expect(talked()).toMatchObject({ answer: "from the hub", error: null });
    expect([W.here, W.aloud]).toEqual([[], []]);
  });
  it("is the phone's when the hub is away or fails, for the board's own daemon, and the hub's again after", async () => {
    for (const h of [async () => { throw new Error("away"); }, async () => ({ error: "no mind" })]) { hub = h; await talk(); }
    expect(talked()).toMatchObject({ answer: "from the phone", heard: "hi", error: null });
    expect(W.here[0]).toMatchObject({ device: "t-watch-ultra-f351d4", parts: ["AAAA"], carried: { name: "EMERGENCE" } });
    expect(W.aloud).toEqual(["from the phone", "from the phone"]);
    hub = async () => ({ answer: "from the hub" });
    await talk();
    expect(talked().answer).toBe("from the hub");
    expect(W.here).toHaveLength(2);
  });
  it("is not begun by the phone when the board is about to give up, and the hub is asked no longer than that", async () => {
    vi.useFakeTimers();
    try {
      hub = () => new Promise((_, no) => setTimeout(() => no(new Error("away")), 110000));
      let t = talk(); await vi.advanceTimersByTimeAsync(110000); await t;
      expect(talked()).toMatchObject({ answer: null, error: "The companion did not answer." });
      expect(W.here).toEqual([]);
      const began = Date.now();
      await link.start(async (p: string) => (p.includes("/api/ai/talk") ? new Promise((ok) => setTimeout(() => ok({ id: "1", status: "waiting" }), 40000))
        : p.includes("/api/device/talk/") ? { status: "thinking" } : api(p)));
      t = talk(); await vi.advanceTimersByTimeAsync(145000); await t;
      expect(talked().error).toBe("The answer took too long.");
      expect(Date.now() - began).toBeLessThan(150000);
      expect(W.here).toEqual([]);
    } finally { vi.useRealTimers(); }
  });
  it("asks who the board's daemon is while the hub answers, by the board's name", () => {
    for (const l of ["day", "short"]) expect(asked).toContain(`/api/self?length=${l}&device=t-watch-ultra-f351d4`);
  });
});
