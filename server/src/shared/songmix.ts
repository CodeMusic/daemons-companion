// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-749: the song's layout (a daemon's part as sung at its share, a song's parts in time) and the mixer that turns it into a WAV on the game's own
// instrument -- once, for the phone (app/sound/) and the hub (Hermes), so a daemon sings the same on both.
import { heardAt, ringBeats, type Heard, type SongPart } from "../damagotchi/ownsong.js";

// Samples (-1..1) as a mono 16-bit WAV file's bytes, at `rate`; anything past full scale is held there
// C-487: `channels` 2 for a stereo sound, its samples interleaved left, right
export function pcmWav(samples: ArrayLike<number>, rate: number, channels: 1 | 2 = 1): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2), v = new DataView(out.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVE"); text(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2 * channels, true); v.setUint16(32, 2 * channels, true); v.setUint16(34, 16, true); text(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return out;
}

// T-425 (the user, 2026-10-18: "we should also have these same tunes on the devices (and tab5 and phone) -- so everything
// feels in sync"): a tune on the game's own instrument rather than the boards' square wave -- DAEMONS' own harp for a
// CONTENT save and flute for a CONTEXT one (synthesized for the project, nothing of Nintendo's; server/data/sounds/,
// instruments.json saying how each is pitched and shaped). Each note is the sample played faster or slower to its pitch,
// looped between loop_start and loop_end while it is held, under its envelope -- the attack, the decay to the sustain,
// and the release after the note, which rings on under the next.

export interface Instrument {
  sample_rate: number; root_midi: number; loop_start: number | null; loop_end: number | null;   // null: no loop, played out
  attack_ms: number; decay_ms: number; sustain: number; release_ms: number;
}
const RATE = 22050;

// One note's samples: `midi` held for `ms`, then released
function note(pcm: Int16Array, ins: Instrument, midi: number, ms: number): Float32Array {
  const held = Math.round((RATE * ms) / 1000), rel = Math.round((RATE * ins.release_ms) / 1000);
  const att = Math.max(1, Math.round((RATE * ins.attack_ms) / 1000)), dec = Math.max(1, Math.round((RATE * ins.decay_ms) / 1000));
  const step = 2 ** ((midi - ins.root_midi) / 12) * (ins.sample_rate / RATE);
  const ls = ins.loop_start ?? 0, le = ins.loop_end ?? 0, loops = ins.loop_start !== null && le > ls + 1 && le <= pcm.length;
  const out = new Float32Array(held + rel);
  let pos = 0, level = 0;
  for (let i = 0; i < out.length; i++) {
    if (pos >= (loops ? le : pcm.length - 1)) { if (!loops) break; pos -= le - ls; }
    const k = Math.floor(pos), f = pos - k, a = pcm[k] / 32768, b = pcm[Math.min(k + 1, pcm.length - 1)] / 32768;
    if (i < held) level = i < att ? i / att : i < att + dec ? 1 - (1 - ins.sustain) * ((i - att) / dec) : ins.sustain;
    const env = i < held ? level : level * (1 - (i - held) / Math.max(1, rel));
    out[i] = (a + (b - a) * f) * env;
    pos += step;
  }
  return out;
}

// A tune ([semitones over `root`, ms], 127 a rest -- firmware/common/tunes.h) on the instrument, as a WAV file's bytes
export function sampledWav(tune: [number, number][], root: number, pcm: Int16Array, ins: Instrument, level = 1): Uint8Array {
  return pcmWav(normal(render(tune, root, pcm, ins), level), RATE);
}
// T-426: a learned song's echo, as the game plays it -- the tune, and the same tune again eight frames later at 40%
export function echoWav(tune: [number, number][], root: number, pcm: Int16Array, ins: Instrument, level = 1): Uint8Array {
  const a = render(tune, root, pcm, ins), lag = Math.round((RATE * 8) / 60), mix = new Float32Array(a.length + lag);
  for (let i = 0; i < a.length; i++) { mix[i] += a[i]; mix[i + lag] += 0.4 * a[i]; }
  return pcmWav(normal(mix, level), RATE);
}
function normal(mix: Float32Array, level: number): Float32Array {
  let peak = 0;
  for (let i = 0; i < mix.length; i++) peak = Math.max(peak, Math.abs(mix[i]));
  const k = peak > 0 ? (0.7 * level) / Math.max(peak, 0.7) : 0;   // never louder than the sample, never clipped
  for (let i = 0; i < mix.length; i++) mix[i] *= k;
  return mix;
}
function render(tune: [number, number][], root: number, pcm: Int16Array, ins: Instrument): Float32Array {
  const starts: number[] = [];
  let t = 0;
  for (const [, ms] of tune) { starts.push(t); t += Math.round((RATE * ms) / 1000); }
  const mix = new Float32Array(t + Math.round((RATE * ins.release_ms) / 1000));
  tune.forEach(([semis, ms], n) => {
    if (semis === 127) return;
    const s = note(pcm, ins, root + semis, ms);
    for (let i = 0; i < s.length && starts[n] + i < mix.length; i++) mix[starts[n] + i] += s[i];
  });
  return mix;
}

// C-418: notes that may sound together -- a daemon's own song, where a note not yet learned is STATIC, a cloud of
// candidate notes at once over a hiss (server/src/damagotchi/ownsong.ts) -- each at its own start, mixed, then the hiss laid in
export interface Voicing { midi: number; at: number; ms: number; vel: number }
export interface Hiss { at: number; ms: number; level: number }
// C-487: `pan`, -1 (all left) to 1 (all right), as a stereo balance knob turns it -- the far side quieter, the near side
// whole, so 0 is the mono sound exactly (and is still made as one)
export function mixWav(notes: Voicing[], hiss: Hiss[], pcm: Int16Array, ins: Instrument, level = 1, pan = 0): Uint8Array {
  const end = Math.max(0, ...notes.map((n) => n.at + n.ms + ins.release_ms), ...hiss.map((h) => h.at + h.ms));
  const mix = new Float32Array(Math.round((RATE * end) / 1000) + 1);
  for (const n of notes) {
    const s = note(pcm, ins, n.midi, n.ms), a = Math.round((RATE * n.at) / 1000);
    for (let i = 0; i < s.length && a + i < mix.length; i++) mix[a + i] += s[i] * n.vel;
  }
  let seed = 0x2545f491, low = 0;                           // the same hiss every time: a small generator, softened
  for (const h of hiss) {
    const a = Math.round((RATE * h.at) / 1000), n = Math.round((RATE * h.ms) / 1000), edge = Math.round(RATE * 0.02);
    for (let i = 0; i < n && a + i < mix.length; i++) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      low += 0.25 * (((seed >>> 0) / 4294967296) * 2 - 1 - low);
      mix[a + i] += low * h.level * Math.min(1, i / edge, (n - i) / edge);
    }
  }
  const mono = normal(mix, level);
  if (!pan) return pcmWav(mono, RATE);
  const p = Math.max(-1, Math.min(1, pan)), left = Math.min(1, 1 - p), right = Math.min(1, 1 + p);
  const both = new Float32Array(mono.length * 2);
  for (let i = 0; i < mono.length; i++) { both[2 * i] = mono[i] * left; both[2 * i + 1] = mono[i] * right; }
  return pcmWav(both, RATE, 2);
}

// The samples of a mono 16-bit WAV file (its "data" chunk)
export function wavPcm(bytes: Uint8Array): Int16Array {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 12;
  while (at + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]), len = v.getUint32(at + 4, true);
    if (id === "data") { const n = len >> 1, out = new Int16Array(n); for (let i = 0; i < n; i++) out[i] = v.getInt16(at + 8 + i * 2, true); return out; }
    at += 8 + len + (len & 1);
  }
  return new Int16Array(0);
}

export const partMs = (part: SongPart) => (part.notes.reduce((n, [, b]) => n + b, 0) * 60000) / part.bpm;

// C-587 (the user, 2026-11-26: "replace the added wrong-note noise with a fast twinkle of every candidate note, each
// removed as it is ruled out"): a note it has not learned is its SUPERPOSITION -- every candidate still kept, each in
// tune, in a quick twinkle through the note's length, none louder than another (the true one is not given away); as the
// static closes the candidates leave (heardAt), until only the note is left. In the app only: the game and DAEMONS'
// previews keep T-611's out-of-tune chord. A note the player asked it to try (C-587's dialog) is sung plainly instead.
export const TWINKLE_MS = 70;
export function twinkle(n: Pick<Heard, "candidates">, at: number, ms: number, out: Voicing[], vel = 0.55) {
  const cs = n.candidates, k = cs.length;
  if (!k) return;
  const hop = k > 2 && k % 3 ? 3 : 1;                     // round them out of order, each once in a turn
  for (let u = 0, j = 0; u < ms; u += TWINKLE_MS, j++)
    out.push({ midi: cs[(j * hop) % k], at: at + u, ms: Math.min(TWINKLE_MS * 1.8, ms - u), vel });
}

// one part, as sung at `share`, laid into the notes from `t0` (ms); `tried`, the notes the player asked it to try
export function voicePart(part: SongPart, share: number, t0: number, notes: Voicing[], tried: Record<number, number> = {}) {
  const beat = 60000 / part.bpm;
  let t = t0;
  heardAt(part, share).forEach((n, i) => {
    const ms = ringBeats(n.beats) * beat * 0.95;   // T-613: the rest after a phrase is a breath
    if (n.sure >= 1) notes.push({ midi: n.midi, at: t, ms, vel: 0.8 });
    else if (tried[i] !== undefined) notes.push({ midi: tried[i], at: t, ms, vel: 0.75 });   // C-587: as asked
    else twinkle(n, t, ms, notes);                                                           // C-587: its superposition
    t += n.beats * beat;
  });
  t = t0;
  for (const [midi, beats] of part.bass) {                // the context: quiet until the tune is known
    notes.push({ midi, at: t, ms: beats * beat * 0.9, vel: 0.22 + 0.25 * share });
    t += beats * beat;
  }
}

// C-419 (DAEMONS T-595: the INDEX's SONG): a whole SONG -- its line's parts, oldest first, each at its own share (the
// earlier parts whole), a breath between them, as the game's INDEX sings it
export const PART_GAP_MS = 700;
/** When each part of a song begins, and when each of its notes does (ms from the start), and how long it all is. */
export function songTimes(parts: SongPart[]): { starts: number[]; notes: number[][]; ms: number } {
  const starts: number[] = [], notes: number[][] = [];
  let t = 0;
  for (const p of parts) {
    const beat = 60000 / p.bpm;
    let u = t;
    starts.push(t);
    notes.push(p.notes.map(([, b]) => { const at = u; u += b * beat; return at; }));
    t += partMs(p) + PART_GAP_MS;
  }
  return { starts, notes, ms: Math.max(0, t - PART_GAP_MS) };
}
/** What songUri lays out, without the instrument: each part at its share in `shares` (1, whole, where one is missing). */
export function songVoicings(parts: SongPart[], shares: number[]): Voicing[] {
  const notes: Voicing[] = [], { starts } = songTimes(parts);
  parts.forEach((p, i) => voicePart(p, shares[i] ?? 1, starts[i], notes));
  return notes;
}
