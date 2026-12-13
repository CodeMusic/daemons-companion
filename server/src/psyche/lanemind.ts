// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// T-831 / EUDAIMONIA SOCIAL stage 3: a lane's daemon's mind, kept on the hub. Each working lane of the site (game, art, ...)
// carries a daemon; off duty it lives a life in SOCIAL, and what happens there (liked, ignored, befriended, gossiped
// about) pushes on this mind through the ONE MIND core -- the same rules as every other daemon. What is kept is the core's
// own Mind, as JSON; this file only reads it back safely, starts one where there is none, and folds a batch of events in.
// Pure. MIND.
import { DEFAULT_CONFIG, TRAITS, type Mind, type MindConfig, type MindEvent, type Nature, type State } from "./mind/types.js";
import { mindNew, mindPush } from "./mind/push.js";
import { mindRead } from "./mind/read.js";
import { PUSHES } from "./mind/pushes.js";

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

/** Only events the core knows by name: a lane may not push shifts of its own. */
export function laneEvents(v: unknown, now: number): MindEvent[] {
  const list = Array.isArray(v) ? v : [];
  return list.slice(-LANE_EVENTS_MOST).flatMap((e): MindEvent[] => {
    if (!e || typeof e !== "object") return [];
    const kind = (e as { kind?: unknown }).kind, at = Number((e as { at?: unknown }).at), why = (e as { why?: unknown }).why;
    if (typeof kind !== "string" || !Object.hasOwn(PUSHES, kind)) return [];
    const row = PUSHES[kind];
    return [{ kind, at: Number.isFinite(at) ? Math.min(at, now) : now, ...(typeof why === "string" && why.trim() ? { why: why.trim().slice(0, 140) } : {}),
              ...(row.together ? { together: true } : {}) }];
  }).sort((a, b) => a.at - b.at);
}

/** The lane's mind after the events, and how it reads now. A mind of another species is started again from that species. */
export function laneMind(kept: Mind | null, nature: Nature, events: MindEvent[], now: number, config: MindConfig = DEFAULT_CONFIG): { mind: Mind; state: State } {
  const same = kept && TRAITS.every((t) => kept.species[t] === nature[t]);
  let mind = same ? kept : mindNew(nature, now);
  for (const e of events) mind = mindPush(mind, e, now, config);
  return { mind, state: mindRead(mind, now, config) };
}
