// Per-daemon memory (docs/TEXTING.md ticket 5): each daemon its own YESTERDAY, MONTH and KEPT. The pieces, then the
// hub's own night over three daemons away and one texted in a box, with a stand-in Tiiny. Synthetic saves only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Texts } from "../src/shared/texts.js";
import { adoptMemory, ADOPTED, dayMaterial, forgetRemembered, heldDayMaterial, keepRemembered, memoryDue, memoryKey, quietDay,
         rememberedOf } from "../src/psyche/memory.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "memory-daemons-"));
const fresh = () => new Store(join(mkdtempSync(join(dir, "s-")), "s.db"));
const acc = (s: Store) => [(k: string) => s.getSetting(k), (k: string, v: string | null) => s.setSetting(k, v)] as const;

describe("a daemon's own memory", () => {
  it("is kept by its personality, apart from every other's", () => {
    const s = fresh(), [get, put] = acc(s);
    keepRemembered(put, 1, { yesterday: "lake", month: "a month of lakes", kept: ["2026-11-30: the lake"] }, "2026-11-30");
    keepRemembered(put, 2, { yesterday: "pier", month: "a month of piers", kept: [] }, "2026-11-30");
    expect(rememberedOf(get, 1)).toEqual({ yesterday: "lake", month: "a month of lakes", kept: ["2026-11-30: the lake"], day: "2026-11-30" });
    expect(rememberedOf(get, 2).yesterday).toBe("pier");
    expect(rememberedOf(get, 3)).toEqual({ yesterday: null, month: null, kept: [], day: null });
  });
  it("adopts the memory made before, once, for the daemon it was made for", () => {
    const s = fresh(), [get, put] = acc(s);
    put("self.yesterday", "the old yesterday"); put("self.month", "the old month"); put("self.kept", '["x"]'); put("self.memoryFor", "2026-11-29");
    expect(adoptMemory(get, put, 7)).toBe(true);
    expect(rememberedOf(get, 7)).toEqual({ yesterday: "the old yesterday", month: "the old month", kept: ["x"], day: "2026-11-29" });
    expect(get(ADOPTED)).toBe("7");
    expect(adoptMemory(get, put, 8)).toBe(false);   // never twice, never to another
    expect(rememberedOf(get, 8).month).toBeNull();
  });
  it("forgets for one daemon only", () => {
    const s = fresh(), [get, put] = acc(s);
    keepRemembered(put, 1, { yesterday: "a", month: "m", kept: ["k1", "k2"] }, "d");
    keepRemembered(put, 2, { yesterday: "b", month: "m", kept: ["k1"] }, "d");
    forgetRemembered(get, put, 1, { kept: "k1" });
    forgetRemembered(get, put, 1, { what: "yesterday" });
    expect(rememberedOf(get, 1)).toMatchObject({ yesterday: null, kept: ["k2"] });
    expect(rememberedOf(get, 2)).toMatchObject({ yesterday: "b", kept: ["k1"] });
  });
  it("has a quiet day with no yesterday, its month and shelf kept", () => {
    const s = fresh(), [get, put] = acc(s);
    keepRemembered(put, 1, { yesterday: "a", month: "m", kept: ["k"] }, "d1");
    quietDay(put, 1, "d2");
    expect(rememberedOf(get, 1)).toEqual({ yesterday: null, month: "m", kept: ["k"], day: "d2" });
  });
  it("reads its own cares, never another daemon's", () => {
    const s = fresh(), from = new Date("2026-12-01T00:00:00"), to = new Date("2026-12-02T00:00:00"), at = new Date("2026-12-01T10:00:00");
    s.logInteraction("feed", null, at, 1); s.logInteraction("feed", null, at, 1); s.logInteraction("water", null, at, 2);
    const one = dayMaterial(s, from, to, { who: 1 }), two = dayMaterial(s, from, to, { who: 2 });
    expect(one).toMatch(/fed twice|2 meals|feed/i);
    expect(one).not.toMatch(/drink/i);
    expect(two).toMatch(/drink/i);
    expect(two).not.toMatch(/feed|meal/i);
  });
  it("of a daemon held in the game is its texts and the game's day, nothing else", () => {
    const m = heldDayMaterial({ dayName: "Monday", texts: [{ said: "hi", answer: "hello" }], game: "In the game together: 1 MARK won." });
    expect(m).toBe('The day was a Monday.\nIn the game together: 1 MARK won.\nYour trainer wrote to you by text once: they wrote "hi" and you answered "hello".');
  });
});

// ---- the hub's own night ---------------------------------------------------------------------------------------------
const PIP = 11, ROVER = 22, QUIET = 33, BOXED = 44;
const savePath = join(dir, "copy.sav"), database = join(dir, "c.db");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7, slots: [{ counter: 1, party: [
  { personality: PIP, otId: 7, species: 1, nickname: "PIP", level: 5, away: true },
  { personality: ROVER, otId: 7, species: 1, nickname: "ROVERCUB", level: 6, away: true },
  { personality: QUIET, otId: 7, species: 1, nickname: "HUSH", level: 7, away: true },
  { personality: BOXED, otId: 7, species: 1, nickname: "QUILL", level: 8 }] }, { counter: 0, party: [] }] }));

// the stand-in Tiiny: YESTERDAY names the daemon it was asked for, and repeats the material's lines it was handed
const asked: any[] = [];
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    const j = b ? JSON.parse(b) : null, sys = j?.messages?.[0]?.content ?? "", user = j?.messages?.at(-1)?.content ?? "";
    if (j) asked.push(j);
    const name = /The daemon is ([A-Z]+)/.exec(user)?.[1] ?? "?";
    const content = sys.includes("YESTERDAY") ? `YESTERDAY: ${name}'s day.` : sys.includes("THE MONTH") ? `the month, after: ${user.includes("the old month") ? "the old month" : "nothing before"}` : "OK";
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: [{ id: "fake" }] } : { choices: [{ message: { role: "assistant", content } }] }));
  });
});

const FOUR = 4 * 60_000, later: (() => void)[] = [], realTimeout = globalThis.setTimeout;
let server: ReturnType<typeof makeServer>, base = "";
const nights = () => asked.filter((j) => j.messages?.[0]?.content?.includes("YESTERDAY"));

beforeAll(async () => {
  await new Promise<void>((r) => tiiny.listen(0, "127.0.0.1", () => r()));
  const s = new Store(database), t = new Texts(s), due = memoryDue(null, new Date())!, inDay = new Date(due.from.getTime() + 3600_000);
  s.setSetting("tiiny.url", `http://127.0.0.1:${(tiiny.address() as AddressInfo).port}/v1`);
  s.setSetting("tiiny.model", "fake"); s.setSetting("tiiny.quick", "fake");
  s.setSetting("carry.yours", String(PIP));
  s.setSetting("self.yesterday", "the old yesterday"); s.setSetting("self.month", "the old month");   // before memory was kept apart
  s.logInteraction("feed", null, inDay, ROVER);                                                        // ROVERCUB's own care
  t.trust("+1 555 0100");
  t.keep(BOXED, "+1 555 0100", "+1 555 0100", "are you comfy in the box?", "very, it smells of cedar", false, inDay);
  globalThis.setTimeout = ((fn: () => void, ms?: number, ...a: unknown[]) => { if (ms === FOUR) later.push(fn); return realTimeout(fn, ms, ...a); }) as typeof setTimeout;
  try { server = makeServer({ ...DEFAULTS, database, savePath, edition: "CONTEXT" as const }); } finally { globalThis.setTimeout = realTimeout; }
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await fetch(`${base}/api/talk/check`, { method: "POST" });
  for (const f of later) try { f(); } catch { /* another four-minute job */ }
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const s2 = new Store(database);
    if ([PIP, ROVER, QUIET, BOXED].every((p) => s2.getSetting(memoryKey("for", p)) !== null)) break;
    await new Promise((r) => realTimeout(r, 50));
  }
}, 20_000);   // longer than its own deadline: vitest gives a hook ten seconds
afterAll(() => { server.close(); tiiny.close(); });

describe("the night, each daemon its own", () => {
  const mem = (p: number) => rememberedOf((k) => new Store(database).getSetting(k), p);
  it("gives the trainer's own daemon the memory made before, and folds the night into it", () => {
    expect(mem(PIP).yesterday).toBe("PIP's day.");
    expect(mem(PIP).month).toBe("the month, after: the old month");
  });
  it("makes each other daemon away its own memory, from its own cares", () => {
    expect(mem(ROVER).yesterday).toBe("ROVERCUB's day.");
    expect(mem(ROVER).month).toBe("the month, after: nothing before");   // never PIP's month
    const rover = nights().find((j) => j.messages.at(-1).content.includes("The daemon is ROVERCUB"));
    expect(rover.messages.at(-1).content).toMatch(/feed|meal|fed/i);
  });
  it("asks no model for a daemon away with nothing of its own that day", () => {
    expect(nights().some((j) => j.messages.at(-1).content.includes("The daemon is HUSH"))).toBe(false);
    expect(mem(QUIET)).toMatchObject({ yesterday: null });
    expect(mem(QUIET).day).not.toBeNull();
  });
  it("makes a daemon in a box that was texted a memory of its texts alone", () => {
    expect(mem(BOXED).yesterday).toBe("QUILL's day.");
    const quill = nights().find((j) => j.messages.at(-1).content.includes("The daemon is QUILL")).messages.at(-1).content as string;
    expect(quill).toContain("smells of cedar");
    expect(quill).not.toMatch(/Together you had/);
  });
  it("shows the mind portal the trainer's own daemon's memory", async () => {
    const p = await fetch(`${base}/api/mind/portal`).then((r) => r.json());
    expect(p.remembered).toMatchObject({ yesterday: "PIP's day." });
  });
  it("makes each memory once a day", async () => {
    const n = nights().length;
    for (const f of later) try { f(); } catch { /* */ }
    await new Promise((r) => realTimeout(r, 300));
    expect(nights().length).toBe(n);
  });
});
