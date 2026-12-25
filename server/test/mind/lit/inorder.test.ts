// T-831: MEMORY-LIT FEELINGS, IN ORDER
import { describe, expect, it } from "vitest";
import { DAY, HOUR } from "../../../src/psyche/mind/curve.js";
import { PUSHES } from "../../../src/psyche/mind/pushes.js";
import { inOrder } from "../../../src/psyche/mind/lit/inorder.js";
import { fold, memoryNew, remember } from "../../../src/psyche/mind/lit/memory.js";
import type { Memory } from "../../../src/psyche/mind/lit/types.js";

const T0 = Date.UTC(2026, 11, 1, 8);
const feel = (m: Memory, kind: string, at: number) => remember(m, { kind, at }, PUSHES[kind].shifts, at);
const row = (kind: string) => PUSHES[kind].shifts;

describe("IN ORDER (T-831)", () => {
  it("is exactly 1, with no why, when nothing is remembered", () => expect(inOrder(memoryNew(), { kind: "feed", at: T0 }, row("feed"), T0)).toEqual({ factor: 1, why: null }));

  it("feels a meal after three missed meals with relief", () => {
    let m = memoryNew();
    for (let i = 0; i < 3; i++) m = feel(m, "missed-meal", T0 + i * HOUR);
    const r = inOrder(m, { kind: "feed", at: T0 + 4 * HOUR }, row("feed"), T0 + 4 * HOUR);
    expect(r.factor).toBeCloseTo(1.45, 3);
    expect(r.why).toBe("after missed-meal x3");
  });

  it("never names the company's meeting, even remembered as a bad turn (C-836)", () => {
    for (const kind of ["will-heard", "will-planted"]) for (const [n, why] of [[1, "after a bad turn"], [3, "after 3 bad turns"]] as const) {
      let m = memoryNew();
      for (let i = 0; i < n; i++) m = remember(m, { kind, at: T0 + i * HOUR }, PUSHES["missed-meal"].shifts, T0 + i * HOUR);   // as bad memories can colour it
      expect(inOrder(m, { kind: "feed", at: T0 + 4 * HOUR }, row("feed"), T0 + 4 * HOUR).why).toBe(why);
    }
  });

  it("lets a bad streak wear, held to 1.5", () => {
    let m = memoryNew();
    for (let i = 0; i < 9; i++) m = feel(m, "missed-meal", T0 + i * HOUR);
    expect(inOrder(m, { kind: "missed-meal", at: T0 + 10 * HOUR }, row("missed-meal"), T0 + 10 * HOUR).factor).toBe(1.5);
  });

  it("feels a win straight after a loss by contrast", () => {
    const m = feel(memoryNew(), "lost", T0);
    expect(inOrder(m, { kind: "won", at: T0 + HOUR }, row("won"), T0 + HOUR)).toEqual({ factor: 1.1, why: "straight after a bad turn" });
  });

  it("feels the usual breakfast less, and a meal at 3 a.m. more", () => {
    let m = memoryNew();
    for (let d = 0; d < 6; d++) m = feel(m, "feed", T0 + d * DAY);
    m = fold(m, T0 + 14 * DAY);
    const usual = T0 + 14 * DAY + 10 * 60_000;
    m = feel(m, "feed", usual - DAY);
    expect(inOrder(m, { kind: "feed", at: usual }, row("feed"), usual)).toEqual({ factor: 0.8, why: "as usual" });
    const night = usual - 5 * HOUR - 10 * 60_000;
    expect(inOrder(m, { kind: "feed", at: night }, row("feed"), night)).toEqual({ factor: 1.2, why: "out of its hours" });
  });

  it("never reads what came after the event, nor a stamp from the future", () => {
    let m = memoryNew();
    for (let i = 0; i < 3; i++) m = feel(m, "missed-meal", T0 + (i + 5) * HOUR);
    expect(inOrder(m, { kind: "feed", at: T0 }, row("feed"), T0).factor).toBe(1);
  });

  it("takes the day's factor, held to 0.5..1.5", () => {
    expect(inOrder(memoryNew(), { kind: "feed", at: T0, day: 3 }, row("feed"), T0).factor).toBe(1.5);
  });
});
