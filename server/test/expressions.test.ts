import { describe, expect, it } from "vitest";
import { drawnAs, EXPRESSIONS, expressionFor, eyePatch, faceOf, shade, shadePalette } from "../src/damagotchi/expressions.js";
import { feelingsOf } from "../src/psyche/feelings.js";
import { AXES, DEFAULT_CONFIG, mindNew, mindRead, type Mood, type State } from "../src/psyche/mind/index.js";

// T-831: an expression reads ONE MIND's State -- each mood as a face sees it, half raw and half from its base
const T = Date.parse("2026-10-12T12:00:00Z");
const REST = mindRead(mindNew({ O: 0, C: 0, E: 0, A: 0, N: 0 }, T), T, DEFAULT_CONFIG);
const feeling = (p: Partial<Mood> & { restless?: number }): State => {
  const { restless = 0, ...mood } = p;
  return { ...REST, mood: { ...REST.mood, ...mood }, restless };
};

describe("expressions on any sprite (C-119)", () => {
  it("leaves a colour as it was in the plain shade", () => {
    for (const c of [[0, 0, 0], [255, 255, 255], [200, 120, 40], [12, 200, 240], [148, 148, 148]])
      expect(shade(c, EXPRESSIONS.awake.shade)).toEqual(c);
  });

  it("dims and cools a daemon asleep, as on the mock-up sheet", () => {
    const [r, g, b] = shade([230, 150, 200], EXPRESSIONS.asleep.shade);
    expect(r + g + b).toBeLessThan(230 + 150 + 200);       // darker
    expect(b).toBeGreaterThan(r * 0.6);                    // and toward blue
  });

  it("shades the body and the second ramp only -- the clear colour and the streaks keep theirs", () => {
    const pal = Array.from({ length: 16 }, (_, i) => [i * 15, 100, 200 - i * 10]);
    expect(shadePalette(pal, EXPRESSIONS.glad)).toHaveLength(10);
  });

  it("shows sleep before any feeling, then the feeling furthest past its threshold", () => {
    expect(expressionFor({ tired: "asleep" }, feeling({ glad: 9 })).name).toBe("asleep");
    expect(expressionFor({ tired: "drowsy" }, feeling({ mad: 9 })).name).toBe("drowsy");
    expect(expressionFor({ tired: "awake" }, feeling({ glad: 2 })).name).toBe("awake");      // under its threshold
    expect(expressionFor({ tired: "awake" }, feeling({ glad: 3, sad: 6 })).name).toBe("sad");
    expect(expressionFor({ tired: "awake" }, feeling({ afraid: 4 })).name).toBe("afraid");
    expect(expressionFor({ tired: "awake" }, feeling({ afraid: -8 })).name).toBe("awake");    // calm is just being itself
    expect(expressionFor({ tired: "awake" }, feeling({ restless: 5 })).name).toBe("restless");
    expect(expressionFor({ tired: "awake" }, null).name).toBe("awake");
  });

  it("reads a mood against the daemon's own base: a timid nature is not always afraid", () => {
    const timid = mindRead(mindNew({ O: 0, C: 0, E: 0, A: 0, N: 9 }, T), T, DEFAULT_CONFIG);
    expect(timid.mood.afraid).toBe(3);                                         // it rests at afraid 3, past 2.5 raw
    expect(expressionFor({ tired: "awake" }, timid).name).toBe("awake");      // but a face sees half of that
  });

  it("is sad when it has gone hungry for days, whatever its mood (C-266, until care is an event)", () => {
    const hungry = { hunger: 70, thirst: 30 } as const;
    expect(expressionFor({ tired: "awake" }, feeling({ glad: 3 }), null, hungry).name).toBe("sad");
    expect(expressionFor({ tired: "awake" }, feeling({ glad: 3 }), null, { hunger: 0, thirst: 0 }).name).toBe("glad");
  });

  it("shows the feeling the bridge says is strongest, for any mind (200 of them)", () => {
    const SHOWS = [["glad", "glad", 25], ["mad", "mad", 25], ["sad", "sad", 25], ["calm", "afraid", -25], ["restless", "restless", 45]] as const;
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 200; i++) {
      const mood = Object.fromEntries(AXES.map((a) => [a, Math.round((rnd() * 20 - 10) * 100) / 100])) as Mood;
      const base = Object.fromEntries(AXES.map((a) => [a, Math.round((rnd() * 8 - 4) * 100) / 100])) as Mood;
      const s: State = { ...REST, mood, base, restless: Math.round(rnd() * 10 * 100) / 100 };
      const f = feelingsOf(s, T);
      let want = "awake", by = 1;
      for (const [axis, name, at] of SHOWS) { const past = f[axis] / at; if (past >= by) { want = name; by = past; } }
      expect(expressionFor({ tired: "awake" }, s).name, JSON.stringify(s.mood)).toBe(want);
    }
  });

  it("gives every expression a whole description a host can draw without rules of its own", () => {
    for (const e of Object.values(EXPRESSIONS)) {
      expect(e.shade.tint).toHaveLength(3);
      if (e.mark) { expect(e.mark.rows).toHaveLength(8); for (const r of e.mark.rows) expect(r).toMatch(/^[.#o]{8}$/); }
    }
  });

  it("closes the eyes it knows, and paints nothing for a daemon whose eyes no one has checked", () => {
    const care = faceOf("crank")!;
    const closed = expressionFor({ tired: "asleep" }, null, care).patch;
    expect(closed.length).toBe(4);                                    // two eyes: each filled, then a line across
    expect(closed[1]).toMatchObject({ h: 1, w: 6 });                  // the line (CRANK's eyes are six wide; C-311)
    expect(expressionFor({ tired: "asleep" }, null, null).patch).toEqual([]);
    expect(expressionFor({ tired: "awake" }, null, care).patch).toEqual([]);   // awake: its own eyes
  });

  it("closes a one-pixel eye visibly -- the line is at least two pixels wide", () => {
    const line = eyePatch(faceOf("archiver")!, EXPRESSIONS.asleep).filter((p) => p.h === 1 && p.w >= 2);
    expect(line).toHaveLength(2);
  });

  it("lids half the eye when sleepy or sad, and draws an upturned arc when glad", () => {
    const f = faceOf("crank")!;
    expect(eyePatch(f, EXPRESSIONS.drowsy).every((p) => p.h === 3)).toBe(true);   // the top half of a 6-high eye
    const glad = eyePatch(f, EXPRESSIONS.glad);
    const arc = glad.filter((p) => p.h === 1);
    expect(Math.min(...arc.map((p) => p.y))).toBeLessThan(Math.max(...arc.map((p) => p.y)));   // the middle above the ends
  });

  it("draws any expression by name for a bench check, as a host would receive it, and nothing for a name it lacks", () => {
    const care = faceOf("crank")!;
    expect(drawnAs("asleep", care)).toEqual(expressionFor({ tired: "asleep" }, null, care));
    expect(drawnAs("glad", null)?.patch).toEqual([]);
    expect(drawnAs("sulking", care)).toBeNull();
  });
});
