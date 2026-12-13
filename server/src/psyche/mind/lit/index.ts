// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: MEMORY-LIT FEELINGS, its public face. litPush = IN ORDER + AT ONCE + the corpus callosum, then the core's own
// mindPush, then remember. A caller that never calls it gets ONE MIND exactly as designed; with nothing remembered it
// takes the core's own path, unchanged. litRead is State out with the split, the hour's noise and what lit the last
// event; litFold is the night. MIND: nothing here imports the machine or calls a model.
import { DEFAULT_CONFIG, type Mind, type MindConfig, type MindEvent, type Mood, type State } from "../types.js";
import { HOUR, oneLine, sane } from "../curve.js";
import { natureOf } from "../nature.js";
import { left, mindPush } from "../push.js";
import { PUSHES } from "../pushes.js";
import { mindRead } from "../read.js";
import { atOnce } from "./atonce.js";
import { gateOf, join, weightOf } from "./callosum.js";
import { inOrder } from "./inorder.js";
import { fold, memoryEmpty, memoryNormalize, pushOf, remember, tagsOf } from "./memory.js";
import { LIT_CONFIG, type LitConfig, type LitState, type LitWho, type Memory, type Split } from "./types.js";

export * from "./types.js";
export { memoryNew, memoryNormalize, chance, fade } from "./memory.js";

/** An event as an adapter tells it, with what it was about (a place, who, a sense, a topic word) and the day's factor. */
export type LitEvent = MindEvent & { tags?: string[]; day?: number };

export type LitPushed = { mind: Mind; memory: Memory; split: Split | null; why: string | null };

export function litPush(mind: Mind, memory: Memory, e: LitEvent, now: number, who: LitWho,
  config: MindConfig = DEFAULT_CONFIG, lit: LitConfig = LIT_CONFIG): LitPushed {
  const mem = memoryNormalize(memory, lit);
  if (!e || typeof e.kind !== "string" || !Number.isFinite(now)) return { mind: mindPush(mind, e, now, config), memory: mem, split: null, why: null };
  const cfg = sane(config);
  const at = Number.isFinite(e.at) ? Math.min(e.at, now) : now;
  const ev = { ...e, at, tags: tagsOf(e.tags, lit) };
  const row = pushOf(e.shifts ?? PUSHES[e.kind]?.shifts ?? {});
  const keep = (m: Memory, push: Partial<Mood>): Memory => remember(m, ev, push, now, lit);

  // nothing remembered, or nothing to feel: the core's own path, the event as it came
  if (memoryEmpty(mem) || !Object.keys(row).length) {
    return { mind: mindPush(mind, e, now, config), memory: { ...keep(mem, row), lit: [] }, split: null, why: null };
  }

  const state = mindRead(mind, now, cfg);
  const gate = gateOf(state, lit);
  const order = inOrder(mem, ev, row, now, lit, who.offsetMin ?? 0);
  const once = atOnce(mem, ev, row, now, who, natureOf(mind), gate, lit);
  const wR = gate.shut ? Math.min(weightOf(who), lit.gateReason) : weightOf(who);
  const { push, split } = join(row, order.factor, once.colour, wR, at, cfg.eventMost, lit);
  const why = oneLine(e.why) || order.why || "";

  const next = mindPush(mind, { ...e, shifts: push, ...(why ? { why } : {}) }, now, config);
  let m = keep(mem, push);
  m = {
    ...m,
    lit: once.lit,
    split: split ?? m.split,
    pending: once.crossing ? [...m.pending, once.crossing].slice(-lit.pendingMost) : m.pending,
    noise: [...m.noise.filter((x) => x.at > now - HOUR), ...(once.noise > 0 ? [{ at, v: once.noise }] : [])].slice(-20),
  };
  return { mind: next, memory: m, split, why: why || null };
}

/** State out, with the split still felt, the last hour's noise, and the kinds that coloured the last event. */
export function litRead(mind: Mind, memory: Memory, now: number, config: MindConfig = DEFAULT_CONFIG): State & LitState {
  const state = mindRead(mind, now, config);
  const m = memoryNormalize(memory);
  const T = sane(config).returnHours * HOUR;
  const s = m.split && left(m.split.at, now, T) > 0 ? { axis: m.split.axis, atOnce: m.split.atOnce, inOrder: m.split.inOrder } : null;
  const noise = Math.round(m.noise.filter((x) => x.at > now - HOUR && x.at <= now).reduce((t, x) => t + x.v, 0) * 1000) / 1000;
  return { ...state, split: s, noise, lit: m.lit };
}

/** The night: run once after the wake. */
export function litFold(memory: Memory, now: number, lit: LitConfig = LIT_CONFIG, offsetMin = 0): Memory {
  return fold(memoryNormalize(memory, lit), now, lit, offsetMin);
}
