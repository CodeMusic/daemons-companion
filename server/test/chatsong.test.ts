// C-801: CHAT's Sing -- its own verse at once, then the new one if it comes in time (app/sound/chatSong.ts)
import { describe, expect, it } from "vitest";

type Ready = { words: string; ms: number; start: () => void };
const { singChat, NEW_WITHIN_MS } = await import(/* @vite-ignore */ new URL("../../app/sound/chatSong.ts", import.meta.url).pathname);

function stage(o: { aboutAt?: number | "never" | "fails"; own?: boolean; stopAt?: number }) {
  let t = 0;
  const log: [number, string][] = [], said: (string | undefined)[] = [];
  const due: { at: number; go: () => void }[] = [];
  const song = (name: string): Ready => ({ words: name, ms: 10_000, start: () => log.push([t, name]) });
  const run: Promise<void> = singChat({ still: () => t < (o.stopAt ?? Infinity), begun: (w?: string) => said.push(w), onStop: () => {} }, {
    now: () => t,
    pause: async (ms: number) => { t += ms; due.filter((d) => d.at <= t).forEach((d) => d.go()); await null; await null; },
    own: async () => (o.own === false ? null : song("own")),
    about: () => new Promise((ok, no) => {
      if (o.aboutAt === "fails") no(new Error("The hub said no"));
      else if (typeof o.aboutAt === "number") due.push({ at: o.aboutAt, go: () => ok(song("about")) });
    }),
  });
  return { run, log, said, at: () => t };
}

describe("CHAT's Sing (C-801)", () => {
  it("sings its own verse at once, and the new one when that is over", async () => {
    const s = stage({ aboutAt: 6000 });
    await s.run;
    expect(s.log).toEqual([[0, "own"], [10_000, "about"]]);
    expect(s.said).toEqual(["own", "about"]);
  });
  it("waits a little for a new one that is late, and no longer", async () => {
    const late = stage({ aboutAt: 20_000 });
    await late.run;
    expect(late.log[1]).toEqual([20_000, "about"]);
    const never = stage({ aboutAt: "never" });
    await never.run;
    expect(never.log).toEqual([[0, "own"]]);
    expect(never.at()).toBeLessThanOrEqual(NEW_WITHIN_MS + 200);
  });
  it("the hub's NO is not heard of where its own verse was sung; with neither, it says so", async () => {
    const s = stage({ aboutAt: "fails" });
    await s.run;
    expect(s.log).toEqual([[0, "own"]]);
    await expect(stage({ aboutAt: "fails", own: false }).run).rejects.toThrow(/could not sing/);
  });
  it("stopped, nothing follows", async () => {
    const s = stage({ aboutAt: 2000, stopAt: 4000 });
    await s.run;
    expect(s.log).toEqual([[0, "own"]]);
  });
});
