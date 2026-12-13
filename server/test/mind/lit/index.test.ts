// T-831: MEMORY-LIT FEELINGS, litPush: the proof that the core is unchanged through it, and what memory does
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, litFold, litPush, litRead, memoryNew, mindNew, mindPush, mindRead, mindSettle, type LitWho, type Memory, type MindConfig, type MindEvent, type Nature } from "../../../src/psyche/mind/index.js";
import { DAY, HOUR } from "../../../src/psyche/mind/curve.js";
import { chance } from "../../../src/psyche/mind/lit/memory.js";

type Step = { at: number; event?: MindEvent; expect?: Record<string, unknown> };
type Case = { name: string; species: Nature; start?: number; config?: Partial<MindConfig>; steps: Step[] };
const { cases } = JSON.parse(readFileSync(new URL("../cases.json", import.meta.url), "utf8")) as { cases: Case[] };

const flat: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const T0 = Date.UTC(2026, 11, 1, 8);
const quiet = (at: number, kind: string): LitWho => {
  for (let s = 0; ; s++) if (chance(s, at, `parallax:${kind}`) >= 0.2) return { seed: s, sides: ["REASON", "INSTINCT"] };
};

describe("litPush with nothing remembered is ONE MIND's mindPush (T-831)", () => {
  for (const c of cases) {
    it(c.name, () => {
      const cfg = { ...DEFAULT_CONFIG, ...c.config };
      let a = mindNew(c.species, c.start ?? 0), b = a;
      for (const s of c.steps) {
        a = mindSettle(a, s.at, cfg); b = mindSettle(b, s.at, cfg);
        if (s.event) {
          a = mindPush(a, s.event, s.at, cfg);
          b = litPush(b, memoryNew(), s.event, s.at, { seed: 1, sides: [] }, cfg).mind;
        }
        expect(mindRead(b, s.at, cfg)).toEqual(mindRead(a, s.at, cfg));
      }
    });
  }
});

describe("litPush (T-831)", () => {
  const run = (events: [string, number][], who?: LitWho) => {
    let mind = mindNew(flat, T0), memory: Memory = memoryNew();
    for (const [kind, at] of events) ({ mind, memory } = litPush(mind, memory, { kind, at }, at, who ?? quiet(at, kind)));
    return { mind, memory };
  };

  it("feels a meal after three missed meals more than a meal on an ordinary day", () => {
    const at = T0 + 5 * HOUR;
    const after = run([["missed-meal", T0], ["missed-meal", T0 + HOUR], ["missed-meal", T0 + 2 * HOUR], ["feed", at]]);
    const plain = run([["feed", at]]);
    const glad = (x: { mind: typeof after.mind }) => mindRead(x.mind, at, DEFAULT_CONFIG).mood.glad;
    expect(glad(after)).toBeGreaterThan(glad(plain));
    expect(mindRead(after.mind, at, DEFAULT_CONFIG).causes.some((c) => c.why === "after missed-meal x3")).toBe(true);
  });

  it("remembers what it joined, before nature bent it", () => {
    const { memory } = run([["feed", T0]]);
    expect(memory.traces).toEqual([{ kind: "feed", at: T0, push: { glad: 1.2, belonging: 0.5 }, tags: [] }]);
  });

  it("never moves a mood further than the core allows", () => {
    const events: [string, number][] = Array.from({ length: 30 }, (_, i) => ["abandoned", T0 + i * 60_000]);
    const { mind } = run(events);
    const s = mindRead(mind, T0 + 30 * 60_000, DEFAULT_CONFIG);
    for (const v of Object.values(s.mood)) expect(Math.abs(v)).toBeLessThanOrEqual(10);
  });

  it("keeps a split while its push is felt, and reads it back", () => {
    let mind = mindNew(flat, T0), memory: Memory = memoryNew();
    const feel = (kind: string, at: number, shifts: Record<string, number>) => ({ mind, memory } = litPush(mind, memory, { kind, at, shifts }, at, quiet(at, kind)));
    for (let i = 0; i < 4; i++) feel("chat", T0 + i * 10 * 60_000, { glad: -3 });
    for (let i = 0; i < 4; i++) feel("chat-sour", T0 + (5 + i) * 10 * 60_000, { glad: -1 });
    const at = T0 + 2 * HOUR;
    const r = litPush(mind, memory, { kind: "chat", at, shifts: { glad: 2 } }, at, quiet(at, "chat"));
    expect(r.split?.axis).toBe("glad");
    expect(litRead(r.mind, r.memory, at + HOUR, DEFAULT_CONFIG).split).toMatchObject({ axis: "glad" });
    expect(litRead(r.mind, r.memory, at + 5 * HOUR, DEFAULT_CONFIG).split).toBeNull();
  });

  it("keeps as JSON and folds at the night", () => {
    const { memory } = run([["feed", T0], ["walk", T0 + HOUR]]);
    const back = JSON.parse(JSON.stringify(memory));
    expect(litFold(back, T0 + 10 * DAY).gist.feed.n).toBe(1);
  });

  it("takes junk without throwing", () => {
    const m = mindNew(flat, T0);
    expect(() => litPush(m, null as never, { kind: "feed", at: NaN, tags: [1, null] as never }, T0, { seed: NaN, sides: [] })).not.toThrow();
    expect(() => litPush(m, memoryNew(), null as never, T0, { seed: 0, sides: [] })).not.toThrow();
  });
});
