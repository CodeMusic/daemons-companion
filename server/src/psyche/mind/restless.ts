// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: RESTLESS, a drive and not a mood (the companion's, C-120, on 0..10): it builds from the last time anything was
// done together, after restlessAfterH, by restlessPerH an hour bent by nature (an outgoing, loose daemon fidgets sooner),
// to 10; and once it passes restlessDragAt it drags engagement down by restlessDragPerH an hour. Both are read from the
// clock and `together`, never stored; the drag is an offset at read time, gone when something is done together. MIND.
import { HOUR, clamp, isTime, sane, valueAt } from "./curve.js";
import { baseOf, natureOf } from "./nature.js";
import type { Axis, Mind, MindConfig } from "./types.js";

const rate = (mind: Mind, c: MindConfig): number => {
  const n = natureOf(mind);
  return c.restlessPerH * (1 + n.E / 40 - n.C / 40);
};

export function restlessAt(mind: Mind, now: number, config: MindConfig): number {
  const c = sane(config);
  if (!isTime(now)) return 0;
  const h = (now - mind.together) / HOUR;
  return clamp((h - c.restlessAfterH) * rate(mind, c), 0, 0, 10);
}

export function engagementDrag(mind: Mind, now: number, config: MindConfig): number {
  const c = sane(config);
  const r = rate(mind, c);
  if (!isTime(now) || !(r > 0)) return 0;
  const crossed = mind.together + (c.restlessAfterH + c.restlessDragAt / r) * HOUR;
  return Math.max(0, ((now - crossed) / HOUR) * c.restlessDragPerH);
}

/** A mood as a reader sees it now: its line to base, and engagement less what RESTLESS drags from it. */
export function moodValue(mind: Mind, axis: Axis, now: number, config: MindConfig): number {
  const c = sane(config);
  const v = valueAt(mind, axis, baseOf(mind), now, c.returnHours * HOUR);
  return axis === "engagement" ? clamp(v - engagementDrag(mind, now, c), v) : v;
}
