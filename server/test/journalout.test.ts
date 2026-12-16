// C-779: where a journal's threads may go when a painting, a song or a sleep sound is made
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { important, journalOut, museAsk } from "../src/psyche/muse.js";
import { preferTiiny, staysWith } from "../src/machine/tiinyfirst.js";
import { forgetHistory } from "../src/machine/thoughtroute.js";
import type { House } from "../src/machine/house.js";
import type { WriteJob } from "../src/machine/tiiny.js";

const SECRET = "the hard week";
const plain = [{ text: SECRET, felt: false }], felt = [{ text: SECRET, felt: true }];
const ask = (j: string[]) => `paint a fox ${j.join(" ")}`.trim();

describe("which way a piece is made", () => {
  it("is auto until it is chosen", () => {
    expect(journalOut(null)).toBe("auto");
    expect(journalOut("nonsense")).toBe("auto");
    expect(journalOut("home")).toBe("home");
  });
  it("is important when it is asked about its person, or an entry was kept with a feeling", () => {
    for (const r of ["a song about my week", "how I’m feeling", "my journal as a forest", "something for my mum"]) expect(important(r, plain), r).toBe(true);
    for (const r of ["a fox by the river", "my daemon as a knight", ""]) expect(important(r, plain), r).toBe(false);
    expect(important("a fox", felt)).toBe(true);
    expect(important("my week", [])).toBe(false);          // no journal in it: nothing to keep
  });
  it("auto and without hold back the threads from the world; home asks only home; anywhere holds nothing back", () => {
    expect(museAsk("auto", "a fox", plain, ask)).toEqual({ ask: `paint a fox ${SECRET}`, away: "paint a fox" });
    expect(museAsk("auto", "a fox", felt, ask)).toEqual({ ask: `paint a fox ${SECRET}`, away: "paint a fox", homeFirst: true });
    expect(museAsk("without", "my week", felt, ask)).toEqual({ ask: `paint a fox ${SECRET}`, away: "paint a fox" });
    expect(museAsk("home", "a fox", plain, ask)).toEqual({ ask: `paint a fox ${SECRET}`, ring: "home" });
    expect(museAsk("anywhere", "my week", felt, ask)).toEqual({ ask: `paint a fox ${SECRET}` });
  });
});

describe("what each mind is asked", () => {
  const got: { url: string; said: string }[] = [];
  let down: RegExp | null = null;
  beforeEach(() => {
    forgetHistory(); got.length = 0; down = null;
    vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit) => {
      got.push({ url: String(u), said: JSON.stringify(JSON.parse(String(init.body))) });
      if (down?.test(String(u))) throw new Error("down");
      return new Response(JSON.stringify({ choices: [{ message: { content: `from ${u}` } }] }));
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  const CLOUD = { e: { id: "c", name: "CLOUD", url: "https://openrouter.ai/api/v1", key: "k", model: "m" }, model: "m", home: false };
  const STUDIO = { e: { id: "s", name: "STUDIO", url: "http://192.168.1.9:1234/v1", key: "", model: "m" }, model: "m", home: true };
  const modules: { user: string; job?: WriteJob }[] = [];
  const houseOf = (ends: unknown[], tiiny: any = null, phones: any[] = [], module: (u: string, j?: WriteJob) => string | null = () => null) => {
    modules.length = 0;
    class Fake { get any() { return true; } async talk() { return {}; } async voice() { return null; } async transcribe() { return null; }
                 async write(_s: string, user: string, _m: number, job?: WriteJob) { modules.push({ user, job }); return module(user, job); } }
    const h = new Fake() as unknown as House;
    preferTiiny(h, () => tiiny, undefined, (homeOnly) => (homeOnly ? ends.filter((x: any) => x.home) : ends) as any, () => phones);
    return h;
  };
  const toWorld = () => got.filter((g) => g.url.includes("openrouter"));
  const how = (m: "auto" | "without" | "home" | "anywhere", t = plain, r = "a fox") => { const { ask: a, ...job } = museAsk(m, r, t, ask); return { a, job }; };

  it("a mind in the world never sees the journal, on auto or without", async () => {
    for (const m of ["auto", "without"] as const) for (const t of [plain, felt]) {
      got.length = 0;
      const { a, job } = how(m, t);
      expect(await houseOf([CLOUD]).write("s", a, 100, job)).toMatch(/openrouter/);
      expect(toWorld()).toHaveLength(1);
      expect(toWorld()[0].said).not.toContain(SECRET);
    }
  });
  it("a mind at home does", async () => {
    const { a, job } = how("auto");
    await houseOf([STUDIO]).write("s", a, 100, job);
    expect(got[0].said).toContain(SECRET);
  });
  it("an important piece goes home first though the world's mind comes first, and is never raced", async () => {
    const { a, job } = how("auto", felt);
    expect(await houseOf([CLOUD, STUDIO]).write("s", a, 100, { ...job, quick: true, hedgeMs: 1 })).toMatch(/192\.168/);
    expect(toWorld()).toEqual([]);
    got.length = 0; down = /192\.168/;                     // none at home answers: the world, without the journal
    expect(await houseOf([CLOUD, STUDIO]).write("s", a, 100, { ...job, quick: true })).toMatch(/openrouter/);
    expect(toWorld()[0].said).not.toContain(SECRET);
  });
  it("home never asks the world, even with nobody at home", async () => {
    const { a, job } = how("home");
    expect(await houseOf([CLOUD]).write("s", a, 100, job)).toBeNull();
    expect(got).toEqual([]);
  });
  it("anywhere is as it was", async () => {
    const { a, job } = how("anywhere");
    await houseOf([CLOUD]).write("s", a, 100, job);
    expect(toWorld()[0].said).toContain(SECRET);
  });
  it("a Tiiny whose model goes out, or whose address is in the world, is in the world", async () => {
    const at = (url: string, model: string) => ({ at: { url, key: "", model, quick: "", tts: "", asr: "", voice: "" }, model, held: [model] });
    const there = at("https://tiiny.example.com/v1", "tiiny-35b"), here = at("http://192.168.1.20/v1", "tiiny-35b");
    expect(staysWith(there, "tiiny-35b")).toBe(false);
    expect(staysWith(here, "tiiny-35b")).toBe(true);
    const { a, job } = how("auto");
    await houseOf([], there).write("s", a, 100, job);
    expect(got[0].said).not.toContain(SECRET);
    got.length = 0;
    await houseOf([], here).write("s", a, 100, job);
    expect(got[0].said).toContain(SECRET);
  });
  it("a phone out of the house is asked without it; one at home with it, and only while it stays there", async () => {
    const asked: { said: string; home?: boolean }[] = [];
    const phone = (far: boolean) => ({ name: "a phone", far, ask: async (_s: string, u: string, _m: number, _x: unknown, home?: boolean) => { asked.push({ said: u, home }); return "ok"; } });
    const { a, job } = how("auto");
    await houseOf([], null, [phone(true)]).write("s", a, 100, job);
    await houseOf([], null, [phone(false)]).write("s", a, 100, job);
    expect(asked[0]).toEqual({ said: "paint a fox", home: false });
    expect(asked[1]).toEqual({ said: `paint a fox ${SECRET}`, home: true });
  });
  it("the house's modules: those at home are given it, any other is not", async () => {
    const { a, job } = how("auto");
    expect(await houseOf([], null, [], (_u, j) => (j?.private ? null : "far module")).write("s", a, 100, job)).toBe("far module");
    expect(modules.map((m) => [m.user, !!m.job?.private])).toEqual([[`paint a fox ${SECRET}`, true], ["paint a fox", false]]);
  });
});
