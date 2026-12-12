// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: State out, what every platform reads back. A reader sees each mood half raw and half its distance from the
// daemon's own base (the user, 2026-12-12): a timid species is not always frightened on a face, only more than usual.
// Valence, arousal and the blends are plan calls, DRAFT. Pure. MIND.
import { AXES, type Axis, type Blend, type Cause, type Mind, type MindConfig, type Mood, type State } from "./types.js";
import { HOUR, clamp, isTime, mindNormalize, sane } from "./curve.js";
import { baseOf, natureOf } from "./nature.js";
import { strength } from "./push.js";
import { moodValue, restlessAt } from "./restless.js";
import { mindSettle } from "./settle.js";

const moodNow = (m: Mind, now: number, c: MindConfig): Mood => Object.fromEntries(AXES.map((a) => [a, moodValue(m, a, now, c)])) as Mood;

export function mindRead(mind: Mind, now: number, config: MindConfig): State {
  const c = sane(config);
  const m = mindSettle(mind, now, c);
  const T = c.returnHours * HOUR;
  const mood = moodNow(m, now, c);
  const base = baseOf(m);
  const restless = restlessAt(m, now, c);
  const seen = (a: Axis) => mood[a] - base[a] / 2; // 0.5 raw + 0.5 (raw - base)
  const valence = clamp((seen("glad") + seen("companionship") + seen("belonging") - seen("sad") - seen("mad") - seen("afraid")) / 30, 0, -1, 1);
  const arousal = clamp((seen("excitement") + seen("afraid") + seen("mad") + (2 * restless - 10)) / 30, 0, -1, 1);
  const d = (a: Axis) => mood[a] - base[a];
  const at = c.blendAt;
  const blend: Blend | null =
    d("mad") >= at && d("sad") >= at ? "hurt"
      : d("sad") >= at && d("companionship") <= -at ? "homesick"
        : d("afraid") >= at && d("engagement") >= at ? "in awe"
          : null;
  const causes: Cause[] = m.causes.filter((x) => strength(x, now, T) > 0).sort((a, b) => strength(b, now, T) - strength(a, now, T));
  return {
    nature: natureOf(m), species: { ...m.species }, mood, base, restless,
    strongest: causes[0] ?? null, causes,
    thought: m.thought ? { axis: m.thought.axis, why: m.thought.why } : null,
    valence, arousal, blend,
  };
}

/** How a span went, for the social feed (its minimal form): the moods each hour from the first stamp, and its causes. */
export function mindDay(mind: Mind, from: number, to: number, config: MindConfig): { from: number; to: number; moods: [Mood, number][]; causes: Cause[] } {
  const c = sane(config);
  const m = mindNormalize(mind, isTime(from) ? from : 0, baseOf); // never settled backwards: the past stays where it was
  const first = Math.max(from, Math.min(...AXES.map((a) => m.m[a].at)));
  const moods: [Mood, number][] = [];
  const base = baseOf(m);
  for (let t = first; t <= to && moods.length < 24 * 31; t += HOUR) {
    const now = moodNow(m, t, c);
    for (const a of AXES) if (t < m.m[a].at) now[a] = base[a]; // before its stamp nothing older is known: its rest
    moods.push([now, t]);
  }
  return { from, to, moods, causes: m.causes.filter((x) => x.at >= from && x.at <= to) };
}
