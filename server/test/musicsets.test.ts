// C-843: day and night models on the Tiiny -- the sets, the night window, the song methods, the lanes and the swap
import { describe, expect, it } from "vitest";
import { tiinyIn } from "../src/machine/tiiny.js";
import { KEEP } from "../src/machine/tiinykeep.js";
import { ACE, decideSwap, inNight, Lanes, laneOf, loadedSetOf, methodOf, nightSetOf, SONGGEN, swapSet, windowOf } from "../src/machine/musicsets.js";

const at = (h: number, m = 0) => new Date(2026, 11, 26, h, m);
const W = windowOf(null, null);

describe("C-843: the night window", () => {
  it("is 01:00 to 06:00 unless set, and may cross midnight", () => {
    expect(W).toEqual({ from: 60, until: 360 });
    expect(inNight(at(0, 59), W)).toBe(false);
    expect(inNight(at(1), W)).toBe(true);
    expect(inNight(at(5, 59), W)).toBe(true);
    expect(inNight(at(6), W)).toBe(false);
    const late = windowOf("22:00", "06:00");
    expect(inNight(at(23), late)).toBe(true);
    expect(inNight(at(3), late)).toBe(true);
    expect(inNight(at(12), late)).toBe(false);
    expect(windowOf("nonsense", "25:00")).toEqual(W);
  });
});

describe("C-843: a song's method", () => {
  it("is the one chosen, else the hour's own", () => {
    expect(methodOf("twilight", at(14), W)).toBe("twilight");
    expect(methodOf("sung", at(3), W)).toBe("sung");
    expect(methodOf(undefined, at(14), W)).toBe("sunlight");
    expect(methodOf("other", at(3), W)).toBe("twilight");
    expect(laneOf("sunlight")).toBe("day");
    expect(laneOf("twilight")).toBe("night");
  });
});

describe("C-843: the sets", () => {
  it("night is the day set with SongGeneration in ACE-Step's place, unless set", () => {
    expect(nightSetOf(null, KEEP)).toEqual(KEEP.map((m) => (m === ACE ? SONGGEN : m)));
    expect(nightSetOf("a/b, c/d", KEEP)).toEqual(["a/b", "c/d"]);
  });
  it("the one loaded is night while SongGeneration runs", () => {
    expect(loadedSetOf([{ id: SONGGEN, status: "running" }, { id: ACE, status: "downloaded" }])).toBe("night");
    expect(loadedSetOf([{ id: SONGGEN, status: "downloaded" }, { id: ACE, status: "running" }])).toBe("day");
  });
});

describe("C-843: when to swap", () => {
  const idle = { waiting: 0, busy: false };
  it("goes to night only in the window, with night work waiting and the day lane idle", () => {
    expect(decideSwap({ loaded: "day", night: inNight(at(2), W), nightLane: { waiting: 1, busy: false }, dayLane: idle })).toBe("night");
    expect(decideSwap({ loaded: "day", night: inNight(at(14), W), nightLane: { waiting: 1, busy: false }, dayLane: idle })).toBe(null);
    expect(decideSwap({ loaded: "day", night: true, nightLane: idle, dayLane: idle })).toBe(null);
    expect(decideSwap({ loaded: "day", night: true, nightLane: { waiting: 1, busy: false }, dayLane: { waiting: 0, busy: true } })).toBe(null);
  });
  it("comes back when the night's work is done, or the window ends with nothing making", () => {
    expect(decideSwap({ loaded: "night", night: true, nightLane: idle, dayLane: idle })).toBe("day");
    expect(decideSwap({ loaded: "night", night: true, nightLane: { waiting: 2, busy: false }, dayLane: idle })).toBe(null);
    expect(decideSwap({ loaded: "night", night: false, nightLane: { waiting: 2, busy: false }, dayLane: idle })).toBe("day");
    expect(decideSwap({ loaded: "night", night: false, nightLane: { waiting: 0, busy: true }, dayLane: idle })).toBe(null);
  });
});

describe("C-843: the lanes", () => {
  it("make one song at a time per set, and only while its set is loaded", async () => {
    const lanes = new Lanes();
    lanes.setLoaded("day");
    const order: string[] = [];
    const a = lanes.turn("day").then((done) => { order.push("day 1"); return done; });
    const n = lanes.turn("night").then((r) => { order.push(`night 1 as ${r.as}`); r(); });
    const b = lanes.turn("day").then((done) => { order.push("day 2"); done(); });
    (await a)();
    await b;
    expect(order).toEqual(["day 1", "day 2"]);
    expect(lanes.state("night")).toEqual({ waiting: 1, busy: false });
    lanes.setLoaded("night");
    await n;
    expect(order).toEqual(["day 1", "day 2", "night 1 as night"]);
    expect(lanes.state("night")).toEqual({ waiting: 0, busy: false });
  });
  it("start nothing while the sets change over", async () => {
    const lanes = new Lanes();
    lanes.setLoaded("swap");
    let went = false;
    const d = lanes.turn("day").then((r) => { went = true; r(); });
    await Promise.resolve();
    expect(went).toBe(false);
    lanes.setLoaded("day");
    await d;
    expect(went).toBe(true);
  });
  it("a night song left waiting after the night is made by day", async () => {
    const lanes = new Lanes();
    lanes.setLoaded("day");
    const t0 = at(14).getTime();
    const n = lanes.turn("night", t0);
    expect(lanes.demote(t0 - 1)).toBe(0);            // asked after the night ended: it waits for tonight
    expect(lanes.demote(t0 + 1)).toBe(1);            // still waiting when the night ended: made by day
    const r = await n;
    expect(r.as).toBe("day");
    r();
  });
  it("a night piece that stays (ambient, C-849) waits for the next night instead", async () => {
    const lanes = new Lanes();
    lanes.setLoaded("day");
    const t0 = at(14).getTime();
    const song = lanes.turn("night", t0), amb = lanes.turn("night", t0, { stays: true });
    expect(lanes.demote(t0 + 1)).toBe(1);            // the song only
    (await song)();
    expect(lanes.state("night")).toEqual({ waiting: 1, busy: false });
    lanes.setLoaded("night");
    expect((await amb).as).toBe("night");
  });
  it("starts no night piece once the window has closed, though the night set is still loaded", async () => {
    const lanes = new Lanes();
    lanes.setLoaded("night");
    const first = await lanes.turn("night");
    let second = false;
    const n = lanes.turn("night", Date.now(), { stays: true }).then((r) => { second = true; return r; });
    lanes.setNight(false);
    first();                                          // the last piece of the night finishes after 06:00
    await Promise.resolve();
    expect(second).toBe(false);
    expect(lanes.state("night")).toEqual({ waiting: 1, busy: false });   // so the hub turns back to day
    lanes.setNight(true);
    (await n)();
    expect(second).toBe(true);
  });
});

describe("C-843: a swap through the gate", () => {
  it("stops the old set's own models, then starts the new one's and waits for them to run", async () => {
    const t = tiinyIn((k) => ({ "tiiny.url": "http://seer.test:4000/v1", "tiiny.key": "k", "tiiny.stream": "http://seer.test:4001/v1" } as Record<string, string>)[k] ?? null)!;
    const running = new Set([...KEEP]);
    const asked: string[] = [];
    const f = (async (u: string, o?: RequestInit) => {
      const m = u.match(/\/tiiny\/models\/(.+)\/(start|stop)$/);
      if (m) { asked.push(`${m[2]} ${m[1]}`); if (m[2] === "stop") running.delete(m[1]); else running.add(m[1]); return new Response("{}"); }
      return new Response(JSON.stringify({ data: [...KEEP, SONGGEN].map((id) => ({ id, status: running.has(id) ? "running" : "downloaded" })) }));
    }) as unknown as typeof fetch;
    const night = nightSetOf(null, KEEP);
    expect(await swapSet(t, night, KEEP, f, 0)).toBe(true);
    expect(asked).toEqual([`stop ${ACE}`, `start ${SONGGEN}`]);
    expect(running.has(SONGGEN) && !running.has(ACE)).toBe(true);
  });
});

describe("C-843: THE HUB card's line", () => {
  it("says which set is loaded and what is left", async () => {
    const { setsLine } = await import("../src/machine/musicsets.js");
    const idle = { waiting: 0, busy: false };
    expect(setsLine({ loaded: "day", day: idle, night: idle })).toBe("Day models.");
    expect(setsLine({ loaded: "day", day: idle, night: { waiting: 1, busy: false } })).toBe("Day models; 1 song waiting for the night.");
    expect(setsLine({ loaded: "night", day: idle, night: { waiting: 2, busy: true } })).toBe("Night models: 3 songs left to grow.");
    expect(setsLine({ loaded: "swap", day: idle, night: idle })).toMatch(/changing over/);
  });
});
