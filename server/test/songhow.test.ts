// T-831, SONGS OF THE MIND (DAEMONS docs/superpowers/plans/2026-12-13-songs-of-the-mind.md, Task 3): the hub's How for
// a species' song -- each part by its own form's nature, the singer's mood when a daemon sings it.
import { describe, expect, it } from "vitest";
import { Store } from "../src/shared/db.js";
import { natureOfSpecies, songHow } from "../src/core.js";
import { REST, inTime, styleFor, styleOf } from "../src/psyche/songstyle.js";
import { songOf, withChorus } from "../src/damagotchi/ownsong.js";

describe("songHow", () => {
  const now = new Date("2026-10-12T12:00:00Z");
  it("voices each form by its own nature, the era by the first", () => {
    const h = songHow(new Store(":memory:"), 3, now);
    expect(h.styles).toHaveLength(3);
    expect(h.styles[0]).toEqual(styleOf(natureOfSpecies(1), natureOfSpecies(1)));
    expect(h.styles[2]).toEqual(styleOf(natureOfSpecies(3), natureOfSpecies(1)));
    expect(h.names).toEqual(songOf(3).map((p) => p.name));
  });
  it("is the calm performance for a species only remembered, and on a quiet log", () => {
    expect(songHow(new Store(":memory:"), 1, now).perf).toEqual(REST);
    const st = new Store(":memory:");
    expect(Math.abs(songHow(st, 1, now, null).perf.tempo - 1)).toBeLessThan(0.05);   // at rest: only half its nature's resting mood shows
  });
  it("is felt when the daemon is", () => {
    const st = new Store(":memory:");
    for (let i = 0; i < 6; i++) st.logInteraction("walk", null, new Date(now.getTime() - (i + 1) * 600000));
    const h = songHow(st, 1, now, null);
    expect(h.perf).not.toEqual(REST);
  });
  it("answers for a species with no nature or song", () => {
    const h = songHow(new Store(":memory:"), 99999, now);
    expect(h.styles).toEqual([styleOf(null, null)]);
  });
  it("finds a lesson's one part and a chorus by name", () => {
    const h = songHow(new Store(":memory:"), 3, now), parts = songOf(3);
    expect(styleFor(h, parts[2], 0)).toBe(h.styles[2]);
    const { parts: sung } = withChorus(parts, parts.map(() => 1));
    sung.forEach((p, i) => expect(styleFor(h, p, i)).toBe(p.name === "CHORUS" ? h.styles[2] : h.styles[parts.findIndex((q) => q.name === p.name)]));
  });
  it("keeps the written tempo under a sung voice", () => {
    const h = { ...songHow(new Store(":memory:"), 1, now), perf: { ...REST, tempo: 1.2, drift: 0.5, level: 1.1 } };
    expect(inTime(h).perf).toMatchObject({ tempo: 1, drift: 0, level: 1.1 });
  });
});
