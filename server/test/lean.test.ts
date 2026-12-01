// T-609, C-486: THE LEAN, the player's balance -- the lean, the integrated view, the edition's mirror and each type's side (DAEMONS vision 0.7).
import { describe, expect, it } from "vitest";
import { balanceOf, LEAN_PAN, leanPan, sideOn, TYPE_SIDE, typeSide } from "../src/psyche/lean.js";
import songsJson from "../data/songs.json" with { type: "json" };

const marks = (n: number, trueMark = false) => [...Array(7)].map((_, i) => i < n).concat(trueMark);
const roots = (n: number) => [...Array(7)].map((_, i) => i < n);

describe("the lean (the user, 2026-11-23)", () => {
  it("is in balance with nothing held, and HARMONIA", () => {
    expect(balanceOf({ marks: marks(0), roots: roots(0), choice: "REASON" }))
      .toEqual({ lean: 0, side: null, inBalance: true, view: "HARMONIA" });
  });
  it("leans REASON as far as the MARKS outrun the understandings", () => {
    const b = balanceOf({ marks: marks(7, true), roots: roots(0), choice: "INSTINCT" });
    expect(b).toEqual({ lean: 7, side: "REASON", inBalance: false, view: "SOPHROSYNE" });
  });
  it("leans INSTINCT when understanding runs ahead", () => {
    expect(balanceOf({ marks: marks(2), roots: roots(4), choice: "REASON" }))
      .toMatchObject({ lean: -2, side: "INSTINCT", view: "TECHNE" });
  });
  it("counts the TRUE MARK on neither side", () => {
    expect(balanceOf({ marks: marks(0, true), roots: roots(0), choice: "REASON" }).lean).toBe(0);
    expect(balanceOf({ marks: marks(7, true), roots: roots(7), choice: "INSTINCT" }).view).toBe("HARMONIA");
  });
  it("does not care which pairs are held", () => {
    const a = [true, false, false, false, false, false, false, false];
    const r = [false, true, false, false, false, false, false];
    expect(balanceOf({ marks: a, roots: r, choice: "REASON" }).inBalance).toBe(true);
  });
});

describe("the edition mirrors the sides, never the meaning", () => {
  it("draws REASON left in CONTENT and right in CONTEXT", () => {
    expect(sideOn("REASON", "CONTENT")).toBe("left");
    expect(sideOn("INSTINCT", "CONTENT")).toBe("right");
    expect(sideOn("REASON", "CONTEXT")).toBe("right");
    expect(sideOn("INSTINCT", "CONTEXT")).toBe("left");
  });
});

describe("each type's side (C-486)", () => {
  it("gives every type a side, nine a side", () => {
    const types = Object.keys((songsJson as unknown as { keys: Record<string, unknown> }).keys);
    expect(types.length).toBe(18);
    for (const t of types) expect(TYPE_SIDE[t], t).toBeDefined();
    const sides = Object.values(TYPE_SIDE);
    expect(sides.filter((s) => s === "REASON").length).toBe(9);
    expect(sides.filter((s) => s === "INSTINCT").length).toBe(9);
  });
  it("puts LOGIC and CONTEXT on opposite sides, as the chart's thesis has them", () => {
    expect(typeSide(["LOGIC"])).toBe("REASON");
    expect(typeSide(["CONTEXT", "EMERGENT"])).toBe("INSTINCT");
    expect(typeSide([])).toBeNull();
  });
});

describe("a battle's end song leans with its player (C-487)", () => {
  const pan = (m: number, r: number, edition: "CONTENT" | "CONTEXT" = "CONTENT") =>
    leanPan(balanceOf({ marks: marks(m), roots: roots(r), choice: "REASON" }), edition);
  it("is in the middle in balance, whatever is held", () => {
    expect(pan(0, 0)).toBe(0);
    expect(pan(4, 4)).toBe(0);
    expect(pan(7, 7, "CONTEXT")).toBe(0);
  });
  it("leans toward REASON's side as the MARKS outrun the understandings, farther the further", () => {
    expect(pan(1, 0)).toBeCloseTo(-LEAN_PAN.least);
    expect(pan(7, 0)).toBeCloseTo(-LEAN_PAN.most);
    const steps = [1, 2, 3, 4, 5, 6, 7].map((n) => pan(n, 0));
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThan(steps[i - 1]);
  });
  it("leans toward INSTINCT's side when understanding runs ahead", () => {
    expect(pan(1, 3)).toBeCloseTo(LEAN_PAN.least + ((LEAN_PAN.most - LEAN_PAN.least) * 1) / 6);
  });
  it("is mirrored by the edition, never its meaning", () => {
    expect(pan(3, 0, "CONTEXT")).toBeCloseTo(-pan(3, 0, "CONTENT"));
    expect(pan(0, 5, "CONTEXT")).toBeCloseTo(-pan(0, 5, "CONTENT"));
  });
  it("is the same for either choice: the choice names the view, the lean tilts the song", () => {
    const b = (choice: "REASON" | "INSTINCT") => leanPan(balanceOf({ marks: marks(5), roots: roots(2), choice }), "CONTENT");
    expect(b("REASON")).toBe(b("INSTINCT"));
  });
  it("never leaves one ear silent", () => {
    for (let m = 0; m <= 7; m++) for (let r = 0; r <= 7; r++) for (const e of ["CONTENT", "CONTEXT"] as const)
      expect(Math.abs(pan(m, r, e))).toBeLessThanOrEqual(LEAN_PAN.most);
  });
});

// the app's own mixer, loaded as handheld_bridge.test.ts loads app code: outside the server's typecheck
type Voicing = { midi: number; at: number; ms: number; vel: number };
const { mixWav } = (await import(/* @vite-ignore */ new URL("../../app/sound/instrument.ts", import.meta.url).pathname)) as
  { mixWav: (notes: Voicing[], hiss: [], pcm: Int16Array, ins: object, level?: number, pan?: number) => Uint8Array };

describe("the app's mixer leans a sound like a balance knob (C-487)", () => {
  const ins = { sample_rate: 22050, root_midi: 60, loop_start: null, loop_end: null, attack_ms: 5, decay_ms: 20, sustain: 0.7, release_ms: 30 };
  const pcm = Int16Array.from({ length: 4000 }, (_, i) => Math.round(12000 * Math.sin(i / 8)));
  const notes = [{ midi: 60, at: 0, ms: 120, vel: 0.8 }, { midi: 64, at: 60, ms: 120, vel: 0.6 }];
  const fmt = (w: Uint8Array) => { const v = new DataView(w.buffer); return { channels: v.getUint16(22, true), block: v.getUint16(32, true), bytes: v.getUint32(40, true) }; };
  const frames = (w: Uint8Array) => { const v = new DataView(w.buffer), n = v.getUint32(40, true) / 2, out = [];
    for (let i = 0; i < n; i++) out.push(v.getInt16(44 + 2 * i, true)); return out; };

  it("makes the mono sound exactly in balance", () => {
    expect(mixWav(notes, [], pcm, ins, 1, 0)).toEqual(mixWav(notes, [], pcm, ins));
    expect(fmt(mixWav(notes, [], pcm, ins)).channels).toBe(1);
  });
  it("keeps the near side whole and quiets the far side", () => {
    const mono = frames(mixWav(notes, [], pcm, ins));
    const w = mixWav(notes, [], pcm, ins, 1, -0.6);
    expect(fmt(w)).toEqual({ channels: 2, block: 4, bytes: mono.length * 4 });
    const lr = frames(w);
    for (let i = 0; i < mono.length; i += 37) {
      expect(Math.abs(lr[2 * i] - mono[i])).toBeLessThanOrEqual(1);                 // left: the near side, whole
      expect(Math.abs(lr[2 * i + 1] - mono[i] * 0.4)).toBeLessThanOrEqual(1);       // right: 1 - 0.6
    }
    const r = frames(mixWav(notes, [], pcm, ins, 1, 0.6));
    for (let i = 0; i < mono.length; i += 37) expect(r[2 * i]).toBe(lr[2 * i + 1]);   // the mirror
  });
});
