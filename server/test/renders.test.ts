// C-508: REVERIE's renders -- made once on asking, one at a time; past the limit the oldest unplayed go, never a drift
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderArgs, renderPlan, renderSeconds, Renders } from "../src/machine/reverierenders.js";
import type { DriftFile } from "../src/psyche/drift.js";

const drift = (id: string, minutes = 10, bed = true): DriftFile => ({
  id, kind: "sleep", meta: { name: id.toUpperCase(), durationSec: minutes * 60 },
  entrainment: { ramp: "linear", scenes: [{ atSec: 0, beatHz: 10 }, { atSec: minutes * 60, beatHz: 3 }] },
  audio: { binaural: { carrierHz: 200 }, beds: bed ? [{ source: "noise", type: "pink", level: 0.2 }] : [] } });
const T = (n: number) => ({ id: n.toString(16).padStart(32, "0"), file: "/the/piece.m4a", carrier: 220 });
const settle = (r: Renders) => new Promise((ok) => setTimeout(ok, 30)).then(() => r);

describe("REVERIE's renders", () => {
  it("asks ffmpeg for both ears, every stage, the bed and a fade", () => {
    const a = renderArgs(drift("x", 10), 220), graph = a[a.indexOf("-filter_complex") + 1];
    expect(renderSeconds(drift("x", 10))).toBe(600);
    expect(a.filter((x) => x.startsWith("sine=")).length % 2).toBe(0);
    expect(a.some((x) => x.startsWith("anoisesrc=color=pink"))).toBe(true);
    expect(graph).toMatch(/join=inputs=2:channel_layout=stereo/);
    expect(graph).toMatch(/afade=t=out:st=540:d=60/);
    expect(renderArgs(drift("y", 10, false), 220)[renderArgs(drift("y", 10, false), 220).indexOf("-filter_complex") + 1]).toMatch(/amix=inputs=2/);
  });
  it("makes one once, says when it failed, and lets the oldest unplayed go past the limit", async () => {
    const dir = mkdtempSync(join(tmpdir(), "renders-")), made: string[] = [];
    const fake = async (_a: string[], _i: Record<string, string>, out: Record<string, string>) => { made.push(out.mp3); writeFileSync(out.mp3, Buffer.alloc(400)); };
    const r = new Renders(dir, 1000, fake as never);
    const a = r.ask(drift("a"), T(1));
    expect(r.ask(drift("a"), T(1))).toBe(a);                          // asked again while making: the same one
    await settle(r);
    expect(r.byId(a.id)?.state).toBe("ready");
    r.ask(drift("b"), T(2)); await settle(r);
    expect(r.file(a.id)).toBeTruthy();                                // a is played now, so b is the oldest unplayed
    r.ask(drift("c"), T(3)); await settle(r);                          // 1200 bytes > 1000: one goes
    expect(r.list().map((x) => x.drift).sort()).toEqual(["a", "c"]);
    expect(made.length).toBe(3);
    const broken = new Renders(mkdtempSync(join(tmpdir(), "renders-")), 1000, (async () => { throw new Error("ffmpeg said no"); }) as never);
    const f = broken.ask(drift("d"), T(4)); await settle(broken);
    expect(broken.byId(f.id)).toMatchObject({ state: "failed", error: "ffmpeg said no" });
  });

  const machine = (o = {}): DriftFile => ({ ...drift("m", 45), machine: { wave: "square", glitch: { perSec: 0.6, level: 0.5 }, waver: { what: "beat", deltaHz: 0.5, periodSec: 8 } },
    audio: { binaural: { carrierHz: 200 }, isochronic: { level: 0.2, voice: "glitch" } }, ...o });
  it("C-573: a machine's voice in place of the sines, and the pulse, each a loop through its stage", () => {
    const { args: a, loops } = renderPlan(machine(), 220), graph = a[a.indexOf("-filter_complex") + 1];
    const ins = a.filter((x) => x.startsWith("@in:")).map((x) => x.slice(4));
    expect(a.some((x) => x.startsWith("sine="))).toBe(false);
    expect(ins.filter((x) => x !== "piece").every((x) => loops[x])).toBe(true);
    expect(Object.keys(loops).length).toBeLessThanOrEqual(84);
    expect(graph).toMatch(/\[m\]\[b\]\[i\]amix=inputs=3/);
    const secs = a.flatMap((x, i) => (x === "-t" ? [Number(a[i + 1])] : []));
    expect(secs.reduce((x, y) => x + y, 0)).toBe(2 * 2700);                  // both layers, the whole way
    const only = renderPlan({ ...drift("i"), audio: { isochronic: { toneHz: 300 } } }, 220);   // a pulse under plain sines
    expect(only.args.some((x) => x.startsWith("sine="))).toBe(true);
    expect(Object.keys(only.loops).every((x) => x.startsWith("iso30000x"))).toBe(true);
  });
  it("C-573: makes the loops, lets them go, and makes again a render from before them", async () => {
    const dir = mkdtempSync(join(tmpdir(), "renders-")), d = machine({ entrainment: { ramp: "step", scenes: [{ atSec: 0, beatHz: 6 }] } });
    let seen: string[] = [];
    const fake = async (_a: string[], i: Record<string, string>, out: Record<string, string>) => { seen = Object.values(i).slice(1).map((f) => readFileSync(f).toString("latin1", 0, 4)); writeFileSync(out.mp3, "x"); };
    const id = `${d.id}--${T(1).id}`;
    writeFileSync(join(dir, "renders.json"), JSON.stringify([{ id, drift: d.id, track: T(1).id, name: "M", state: "ready", asked: "2026-12-01", seconds: 600 }]));
    const r = new Renders(dir, 1000, fake as never);
    expect(r.ask(d, T(1)).state).toBe("making");
    for (let n = 0; n < 200 && r.byId(id)?.state === "making"; n++) await new Promise((ok) => setTimeout(ok, 20));
    expect(r.byId(id)).toMatchObject({ state: "ready", layers: true });
    expect(seen).toEqual(["RIFF", "RIFF"]);
    await settle(r);
    expect(readdirSync(dir).filter((f) => f.startsWith("loops-"))).toEqual([]);
    expect(r.ask(d, T(1)).state).toBe("ready");                             // made with them: kept
  });
});
