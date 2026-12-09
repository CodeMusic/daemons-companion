// C-795: the voices this phone keeps of a conversation (app/platform/voiceFile.ts), let go with it -- and no others. A disk stood in for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const F = vi.hoisted(() => ({ files: new Map<string, string>(), download: async () => {} }));
vi.mock("../../app/node_modules/expo-file-system", () => {
  const join = (a: any, b?: string) => (b === undefined ? a.path ?? a : `${a.path ?? a}/${b}`);
  class File {
    path: string; constructor(a: any, b?: string) { this.path = join(a, b); }
    get name() { return this.path.split("/").pop()!; } get uri() { return this.path; } get exists() { return F.files.has(this.path); } get size() { return 1; } modificationTime = 1;
    create() {} write(s: string) { F.files.set(this.path, s); } delete() { F.files.delete(this.path); } textSync() { return F.files.get(this.path)!; }
    static async downloadFileAsync(_u: string, f: File) { await F.download(); f.write("streamed"); return f; }
  }
  class Directory {
    path: string; exists = true; constructor(a: any, b?: string) { this.path = join(a, b); }
    create() {} list() { return [...F.files.keys()].filter((p) => p.startsWith(`${this.path}/`)).map((p) => new File(p)); }
  }
  return { File, Directory, Paths: { document: "doc", cache: "cache" } };
});
vi.mock("../../app/platform/net", () => ({ ON_PHONE: true }));
const v = await import(/* @vite-ignore */ new URL("../../app/platform/voiceFile.ts", import.meta.url).pathname) as any;
beforeEach(() => { F.files.clear(); F.download = async () => {}; });

describe("a conversation's voices", () => {
  const all = () => {
    for (const w of ["chat:7:hi", "chat:77:hi", "talk:hi", "text:0:hi"]) v.keepVoice(w, "x");
    v.voiceUri("chat", "x"); v.voiceUri("once", "x"); v.voiceUri("chat-sung-0", "x"); v.voiceUri("sung-0", "x");
    F.files.set("cache/chat-picture.png", "x");
  };
  const left = () => ["chat:7:hi", "chat:77:hi", "talk:hi", "text:0:hi"].filter((w) => v.keptVoice(w));
  it("one's go, and no other's", () => {
    all(); expect(left()).toHaveLength(4);
    v.forgetChatVoices(7);
    expect(left()).toEqual(["chat:77:hi", "talk:hi", "text:0:hi"]);
    expect([...F.files.keys()].filter((p) => p.startsWith("cache/")).map((p) => p.replace(/\d{5,}/, "N")).sort()).toEqual(["cache/chat-picture.png", "cache/once-N.mp3", "cache/sung-0-N.mp3"]);
  });
  it("every one's go, and only CHAT's", () => {
    all(); v.forgetChatVoices();
    expect(left()).toEqual(["talk:hi", "text:0:hi"]);
  });
  it("one on its way as they go is not kept; another kind's is", async () => {
    const since = v.chatVoicesGone();
    F.download = async () => { v.forgetChatVoices(7); };
    expect(await v.keepStreamed("chat:7:hi", "u")).toBeNull();
    expect(await v.keepStreamed("talk:hi", "u")).not.toBeNull();
    expect([left(), v.chatVoicesGone() === since]).toEqual([["talk:hi"], false]);
  });
  it("MAKE THE VOICES AGAIN takes them too", () => { all(); v.forgetVoices(); expect(left()).toEqual([]); });
});
