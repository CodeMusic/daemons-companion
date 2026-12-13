// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: MEMORY-LIT FEELINGS, the corpus callosum: the one place the two readings meet. It weighs IN ORDER's sense and
// AT ONCE's colour by the species' two types' sides, keeps a split where they pull a mood opposite ways, and holds the
// arousal gate: under fear the slow reading steps back and PARALLAX shuts; under excitement PARALLAX widens (the user,
// 2026-12-13). Neither reading supervises the other. Pure. MIND.
import { AXES, type Axis, type Mood, type State } from "../types.js";
import type { Gate } from "./atonce.js";
import { LIT_CONFIG, type LitConfig, type LitWho, type Split } from "./types.js";

/** wR, REASON's weight (INSTINCT's is 1 - wR): both REASON 0.65, one each 0.5, both INSTINCT 0.35; tilt within 0.2..0.8. */
export function weightOf(who: LitWho): number {
  const s = who.sides.length === 1 ? [who.sides[0], who.sides[0]] : who.sides.slice(0, 2);
  const r = s.length === 2 ? 0.5 + 0.075 * s.reduce((x, side) => x + (side === "REASON" ? 1 : -1), 0) : 0.5;
  const tilt = typeof who.tilt === "number" && Number.isFinite(who.tilt) ? who.tilt : 0;
  return Math.max(0.2, Math.min(0.8, r + tilt));
}

/** The gate, read off State: shut when arousal is high and fear carries it; excited when excitement does. */
export function gateOf(state: Pick<State, "arousal" | "mood" | "base">, cfg: LitConfig = LIT_CONFIG): Gate {
  if (state.arousal < cfg.gateArousal) return { shut: false, excited: false };
  const d = (a: Axis) => state.mood[a] - state.base[a];
  const top = Math.max(d("afraid"), d("excitement"), d("mad"));
  if (top <= 0) return { shut: false, excited: false };
  return { shut: d("afraid") === top, excited: d("excitement") === top && d("afraid") < top };
}

/**
 * One push from two readings: wR x row x factor + wI x (row + colour), each mood held to +-eventMost. The split is the
 * mood where AT ONCE's colour and IN ORDER's change (row x (factor - 1)) pull opposite ways, each by splitAt or more.
 */
export function join(row: Partial<Mood>, factor: number, colour: Partial<Mood>, wR: number, at: number, eventMost = 3,
  cfg: LitConfig = LIT_CONFIG): { push: Partial<Mood>; split: Split | null } {
  const push: Partial<Mood> = {};
  let split: Split | null = null;
  for (const a of AXES) {
    const r = row[a] ?? 0, c = colour[a] ?? 0;
    const p = Math.round(Math.max(-eventMost, Math.min(eventMost, wR * r * factor + (1 - wR) * (r + c))) * 1000) / 1000;
    if (p !== 0) push[a] = p;
    const change = r * (factor - 1);
    if (change * c < 0 && Math.abs(change) >= cfg.splitAt && Math.abs(c) >= cfg.splitAt) {
      const m = Math.min(Math.abs(change), Math.abs(c));
      if (!split || m > Math.min(Math.abs(split.atOnce), Math.abs(split.inOrder)))
        split = { axis: a, atOnce: Math.round(c * 1000) / 1000, inOrder: Math.round(change * 1000) / 1000, at };
    }
  }
  return { push, split };
}
