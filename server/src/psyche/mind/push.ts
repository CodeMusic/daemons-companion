// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: events in. What one event does to a mind: its shifts (its own, or its kind's row in PUSHES), bent by the
// daemon's nature, faded if it arrives late, applied to each mood as it is now; the thought it starts or ends (the
// Tiiny's rumination), the causes it leaves, the together it marks, and a trauma's point of drift. Pure. MIND.
import { AXES, TRAITS, type Axis, type Cause, type Mind, type MindConfig, type MindEvent, type Nature } from "./types.js";
import { clamp, isTime, mindNormalize, oneLine, sane, valueAt } from "./curve.js";
import { baseOf, bend, natureOf } from "./nature.js";
import { PUSHES } from "./pushes.js";
import { applyTrauma, mindSettle } from "./settle.js";

/** A daemon's mind at `now`, at its species' nature, every mood at its base, nothing held. */
export function mindNew(species: Nature, now: number): Mind {
  const t = isTime(now) ? now : 0;
  return mindNormalize({ species, drift: Object.fromEntries(TRAITS.map((k) => [k, 0])), seen: t, together: t }, t, baseOf);
}

/** What is left of a push made at `at`, at `now`: all of it, falling in a straight line to nothing over T. */
export const left = (at: number, now: number, T: number): number => Math.max(0, Math.min(1, 1 - (now - at) / T));

/** A cause's strength now. */
export const strength = (c: Cause, now: number, T: number): number => Math.abs(c.size) * left(c.at, now, T);

export function mindPush(mind: Mind, e: MindEvent, now: number, config: MindConfig): Mind {
  const cfg = sane(config);
  const next = mindSettle(mind, now, cfg);
  if (!isTime(now) || !e || typeof e.kind !== "string") return next;
  const T = cfg.returnHours * 3_600_000;
  const at = isTime(e.at) ? Math.min(e.at, now) : now;
  const row = PUSHES[e.kind];
  const n = natureOf(next);
  const base = baseOf(next);
  const late = left(at, now, T);

  // 1. the shifts, bent and faded, applied to each mood as it is now
  const made: { axis: Axis; v: number; d: number }[] = [];
  const bent = bend(e.shifts ?? row?.shifts ?? {}, n, (e.novel ?? row?.novel) === true, cfg.eventMost);
  for (const axis of AXES) {
    const d = (bent[axis] ?? 0) * late;
    if (d !== 0) made.push({ axis, v: clamp(valueAt(next, axis, base, now, T) + d), d });
  }

  // 2. the thought: a mood pushed further out and now thoughtAt or more from base, with a why; of two, the furthest
  const why = oneLine(e.why);
  const resolved = e.resolved ?? row?.resolved ?? false; // talk, or a row that ends what it was stuck on (made-up)
  const rounds = Math.round(((n.N + 10) / 20) * cfg.maxRounds);
  let cause: { axis: Axis; dev: number } | null = null;
  if (!resolved && cfg.ruminate && why && rounds >= 1) {
    for (const x of made) {
      const dev = x.v - base[x.axis];
      if (Math.abs(dev) >= cfg.thoughtAt && Math.sign(dev) === Math.sign(x.d) && (!cause || Math.abs(dev) > Math.abs(cause.dev))) cause = { axis: x.axis, dev };
    }
  }
  // comfort that brings what a thought is about to within thoughtEndWithin of base, or past it, ends it
  const th = next.thought;
  const held = th && made.find((x) => x.axis === th.axis);
  if (th && held) {
    const was = valueAt(next, th.axis, base, now, T) - base[th.axis];
    const is = held.v - base[th.axis];
    if (Math.abs(is) < cfg.thoughtEndWithin || Math.sign(is) !== Math.sign(was)) next.thought = null;
  }
  if (next.thought && (resolved || cause)) {
    const a = next.thought.axis;
    next.m[a] = { v: valueAt(next, a, base, now, T), at: now }; // the old thought ends, its axis fading on from here
    next.thought = null;
  }
  // the dreams plan (call A, DRAFT): a night that works the thought through takes rounds off it; with none left, it ends,
  // its axis fading on from where it stood
  const eases = Number.isFinite(e.eases) ? Math.max(0, Math.round(e.eases!)) : 0;
  if (next.thought && eases > 0) {
    const t0 = next.thought, rounds = t0.rounds - eases;
    if (rounds >= 1 && t0.since + rounds * T > now) next.thought = { ...t0, rounds };
    else {
      next.m[t0.axis] = { v: valueAt(next, t0.axis, base, now, T), at: now };
      next.thought = null;
    }
  }
  for (const x of made) next.m[x.axis] = { v: x.v, at: now };
  if (cause) next.thought = { axis: cause.axis, why, rounds, since: now };

  // 3. the causes: every push of 1 or more is offered; the strongest now are kept
  const offered: Cause[] = made.filter((x) => Math.abs(x.d) >= 1).map((x) => ({ kind: e.kind, why, at, axis: x.axis, size: x.d }));
  next.causes = [...next.causes, ...offered]
    .filter((c) => strength(c, now, T) > 0)
    .sort((a, b) => strength(b, now, T) - strength(a, now, T))
    .slice(0, cfg.causesKept);

  // 4. together, and a trauma (never from talk)
  if (e.together ?? row?.together) next.together = Math.max(next.together, at);
  // its row is chosen from the shifts as they were, so a trauma told late still marks it
  if ((e.trauma ?? row?.trauma) && e.kind !== "chat" && Object.keys(bent).length) return applyTrauma(next, bent, at, cfg);
  return next;
}
