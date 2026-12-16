// C-795: what may leave the phone, by ring. How far a recording may go to be heard, by THE MIND's ring (app/platform/hearRing.ts): ONLY THIS PHONE, by this phone's
// own ear and nothing else; ONLY AT HOME, that or the hub's; ANYWHERE, the phone's as it is (Apple may help), or the hub's. And CHAT's voice and song
// (app/platform/chatSay.ts).
import { describe, expect, it } from "vitest";
const app = (f: string) => import(/* @vite-ignore */ new URL(`../../app/${f}`, import.meta.url).pathname) as Promise<any>;
const { makeChatSay } = await app("platform/chatSay.ts"), { OneSound } = await app("sound/oneSound.ts");
const { hearBy } = await app("platform/hearRing.ts");

const heard: string[] = [];
const ears = (o: any = {}) => {
  heard.length = 0;
  const ear = (name: string, r: any) => (r === null ? null : async () => { heard.push(name); if (r instanceof Error) throw r; return r; });
  return { can: o.can ?? true, any: ear("apple", o.any ?? "by apple"), here: ear("here", o.here === undefined ? "by here" : o.here), hub: ear("hub", o.hub === undefined ? "by hub" : o.hub) };
};
const BAD = new Error("not on this one");

describe("heard, by ring", () => {
  it("only this phone: its own ear alone", async () => {
    expect(await hearBy("phone", ears())).toBe("by here");
    expect(heard).toEqual(["here"]);
    expect(await hearBy("phone", ears({ here: "" }))).toBe("");
    expect(heard).toEqual(["here"]);
  });
  it("only this phone: where it cannot, it is refused plainly, and goes nowhere", async () => {
    for (const o of [{ here: BAD }, { here: null }, { can: false }]) {
      await expect(hearBy("phone", ears(o))).rejects.toThrow(/set to THIS PHONE/);
      expect(heard.filter((x) => x !== "here")).toEqual([]);
    }
  });
  it("only at home: its own ear, else the hub's, never Apple's", async () => {
    expect(await hearBy("home", ears())).toBe("by here");
    for (const o of [{ here: BAD }, { here: null }, { here: "" }, { can: false }]) {
      expect(await hearBy("home", ears(o))).toBe("by hub");
      expect(heard).not.toContain("apple");
    }
    await expect(hearBy("home", ears({ here: null, hub: null }))).rejects.toThrow(/out of reach/);
    expect(heard).toEqual([]);
  });
  it("anywhere: as it was", async () => {
    expect(await hearBy("anywhere", ears())).toBe("by apple");
    expect(await hearBy("anywhere", ears({ any: BAD }))).toBe("by hub");
    expect(await hearBy("anywhere", ears({ any: " " }))).toBe("by hub");
    expect(await hearBy("anywhere", ears({ can: false }))).toBe("by hub");
    expect(heard).toEqual(["hub"]);
    await expect(hearBy("anywhere", ears({ any: BAD, hub: null }))).rejects.toThrow(/out of reach/);
  });
});

describe("said and sung, by ring", () => {
  const WHO = { daemon: 7, species: 1 };
  const say = (ring: string, o: any = {}) => {
    const did: any[] = [], sound = new OneSound();
    const c = makeChatSay({ sound, ring: async () => ring, hubAway: () => false, kept: () => null,
      ask: async (...a: any[]) => { did.push(["hub", ...a]); return { audioBase64: "x" }; }, uriOf: (_w: string, r: any) => r.audioBase64 ?? null,
      play: async (u: string) => { did.push(["played", u]); }, onPhone: async (t: string) => { did.push(["phone", t]); },
      sing: async (...a: any[]) => { did.push(["sung", ...a.slice(0, 3)]); }, ...o });
    return { c, did, why: () => sound.look().failed?.why };
  };
  it("the hub is told the ring", async () => {
    for (const ring of ["anywhere", "home"]) {
      const x = say(ring);
      await x.c.speak("k", 7, "hi"); await x.c.sing("s", WHO, "the sea");
      expect(x.did).toEqual([["hub", 7, "hi", ring], ["played", "x"], ["sung", "the sea", WHO, ring]]);
    }
  });
  it("only this phone: its own voice, and never a song", async () => {
    const x = say("phone");
    await x.c.speak("k", 7, "hi"); await x.c.sing("s", WHO, "the sea");
    expect(x.did).toEqual([["phone", "hi"]]);
    expect(x.why()).toContain("set to THIS PHONE");
    const y = say("phone", { onPhone: null });
    await y.c.speak("k", 7, "hi");
    expect(y.did).toEqual([]);
    expect(y.why()).toContain("No voice");
  });
  it("one made before is played, and nothing asked", async () => {
    const x = say("phone", { kept: () => "file" });
    await x.c.speak("k", 7, "hi");
    expect(x.did).toEqual([["played", "file"]]);
  });
  it("a hub away, or with no voice, leaves it to the phone; one that says it is home does not", async () => {
    for (const o of [{ hubAway: () => true }, { ask: async () => { throw new Error("no"); } }, { ask: async () => ({}) }]) {
      const x = say("home", o);
      await x.c.speak("k", 7, "hi");
      expect(x.did).toEqual([["phone", "hi"]]);
    }
    const y = say("home", { ask: async () => { throw Object.assign(new Error("PIP is home."), { code: "home" }); } });
    await y.c.speak("k", 7, "hi");
    expect([y.did, y.why()]).toEqual([[], "PIP is home."]);
  });
});
