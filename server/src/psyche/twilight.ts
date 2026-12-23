// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-562 (the user, 2026-11-24): TWILIGHT -- THE TWILIGHT GATE (C-552), begun from where your mind is tonight. Before it
// starts you tap the beat of a song you know from memory; tapped faster or slower than the song really goes reads as a
// mind running toward beta or toward alpha, and that sets the drift's first beat. Or your heart rate, where a watch has
// it; or skip, and it is the gate itself. Then the gate's ratchet from there: down two, up one, to the gate at 7 Hz,
// slowly to 4, back to 7 a while, home to 10. MIND: numbers only -- app/damagotchi/Twilight.tsx asks, the player
// (app/sound/sleepSession.ts) plays the file as it plays any drift. It is a way in, not a measurement: nothing here says
// anything of anyone's health. Every number and word DRAFT.
import type { DriftFile, DriftInfo, DriftScene } from "./drift.js";

export const TWILIGHT = "twilight";
const GATE = 7, LOW = 4, HOME = 10;
/** The slowest and the quickest a drift may begin, where alpha meets beta (a mind in step), and the gate's own start. */
export const START = { slow: 9, even: 12, quick: 18, skipped: 10 } as const;
const STEP_S = 90, RATCHET_S = 540, NIGHT_S = 1800;   // a step's ninety seconds, shorter from high up, so the night's thirty minutes hold it all

export const TWILIGHT_INFO: DriftInfo = { id: TWILIGHT, name: "TWILIGHT", kind: "sleep", group: "DAEMONS",
  description: "For night visions, from where your mind is: tap a song you know, and it begins there, then down two and up one to the gate.",
  durationSec: NIGHT_S, strength: 1 };

const within = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const half = (hz: number) => Math.round(hz * 2) / 2;

/** The tempo tapped, in beats a minute, from when each tap came (ms): the middle gap, so one stumble moves nothing; only
 *  the taps since the last pause. Null until there are five. */
export function tempoOf(taps: readonly number[]): number | null {
  let from = 0;
  for (let i = 1; i < taps.length; i++) if (taps[i] - taps[i - 1] > 2500) from = i;
  const run = taps.slice(from);
  if (run.length < 5) return null;
  const gaps = run.slice(1).map((t, i) => t - run[i]).sort((a, b) => a - b), m = gaps.length >> 1;
  const mid = gaps.length % 2 ? gaps[m] : (gaps[m - 1] + gaps[m]) / 2;
  return mid > 0 ? Math.round(60000 / mid) : null;
}

/** How the tapped tempo stands to the song's own: 1 in step, over 1 quicker. Every other beat, or two a beat, is in step too. */
export function pace(tapped: number, real: number): number {
  let r = tapped / real;
  while (r >= Math.SQRT2) r /= 2;
  while (r < Math.SQRT1_2) r *= 2;
  return r;
}
/** Where the drift begins for a tapped song: a quarter faster or more is the quick edge, a quarter slower the slow one. */
export function songStart(tapped: number, real: number): number {
  const x = within(Math.log(pace(tapped, real)) / Math.log(1.25), -1, 1);
  return half(START.even + x * (x > 0 ? START.quick - START.even : START.even - START.slow));
}
/** Where it begins for a heart: fifty beats a minute or fewer the slow edge, a hundred or more the quick one. */
export const heartStart = (bpm: number): number => half(START.slow + within((bpm - 50) / 50, 0, 1) * (START.quick - START.slow));

/** Down two, up one, from a beat to the gate. */
export function ratchet(start: number): number[] {
  const out = [start];
  for (let x = start; ;) {
    const down = Math.max(GATE, x - 2);
    out.push(down);
    if (down === GATE) return out;
    out.push(x = down + 1);
  }
}

/** TWILIGHT as a drift file, from a beginning (THE TWILIGHT GATE's own 10 Hz when it was skipped). */
export function twilightFile(start: number = START.skipped): DriftFile {
  const beats = ratchet(within(start, START.slow, START.quick));
  const step = Math.min(STEP_S, Math.floor(RATCHET_S / (beats.length - 1))), gate = step * (beats.length - 1);
  const scenes: DriftScene[] = beats.map((beatHz, i) => ({ atSec: i * step, beatHz }));
  for (const [after, beatHz] of [[480, LOW], [720, GATE], [960, GATE], [1200, HOME]]) scenes.push({ atSec: gate + after, beatHz });
  scenes.push({ atSec: NIGHT_S, beatHz: HOME });
  return { id: TWILIGHT, kind: "sleep",
           meta: { name: TWILIGHT_INFO.name, description: TWILIGHT_INFO.description, category: "SLEEP", strength: 1, durationSec: NIGHT_S },
           generation: { source: "designed", from: "DAEMONS", ticket: "C-562", start: beats[0] },
           entrainment: { ramp: "linear", scenes },
           audio: { binaural: { carrierHz: 180 }, beds: [{ source: "noise", type: "pink", level: 0.1 }] } };
}
