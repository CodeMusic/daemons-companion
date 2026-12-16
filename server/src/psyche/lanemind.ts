// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// T-831 / EUDAIMONIA SOCIAL stage 3: a lane's daemon's mind, kept on the hub. Each working lane of the site (game, art, ...)
// carries a daemon; off duty it lives a life in SOCIAL, and what happens there (liked, ignored, befriended, gossiped
// about) pushes on this mind through the ONE MIND core -- the same rules as every other daemon. What is kept is the core's
// own Mind, as JSON; this file only reads it back safely, starts one where there is none, and folds a batch of events in.
// Pure. MIND.
import { DEFAULT_CONFIG, TRAITS, type Mind, type MindConfig, type MindEvent, type Nature, type State } from "./mind/types.js";
import { mindNew, mindPush } from "./mind/push.js";
import { mindSetFamily, mindSetPartner } from "./mind/hand.js";
import { mindRead } from "./mind/read.js";
import { PUSHES } from "./mind/pushes.js";
import { litFold, litPush, litRead, memoryNew, memoryNormalize, type LitState, type LitWho, type Memory } from "./mind/lit/index.js";
import { tagsOf } from "./mind/lit/memory.js";
import { TYPE_SIDE } from "./lean.js";
import { lastWake } from "./persona.js";

/** A lane's name, as the site spells them. */
export const LANE_NAME = /^[a-z][a-z0-9-]{1,15}$/;

/** At most this many events in one batch; older ones beyond it are dropped, not refused. */
export const LANE_EVENTS_MOST = 40;

/** A nature from five numbers, each held to -10..10; zeros where none is known. */
export function natureFrom(v: unknown): Nature {
  const a = Array.isArray(v) ? v : [];
  return Object.fromEntries(TRAITS.map((t, i) => {
    const n = Number(a[i]);
    return [t, Number.isFinite(n) ? Math.max(-10, Math.min(10, n)) : 0];
  })) as Nature;
}

/** A kept mind, when it is one; null otherwise (then a new one is started). */
export function mindFromJson(text: string | null | undefined): Mind | null {
  if (!text) return null;
  try {
    const m = JSON.parse(text);
    return m && m.v === 1 && m.species && m.m && typeof m.seen === "number" ? m as Mind : null;
  } catch { return null; }
}

/** T-831: what is kept of a lane's daemon: its mind and, beside it, its memory (MEMORY-LIT FEELINGS). */
export type LaneKept = { mind: Mind; memory: Memory };

/** A kept lane daemon: `{mind, memory}`, or a bare Mind kept before memory came (its memory starts empty). */
export function keptFromJson(text: string | null | undefined): LaneKept | null {
  if (!text) return null;
  try {
    const j = JSON.parse(text);
    if (j && j.mind) {
      const mind = mindFromJson(JSON.stringify(j.mind));
      return mind ? { mind, memory: memoryNormalize(j.memory) } : null;
    }
  } catch { return null; }
  const mind = mindFromJson(text);
  return mind ? { mind, memory: memoryNew() } : null;
}

/** Who a lane's daemon is to memory: its seed from the lane's name, its species' sides (lean.ts). */
export function laneWho(lane: string, types: readonly string[]): LitWho {
  let h = 0;
  for (const c of lane) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  const sides = types.map((t) => TYPE_SIDE[t]).filter((x): x is "REASON" | "INSTINCT" => !!x);
  return { seed: h >>> 0, sides };
}

/** Only events the core knows by name: a lane may not push shifts of its own. */
export function laneEvents(v: unknown, now: number): (MindEvent & { tags?: string[] })[] {
  const list = Array.isArray(v) ? v : [];
  return list.slice(-LANE_EVENTS_MOST).flatMap((e): (MindEvent & { tags?: string[] })[] => {
    if (!e || typeof e !== "object") return [];
    const kind = (e as { kind?: unknown }).kind, at = Number((e as { at?: unknown }).at), why = (e as { why?: unknown }).why;
    if (typeof kind !== "string" || !Object.hasOwn(PUSHES, kind)) return [];
    const row = PUSHES[kind];
    const tags = tagsOf((e as { tags?: unknown }).tags);   // T-831: who did it, where: for memory, never for a push
    return [{ kind, at: Number.isFinite(at) ? Math.min(at, now) : now, ...(typeof why === "string" && why.trim() ? { why: why.trim().slice(0, 140) } : {}),
              ...(row.together ? { together: true } : {}), ...(tags.length ? { tags } : {}) }];
  }).sort((a, b) => a.at - b.at);
}

/** FAMILIES stage 3: the partner and family bonds (0..10) SOCIAL keeps for a lane's daemon; anything else is left out. */
export type LaneBonds = { partner?: number; family?: number };
export function laneBonds(v: unknown): LaneBonds {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  const one = (x: unknown) => (x === undefined || x === null || !Number.isFinite(Number(x)) ? undefined : Math.max(0, Math.min(10, Number(x))));
  const partner = one(o.partner), family = one(o.family);
  return { ...(partner !== undefined ? { partner } : {}), ...(family !== undefined ? { family } : {}) };
}

/** The lane's mind after the events, and how it reads now. A mind of another species is started again from that species. */
export function laneMind(kept: Mind | null, nature: Nature, events: MindEvent[], now: number, config: MindConfig = DEFAULT_CONFIG): { mind: Mind; state: State } {
  const same = kept && TRAITS.every((t) => kept.species[t] === nature[t]);
  let mind = same ? kept : mindNew(nature, now);
  for (const e of events) mind = mindPush(mind, e, now, config);
  return { mind, state: mindRead(mind, now, config) };
}

/**
 * T-831: a lane's daemon felt through its memory (MEMORY-LIT FEELINGS): its memory folded at the first push after the
 * night's wake, each event through litPush, State out with the split, the hour's noise and what lit the last event.
 */
export function laneLitMind(kept: LaneKept | null, nature: Nature, who: LitWho, events: (MindEvent & { tags?: string[] })[], now: number,
  config: MindConfig = DEFAULT_CONFIG, bonds: LaneBonds = {}): { kept: LaneKept; state: State & LitState } {
  const same = kept && TRAITS.every((t) => kept.mind.species[t] === nature[t]);
  let mind = same ? kept.mind : mindNew(nature, now);
  let memory = same ? kept.memory : memoryNew();
  if (memory.folded < lastWake(new Date(now)).getTime()) memory = litFold(memory, now);
  // FAMILIES stage 3: a bond only moves a resting value, so it is set before the events and only when it changed
  if (bonds.partner !== undefined && bonds.partner !== (mind.partner ?? 0)) mind = mindSetPartner(mind, bonds.partner, now, config);
  if (bonds.family !== undefined && bonds.family !== (mind.family ?? 0)) mind = mindSetFamily(mind, bonds.family, now, config);
  for (const e of events) ({ mind, memory } = litPush(mind, memory, e, now, who, config));
  return { kept: { mind, memory }, state: litRead(mind, memory, now, config) };
}
