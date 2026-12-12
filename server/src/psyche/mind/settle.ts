// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: settle -- what a mind did while nobody was looking. (Task 4's stand-in: only makes it sound; Task 5 ports the Tiiny's.)
import { isTime, mindNormalize } from "./curve.js";
import { baseOf } from "./nature.js";
import type { Mind, MindConfig, Mood } from "./types.js";

export function mindSettle(mind: Mind, now: number, _cfg: MindConfig): Mind {
  return mindNormalize(mind, isTime(now) ? now : 0, (n) => baseOf(n) as Mood);
}

export function applyTrauma(mind: Mind, _shifts: Partial<Mood>, _at: number, _cfg: MindConfig): Mind {
  return mind;
}
