// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: MEMORY-LIT FEELINGS, IN ORDER: the slow, time-bound reading (bottom-up). It reads the event against what came
// before it, in order, and against what the daemon expected of its kind (gist), and returns a factor on the event's own
// row and a why: the streak, the habit (C-653's surprise), the contrast, and a place for the day (C-713). The why is
// the code's and a model's, DRAFT, never printed in the game. Pure. MIND.
import type { Mood } from "../types.js";
import { bandOf } from "./memory.js";
import { crosses, shares, valenceOf } from "./shape.js";
import { LIT_CONFIG, type LitConfig, type Memory, type Trace } from "./types.js";

export type InOrder = { factor: number; why: string | null };

const plural = (kind: string, n: number) => `${kind.replace(/^item:/, "").toLowerCase()} x${n}`;

/** the company's meeting may be closed to guests, and a why is spoken of in posts: these are never named (C-836) */
const unsaid = (kind: string) => kind.startsWith("will-");

export function inOrder(memory: Memory, e: { kind: string; at: number; day?: number }, row: Partial<Mood>, now: number,
  cfg: LitConfig = LIT_CONFIG, offsetMin = 0): InOrder {
  const at = Math.min(e.at, now);
  const before = memory.traces.filter((t) => t.at < at); // never what came after it, nor a stamp from the future
  const v = valenceOf(row);
  const parts: { f: number; why: string }[] = [];

  // the streak: a good event after a run of its opposite (relief), or a bad one in a run of bad (it wears)
  let n = 0;
  const latest: Trace[] = [...before].reverse();
  if (v > 0) for (const t of latest) { if (valenceOf(t.push) < 0 && crosses(t.push, row)) n++; else break; }
  if (v < 0) for (const t of latest) { if (valenceOf(t.push) < 0 && (t.kind === e.kind || shares(t.push, row))) n++; else break; }
  if (n > 0) {
    const f = Math.min(cfg.streakMost, 1 + (v > 0 ? cfg.streakUp : cfg.streakWear) * n);
    const kinds = new Set(latest.slice(0, n).map((t) => t.kind));
    parts.push({ f, why: v > 0 ? `after ${kinds.size === 1 && !unsaid([...kinds][0]) ? plural([...kinds][0], n) : n === 1 ? "a bad turn" : `${n} bad turns`}` : `${n + 1} bad turns running` });
  }

  // the contrast: straight after a turn the other way, when it is no streak
  const last = latest[0];
  if (!n && last && valenceOf(last.push) * v < 0) parts.push({ f: cfg.contrastFelt, why: v > 0 ? "straight after a bad turn" : "straight after a good turn" });

  // the habit: what gist expects of this kind, at this hour, this often
  const g = memory.gist[e.kind];
  if (g && g.n >= cfg.habitAfter) {
    const lastSeen = Math.max(g.last, ...before.filter((t) => t.kind === e.kind).map((t) => t.at));
    const gap = (at - lastSeen) / 60_000;
    const share = g.hours[bandOf(at, offsetMin)] / g.n;
    if (share < cfg.habitShare) parts.push({ f: cfg.surpriseFelt, why: "out of its hours" });
    else if (g.every > 0 && gap > 2 * g.every) parts.push({ f: cfg.surpriseFelt, why: "long overdue" });
    else if (g.every <= 0 || gap <= 1.5 * g.every) parts.push({ f: cfg.habitFelt, why: "as usual" });
  }

  // the day (C-713, for review): a factor it may send
  if (typeof e.day === "number" && Number.isFinite(e.day) && e.day > 0) parts.push({ f: e.day, why: "as the day went" });

  if (!parts.length) return { factor: 1, why: null };
  const product = parts.reduce((p, x) => p * x.f, 1);
  const factor = Math.round(Math.min(cfg.factorMost, Math.max(cfg.factorLeast, product)) * 1000) / 1000;
  const strongest = [...parts].sort((a, b) => Math.abs(Math.log(b.f)) - Math.abs(Math.log(a.f)))[0];
  return { factor, why: strongest.why };
}
