// C-795: the whole self of any daemon out -- its own care, feelings, dream, day and memory, whichever device carries it or
// none, and nothing of another's. On a synthetic save, never the user's own.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { factsOfDaemon, makeServer, selfFacts } from "../src/api.js";
import { assign, carrying, setYours } from "../src/damagotchi/carry.js";
import { ownFacts } from "../src/damagotchi/ownself.js";
import { textables } from "../src/damagotchi/textself.js";
import { readSave } from "../src/game/save/reader.js";
import { memoryKey } from "../src/psyche/memory.js";
import { genderOf } from "../src/psyche/gender.js";
import { lastWake } from "../src/psyche/persona.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { buildSave } from "./build_save.js";

const PIP = 0xdeadbe10, TIDE = 0x00000b22, WATCH = "t-watch-ultra-36f484", WATCH2 = "t-watch-ultra-36f485";
const dir = mkdtempSync(join(tmpdir(), "ownself-"));
const bytes = buildSave({ player: "ROVER", trainerId: 7, slots: [{ counter: 1, party: [
  { personality: PIP, otId: 7, species: 1, nickname: "PIP", level: 5, friendship: 200, away: true },
  { personality: TIDE, otId: 7, species: 4, nickname: "TIDE", level: 9, friendship: 40, away: true }] }, { counter: 0, party: [] }] });
const savePath = join(dir, "copy.sav");
writeFileSync(savePath, bytes);
const cfg = { ...DEFAULTS, database: ":memory:", savePath, edition: "CONTEXT" as const };
const party = readSave(bytes).party, held = textables(party);
const who = (p: number) => held.find((d) => d.personality === p)!, rec = (p: number) => party.find((d) => d.personality >>> 0 === p);
const dream = (id: number, p: number | null, text: string, now: Date) => ({ id, at: new Date(now.getTime() - 3600_000).toISOString(), text, by: "words",
  from: new Date(now.getTime() - 9 * 3600_000).toISOString(), to: new Date(now.getTime() - 3600_000).toISOString(), personality: p, nickname: "X", species: 1, device: "" });
// a day in PIP's life: fed, watered, dreaming and remembering
function pipsDay(store: Store, now: Date) {
  for (const k of ["feed", "water", "feed", "train"]) store.logInteraction(k, null, now, PIP);
  store.setSetting(memoryKey("yesterday", PIP), "PIP chased a moth.");
  store.setSetting(memoryKey("kept", PIP), JSON.stringify(["the moth"]));
  store.setSetting(`persona.${PIP}`, JSON.stringify({ text: "t", validUntil: new Date(now.getTime() + 3600_000).toISOString(), builtAt: lastWake(now).toISOString(), today: "PIP meets the day." }));
}

let store: Store, now: Date;
beforeEach(() => {
  now = new Date();
  store = new Store(":memory:");
  store.setSetting("self.trainer", "ROVER");
  setYours(store, PIP);
  assign(store, WATCH, PIP);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("C-795: the whole self of any daemon out", () => {
  it("an uncarried daemon's facts are its own", () => {
    pipsDay(store, now);
    store.setSetting("dreams", JSON.stringify([dream(2, PIP, "PIP's dream of a lantern.", now), dream(1, TIDE, "TIDE's dream of rain.", now)]));
    store.logInteraction("water", null, now, TIDE);
    store.setSetting(memoryKey("yesterday", TIDE), "TIDE watched the harbour.");
    store.setSetting(memoryKey("month", TIDE), "TIDE's month.");
    store.setSetting(`persona.${TIDE}`, JSON.stringify({ text: "t", validUntil: now.toISOString(), builtAt: lastWake(now).toISOString(), today: "TIDE meets the day." }));
    const f = factsOfDaemon(cfg, store, who(TIDE), rec(TIDE), now), pip = factsOfDaemon(cfg, store, who(PIP), rec(PIP), now);
    expect(f).toMatchObject({ nickname: "TIDE", level: 9, friendship: 40, dream: "TIDE's dream of rain.", yesterday: "TIDE watched the harbour.",
                              month: "TIDE's month.", kept: [], today: "TIDE meets the day.", trainer: "ROVER" });
    expect(f.life).toMatchObject({ fed: { today: 0 }, watered: { today: 1 }, trained: false });
    expect(pip.life).toMatchObject({ fed: { today: 2 }, watered: { today: 1 }, trained: true });
    expect(pip).toMatchObject({ dream: "PIP's dream of a lantern.", yesterday: "PIP chased a moth.", today: "PIP meets the day." });
    for (const k of ["life", "feelings", "dream", "yesterday", "month", "kept", "today", "friendship", "entry"] as const) expect(f[k], k).not.toEqual(pip[k]);
    expect(f.gender).toBe(genderOf(4, TIDE));
    expect({ day: f.day, season: f.season, goal: f.goal, sky: f.sky, box: f.box }).toEqual({ day: pip.day, season: pip.season, goal: pip.goal, sky: pip.sky, box: pip.box });
  });
  it("gives an uncarried daemon no body and no trend, and keeps nothing in the household's", () => {
    pipsDay(store, now);
    store.setSetting("self.bondDays", JSON.stringify({ "2020-01-01": 1 }));
    const before = carrying(store), f = factsOfDaemon(cfg, store, who(TIDE), rec(TIDE), now) as Record<string, unknown>;
    expect(f.bondTrend ?? null).toBeNull();
    for (const k of ["spirits", "device", "mood", "fed", "today"]) expect(f[k] ?? null, k).toBeNull();
    expect(store.getSetting("self.bondDays")).toBe(JSON.stringify({ "2020-01-01": 1 }));
    expect(carrying(store)).toEqual(before);
  });
  it("a carried daemon's facts are unchanged", () => {
    pipsDay(store, now);
    expect(factsOfDaemon(cfg, store, who(PIP), rec(PIP), now)).toEqual(selfFacts(cfg, store, WATCH, now));
    assign(store, WATCH, null);                                    // in no device, the trainer's own: as the site has it
    expect(factsOfDaemon(cfg, store, who(PIP), rec(PIP), now)).toEqual(selfFacts(cfg, store, "", now));
  });
  it("nothing of its own yet", () => {
    pipsDay(store, now);
    store.setSetting("dreams", JSON.stringify([dream(1, PIP, "PIP's dream of a lantern.", now)]));
    const f = factsOfDaemon(cfg, store, who(TIDE), undefined, now);
    expect(f).toMatchObject({ nickname: "TIDE", dream: null, friendship: null, yesterday: null, month: null, kept: [], life: { fed: { today: 0 } } });
  });
  it("is moved by no care given to another carried daemon", () => {
    assign(store, WATCH2, TIDE);
    const was = selfFacts(cfg, store, WATCH2, now).feelings, pip = selfFacts(cfg, store, WATCH, now).feelings;
    pipsDay(store, now);
    expect(selfFacts(cfg, store, WATCH2, now).feelings).toEqual(was);
    expect(selfFacts(cfg, store, WATCH, now).feelings).not.toEqual(pip);
  });
  it("carried, dreams no other daemon's dream; one kept for no daemon is the household's", () => {
    assign(store, WATCH2, TIDE);
    store.setSetting("dreams", JSON.stringify([dream(1, PIP, "PIP's dream of a lantern.", now)]));
    expect(selfFacts(cfg, store, WATCH2, now).dream).toBeNull();
    expect(selfFacts(cfg, store, WATCH, now).dream).toBe("PIP's dream of a lantern.");
    store.setSetting("dreams", JSON.stringify([dream(1, null, "A dream from before.", now)]));
    expect(selfFacts(cfg, store, WATCH2, now).dream).toBe("A dream from before.");
  });
  it("keeps each daemon's bond apart, carried or not", () => {
    assign(store, WATCH2, TIDE);
    const old = new Date(now.getTime() - 9 * 86400_000).toLocaleDateString("en-CA"), day = now.toLocaleDateString("en-CA");
    store.setSetting(`self.bondDays.${PIP}`, JSON.stringify({ [old]: 150 }));     // PIP, 200 now
    store.setSetting(`self.bondDays.${TIDE}`, JSON.stringify({ [old]: 90 }));     // TIDE, 40 now
    expect(selfFacts(cfg, store, WATCH, now).bondTrend).toBe("STRONGER");
    expect(selfFacts(cfg, store, WATCH2, now).bondTrend).toBe("WEAKER");
    assign(store, WATCH2, null);
    expect(factsOfDaemon(cfg, store, who(TIDE), rec(TIDE), now).bondTrend).toBe("WEAKER");
    expect(JSON.parse(store.getSetting(`self.bondDays.${PIP}`)!)).toEqual({ [old]: 150, [day]: 200 });
    expect(JSON.parse(store.getSetting(`self.bondDays.${TIDE}`)!)).toEqual({ [old]: 90, [day]: 40 });
  });
  it("gives the bond kept before to the trainer's own daemon alone, once", () => {
    const old = new Date(now.getTime() - 9 * 86400_000).toLocaleDateString("en-CA");
    store.setSetting("self.bondDays", JSON.stringify({ [old]: 150 }));
    assign(store, WATCH2, TIDE);
    expect(selfFacts(cfg, store, WATCH2, now).bondTrend).toBeNull();
    expect(selfFacts(cfg, store, WATCH, now).bondTrend).toBe("STRONGER");
    setYours(store, TIDE);                                         // the trainer's own now, and the old days already given
    store.setSetting(`self.bondDays.${TIDE}`, null);
    expect(selfFacts(cfg, store, WATCH2, now).bondTrend).toBeNull();
  });
  it("says as last night's only a dream of the last eighteen hours, carried or not", () => {
    const aged = (id: number, p: number, text: string, hours: number) => ({ ...dream(id, p, text, now), at: new Date(now.getTime() - hours * 3600_000).toISOString() });
    const tides = () => factsOfDaemon(cfg, store, who(TIDE), rec(TIDE), now).dream, long = `TIDE's dream ${"of rain ".repeat(50)}`;
    store.setSetting("dreams", JSON.stringify([aged(2, PIP, "PIP's.", 1), aged(1, TIDE, long, 19)]));
    expect(tides()).toBeNull();
    assign(store, WATCH2, TIDE);
    expect(tides()).toBeNull();
    store.setSetting("dreams", JSON.stringify([aged(2, PIP, "PIP's.", 1), aged(1, TIDE, long, 17)]));
    expect(tides()).toBe(long);                                    // whole, as a carried one's is
    assign(store, WATCH2, null);
    expect(tides()).toBe(long);
  });
  it("shares the household's care when the cares are shared", () => {
    store.setSetting("cares", "shared");
    pipsDay(store, now);
    const f = factsOfDaemon(cfg, store, who(TIDE), rec(TIDE), now), pip = factsOfDaemon(cfg, store, who(PIP), rec(PIP), now);
    expect(f.feelings?.strongest).toEqual(pip.feelings?.strongest);   // T-831: the same day answered, each in its own nature
    expect(f.feelings).not.toEqual(pip.feelings);                    // (TIDE is not PIP's species, so not PIP's feelings)
    expect(f.life).toEqual(pip.life);
    expect(f.yesterday).toBeNull();                                // a memory is never shared
  });
  it("is put over who it is, and keeps the rest", () => {
    const own = { life: null, feelings: null, dream: "d", friendship: 3, yesterday: "y", month: null, kept: ["k"] };
    expect(ownFacts({ nickname: "TIDE", season: "fall", dream: "another's" }, own)).toEqual({ nickname: "TIDE", season: "fall", ...own });
  });
  it("is what a text to it is thought with", async () => {
    const asked: any[] = [];
    const tiiny = createServer((req, res) => {
      let b = "";
      req.on("data", (c) => (b += c)).on("end", () => {
        if (req.url?.endsWith("/chat/completions")) asked.push(JSON.parse(b));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: [{ id: "fake" }] } : { choices: [{ message: { role: "assistant", content: "hello" } }] }));
      });
    });
    await new Promise<void>((r) => tiiny.listen(0, "127.0.0.1", () => r()));
    const database = join(dir, "c.db"), s = new Store(database);
    for (const [k, v] of [["tiiny.url", `http://127.0.0.1:${(tiiny.address() as AddressInfo).port}/v1`], ["tiiny.model", "fake"], ["tiiny.quick", "fake"]]) s.setSetting(k, v);
    setYours(s, PIP);
    pipsDay(s, now);
    s.setSetting("dreams", JSON.stringify([dream(2, PIP, "PIP's dream of a lantern.", now), dream(1, TIDE, "TIDE's dream of rain.", now)]));
    const server = makeServer({ ...cfg, database });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const post = (p: string, b: unknown) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
      const { path } = await post("/api/text/settings", { trainer: "+1 555 0100" });
      for (const text of ["talk to tide", "how was your night?"]) await post(`${path}/message`, { from: "+1 555 0100", text });
      const system = asked.at(-1).messages[0].content as string;
      expect(system).toContain("You are TIDE");
      expect(system).toContain("TIDE's dream of rain.");
      expect(system).toContain("Today you feel");
      expect(system).not.toContain("PIP");
    } finally { server.close(); tiiny.close(); }
  });
});
