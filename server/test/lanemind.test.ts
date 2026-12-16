// EUDAIMONIA SOCIAL stage 3: a lane's daemon's mind on the hub (psyche/lanemind.ts) and the routes the site reaches it by,
// and the picture a lane's daemon posts (its sprite as FLUX.2 klein's reference when it is in the picture).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { keptFromJson, laneBonds, laneEvents, laneLitMind, laneMind, laneWho, mindFromJson, natureFrom } from "../src/psyche/lanemind.js";
import { PUSHES } from "../src/psyche/mind/pushes.js";
import natures from "../data/natures.json" with { type: "json" };
import species from "../data/species.json" with { type: "json" };

describe("a lane's mind", () => {
  const now = Date.UTC(2026, 11, 13, 20);
  it("reads a nature safely, and a kept mind only when it is one", () => {
    expect(natureFrom([1, 2, 30, -40, "x"])).toEqual({ O: 1, C: 2, E: 10, A: -10, N: 0 });
    expect(natureFrom(null)).toEqual({ O: 0, C: 0, E: 0, A: 0, N: 0 });
    expect(mindFromJson("{nope")).toBeNull();
    expect(mindFromJson(JSON.stringify({ v: 2 }))).toBeNull();
  });
  it("takes only the core's own kinds, never shifts of a lane's own, in time order", () => {
    const got = laneEvents([{ kind: "liked", at: now - 10 }, { kind: "not-a-kind", at: now }, { kind: "made-up", at: now },
                            { kind: "posted", at: now - 20, shifts: { glad: 10 } },
                            { kind: "liked-by-user", at: now + 99_999, why: "  Chris liked the necklace  " }, null, "x"], now);
    expect(got.map((e) => e.kind)).toEqual(["posted", "liked", "made-up", "liked-by-user"]);
    expect(got[3]).toMatchObject({ at: now, why: "Chris liked the necklace", together: true });
    expect(got.some((e) => "shifts" in e)).toBe(false);
  });
  it("is pushed by SOCIAL's events, and starts again for another species", () => {
    const n = natureFrom([2, 0, 3, 1, -1]);
    const first = laneMind(null, n, [], now);
    const liked = laneMind(first.mind, n, laneEvents([{ kind: "befriended-by-user", at: now }], now), now);
    expect(liked.state.mood.belonging).toBeGreaterThan(first.state.mood.belonging);
    const jab = laneMind(liked.mind, n, laneEvents([{ kind: "gossiped-about", at: now }], now), now);
    expect(jab.state.mood.afraid).toBeGreaterThan(liked.state.mood.afraid);
    const other = laneMind(jab.mind, natureFrom([0, 0, 0, 0, 0]), [], now);
    expect(other.state.mood).toEqual(laneMind(null, natureFrom([0, 0, 0, 0, 0]), [], now).state.mood);   // nothing carried across
  });
  it("names SOCIAL's kinds in the one table, and a nature for every species", () => {
    for (const k of ["liked", "liked-by-user", "commented-kind", "commented-jab", "ignored", "gossiped-about", "befriended",
                     "befriended-by-user", "declined", "posted", "bought", "trip-day"]) expect(PUSHES[k], k).toBeTruthy();
    const table = (natures as { natures: Record<string, number[]> }).natures;
    // every daemon of the INDEX; the unnamed placeholder slots (MISSINGNO, the "?" run) have none and read as zeros
    for (const [id, sp] of Object.entries(species as Record<string, { name: string }>))
      if (/^\d+$/.test(id) && /^[A-Z]/.test(sp.name) && sp.name !== "MISSINGNO") expect(table[id], `${id} ${sp.name}`).toHaveLength(5);
  });
});

describe("a lane's mind, memory-lit (T-831)", () => {
  const now = Date.UTC(2026, 11, 13, 20);
  const n = natureFrom([0, 0, 0, 0, 0]);
  const who = laneWho("art", ["GROWTH"]);
  it("gives each lane a seed and its species' sides", () => {
    expect(who.sides).toEqual(["REASON"]);
    expect(laneWho("art", []).seed).toBe(who.seed);
    expect(laneWho("game", []).seed).not.toBe(who.seed);
  });
  it("still reads a bare mind kept before memory came, with an empty memory", () => {
    const bare = laneMind(null, n, [], now).mind;
    const kept = keptFromJson(JSON.stringify(bare));
    expect(kept?.mind).toEqual(bare);
    expect(kept?.memory.traces).toEqual([]);
    expect(keptFromJson("{nope")).toBeNull();
  });
  it("feels a second ignore in a row more than the first", () => {
    const fresh = laneLitMind(null, n, who, laneEvents([{ kind: "ignored", at: now - 3_600_000 }, { kind: "ignored", at: now }], now), now);
    const alone = laneLitMind(null, n, who, laneEvents([{ kind: "ignored", at: now }], now), now);
    expect(fresh.kept.memory.traces[1].push.belonging!).toBeLessThan(alone.kept.memory.traces[0].push.belonging!);   // it wears
    expect(fresh.kept.memory.traces).toHaveLength(2);
    expect(alone.kept.memory.traces).toHaveLength(1);
  });
  it("keeps its memory as JSON, with tags, and starts again for another species", () => {
    const a = laneLitMind(null, n, who, laneEvents([{ kind: "liked", at: now, tags: ["Bootrom"] }], now), now);
    const back = keptFromJson(JSON.stringify(a.kept));
    expect(back?.memory.traces[0].tags).toEqual(["bootrom"]);
    const other = laneLitMind(back, natureFrom([5, 0, 0, 0, 0]), who, [], now);
    expect(other.kept.memory.traces).toEqual([]);
  });
  it("FAMILIES: keeps the partner and family bonds SOCIAL sends, held to 0..10, and rests companionship higher with a partner", () => {
    expect(laneBonds({ partner: 14, family: "3", other: 9 })).toEqual({ partner: 10, family: 3 });
    expect(laneBonds(null)).toEqual({});
    const alone = laneLitMind(null, n, who, [], now);
    const paired = laneLitMind(alone.kept, n, who, [], now + 1, undefined, { partner: 8, family: 4 });
    expect(paired.kept.mind.partner).toBe(8);
    expect(paired.kept.mind.family).toBe(4);
    expect(paired.state.base.companionship).toBeGreaterThan(alone.state.base.companionship);
  });
});

describe("the routes", () => {
  const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null, talk: { url: "http://10.255.255.1:5678/webhook", secretEnv: "NONE" } });
  let port = 0;
  beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r())); port = (server.address() as AddressInfo).port; });
  afterAll(() => server.close());
  const at = (p: string, body?: unknown) => fetch(`http://127.0.0.1:${port}${p}`, body === undefined ? {} :
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("keeps a lane's mind between calls", async () => {
    expect((await at("/api/mind/lane/art")).status).toBe(400);
    expect((await at("/api/mind/lane/NOPE?species=1")).status).toBe(404);
    const before = (await (await at("/api/mind/lane/art?species=1")).json()).state;
    expect(before.nature).toBeTruthy();
    const after = (await (await at("/api/mind/lane/art", { species: 1, events: [{ kind: "befriended", at: Date.now() }] })).json()).state;
    expect(after.mood.belonging).toBeGreaterThan(before.mood.belonging);
    const again = (await (await at("/api/mind/lane/art?species=1")).json()).state;
    expect(again.mood.belonging).toBeCloseTo(after.mood.belonging, 1);
  });

  it("asks for a picture and says how it goes", async () => {
    expect((await at("/api/ai/social/picture", { species: 1 })).status).toBe(400);
    const r = await at("/api/ai/social/picture", { species: 1, scene: "A gold necklace on a stand.", self: true });
    expect(r.status).toBe(202);
    const { id } = await r.json();
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    const s = await (await at(`/api/ai/social/picture/${id}`)).json();
    expect(["painting", "failed"]).toContain(s.state);
    expect((await at(`/api/ai/social/picture/${"0".repeat(16)}`)).status).toBe(404);
    expect((await at(`/api/ai/social/picture/${id}.png`)).status).toBe(404);
  });
});
