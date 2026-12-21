// C-197: a watch's talk answered by the phone alone (app/platform/watchTalk.ts): what it hears, which mind thinks, and how
// far it may go by THE MIND's ring. The phone's ear, its model and the endpoint are stood in for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const M = vi.hoisted(() => ({ ring: "anywhere", lend: "charging", mind: true, end: null as any, only: null as any, words: "hello", files: [] as string[],
  ears: [] as string[], far: [] as any[], near: [] as any[], farSays: (async () => "from the cloud") as () => Promise<string>, nearSays: "from the phone" }));
vi.mock("../../app/platform/ring", () => ({ chatRing: async () => M.ring }));
vi.mock("../../app/platform/lend", () => ({ lendOf: async () => M.lend }));
vi.mock("../../app/platform/voiceFile", () => ({ voiceFile: (_: string, b: string) => { M.files.push(b); return { uri: "file", delete() {} }; } }));
vi.mock("../../app/platform/endpoint", () => ({ endpoint: async () => M.end, staysHome: (e: any) => !!e.home,
  endpointThink: async (self: string, past: any[], said: string) => { M.far.push({ self, past, said }); return M.farSays(); } }));
vi.mock("../../app/platform/mind", () => ({ canHear: () => true, canThink: async () => ({ mind: M.mind }), hearOnlyHere: () => M.only,
  hearHere: async () => { M.ears.push("apple"); return M.words; },
  thinkHere: async (self: string, past: any[], said: string) => { M.near.push({ self, past, said }); return M.nearSays; } }));

const file = new URL("../../app/platform/watchTalk.ts", import.meta.url).pathname;
const { answerWatch, earWav, forgetWatchTalk } = await import(/* @vite-ignore */ file);

// as the board sends it (talk.cpp overPhone): a mu-law WAV at 8 kHz, each 3,072 bytes base64 on a line of its own
const sent = (samples: number[]) => {
  const b = Buffer.alloc(44 + samples.length);
  b.write("RIFF", 0); b.write("WAVEfmt ", 8); b.writeUInt16LE(7, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.write("data", 36);
  Buffer.from(samples).copy(b, 44);
  const out: string[] = []; for (let i = 0; i < b.length; i += 3072) out.push(b.subarray(i, i + 3072).toString("base64"));
  return out;
};
const talk = (o = {}) => answerWatch({ device: "w", parts: sent([0xff, 0x80]), carried: { nickname: "PIP", types: ["SIGNAL"] }, self: async (l: string) => `self ${l}`, ...o });
const cloud = { url: "https://example.com/v1", model: "m", name: "cloud" };

beforeEach(() => {
  Object.assign(M, { ring: "anywhere", lend: "charging", mind: true, end: null, only: null, words: "hello", farSays: async () => "from the cloud", nearSays: "from the phone" });
  M.files.length = M.ears.length = M.far.length = M.near.length = 0;
  forgetWatchTalk();
});

describe("the phone alone answers the watch", () => {
  it("makes the board's mu-law plain PCM for the phone's ear, across its lines", () => {
    const samples = Array.from({ length: 5000 }, (_, i) => (i ? 0xff : 0x80)), wav = Buffer.from(earWav(sent(samples)));
    expect([wav.readUInt16LE(20), wav.readUInt16LE(34), wav.readUInt32LE(24), wav.length]).toEqual([1, 16, 8000, 44 + 10000]);
    expect([wav.readInt16LE(44), wav.readInt16LE(46)]).toEqual([32124, 0]);
  });
  it("thinks with the cloud model first, and remembers the turn before", async () => {
    M.end = cloud;
    expect(await talk()).toEqual({ heard: "hello", answer: "from the cloud", error: null });
    await talk();
    expect(M.far[1]).toEqual({ self: "self day", past: [{ said: "hello", answer: "from the cloud" }], said: "hello" });
    expect(M.near).toEqual([]);
    forgetWatchTalk();
    await talk();
    expect(M.far[2].past).toEqual([]);
  });
  it("thinks for itself when there is no cloud model, or it fails, or its words are unfit", async () => {
    expect((await talk()).answer).toBe("from the phone");
    M.end = cloud;
    for (const says of [async () => { throw new Error("429"); }, async () => "As an AI language model, no."]) { M.farSays = says; expect((await talk()).answer).toBe("from the phone"); }
  });
  it("knows whom the watch carries when the hub never told it more", async () => {
    await talk({ self: async () => { throw new Error("away"); } });
    expect(M.near[0].self).toContain("You are PIP, a SIGNAL daemon");
  });
  it("only at home: no cloud model, and no ear that may send it to Apple", async () => {
    Object.assign(M, { ring: "home", end: cloud, only: async () => { M.ears.push("here"); return "hello"; } });
    expect((await talk()).answer).toBe("from the phone");
    expect([M.ears, M.far]).toEqual([["here"], []]);
    M.end = { ...cloud, home: true };
    expect((await talk()).answer).toBe("from the cloud");
  });
  it("only this phone: not even an endpoint in the house", async () => {
    Object.assign(M, { ring: "phone", end: { ...cloud, home: true }, only: async () => "hello" });
    expect((await talk()).answer).toBe("from the phone");
    expect(M.far).toEqual([]);
  });
  it("says why when nothing here can think, and hears nothing first", async () => {
    M.lend = "never";
    expect((await talk()).error).toContain("no mind");
    expect(M.files).toEqual([]);
  });
  it("a silence is not thought about", async () => {
    M.words = "";
    expect(await talk()).toMatchObject({ heard: "", answer: null });
    expect(M.near).toEqual([]);
  });
});
