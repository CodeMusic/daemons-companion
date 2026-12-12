// C-803: THE DAEMON SPEAKS -- a bubble's sound: each symbol's note as it appears, then all of them together, so the words
// arrive framed in their chord. On the save's own instrument (tuneSound.ts voiceNow), soft sines until it has loaded.
// The widget makes the same sound (Bubble.swift BubbleSound); keep EMOJI_MS and the shape the same in both.
import { mixWav, pcmWav, type Voicing } from "../../server/src/shared/songmix";
import { asUri, voiceNow } from "./tuneSound";

export const EMOJI_MS = 420;                 // one symbol after another, as each pops into the bubble
const CHORD_AFTER_MS = 140, CHORD_MS = 1300, NOTE_MS = 520;

export function bubbleVoicings(notes: number[]): Voicing[] {
  const out: Voicing[] = notes.map((midi, i) => ({ midi, at: i * EMOJI_MS, ms: NOTE_MS, vel: 0.62 }));
  const at = notes.length * EMOJI_MS + CHORD_AFTER_MS - EMOJI_MS / 2;
  for (const midi of notes) out.push({ midi, at, ms: CHORD_MS, vel: 0.5 });
  if (notes.length) out.push({ midi: notes[0] - 12, at, ms: CHORD_MS, vel: 0.32 });   // the root, an octave down, under it
  return out;
}

function sines(v: Voicing[], level: number): Uint8Array {
  const rate = 22050, end = Math.max(...v.map((n) => n.at + n.ms + 400));
  const mix = new Float32Array(Math.round((rate * end) / 1000));
  for (const n of v) {
    const f = 440 * 2 ** ((n.midi - 69) / 12), s0 = Math.round((rate * n.at) / 1000), len = Math.round((rate * (n.ms + 400)) / 1000);
    for (let i = 0; i < len && s0 + i < mix.length; i++) {
      const t = i / rate, env = Math.min(1, i / 300) * Math.exp(-t * 2.6);
      mix[s0 + i] += Math.sin(2 * Math.PI * f * t) * env * n.vel * 0.3;
    }
  }
  const peak = mix.reduce((m, x) => Math.max(m, Math.abs(x)), 0), g = peak > 0.9 ? 0.9 / peak : 1;
  return pcmWav(Array.from(mix, (x) => x * g * level), rate);
}

/** the bubble's sound as something to play: a file kept in the cache on the phone, a data URI on the site */
export function bubbleSoundUri(id: string, notes: number[], level = 1): string | null {
  if (!notes.length) return null;
  const v = bubbleVoicings(notes), ins = voiceNow();
  const bytes = ins ? mixWav(v, [], ins.pcm, ins.ins, level) : sines(v, level);
  return asUri(bytes, `bubble-${id.replace(/:/g, "-")}-${ins?.name ?? "sine"}-${Math.round(level * 100)}`);
}
