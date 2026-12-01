// C-418 (DAEMONS T-594; the user, 2026-11-18): a daemon's own song as it knows its part, on the save's own instrument
// (the harp for CONTENT, the flute for CONTEXT, tuneSound.ts). A note it has learned is sung clear; one it has not is
// STATIC -- the user: "a lot of agreeing potential notes are the static and gradually the noise is removed until just
// the daemon's song note is revealed" -- and DAEMONS T-611, "a chord of all the potential notes, but where that chord is
// intentionally out of tune": the true note and its nearest candidates held together, out of tune, coming into tune as
// it closes (server/src/damagotchi/ownsong.ts's chordOf says which; the game and DAEMONS tools/gensongs.py's previews play
// the same chord). Under it, softly, the part's bass: the CONTEXT it is heard over. Every sound DRAFT.
import { heardAt, ringBeats, type Heard, type SongPart } from "../../server/src/damagotchi/ownsong";
import { mixWav, type Voicing } from "./instrument";
import { asUri, voiceNow } from "./tuneSound";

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
function voicePart(part: SongPart, share: number, t0: number, notes: Voicing[], tried: Record<number, number> = {}) {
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

/** The part as sung at `share` (0..1 of it learned), as a sound to play -- null until the instrument has loaded. */
export function ownSongUri(part: SongPart, share: number, level = 1, tried: Record<number, number> = {}): string | null {
  const v = voiceNow();
  if (!v) return null;
  const notes: Voicing[] = [];
  voicePart(part, share, 0, notes, tried);
  const bytes = mixWav(notes, [], v.pcm, v.ins, level);
  const t = Object.entries(tried).map(([i, m]) => `${i}.${m}`).join("_");
  return asUri(bytes, `ownsong-${v.name}-${part.name}-${Math.round(share * 1000)}-${Math.round(level * 100)}${t ? `-t${t}` : ""}`);
}

/** C-587: one candidate alone (`midi`), or the whole superposition (`cluster`), for the dialog -- null until tuned. */
export function noteUri(what: { midi: number } | { cluster: number[] }, ms = 900): string | null {
  const v = voiceNow();
  if (!v) return null;
  const notes: Voicing[] = [];
  if ("midi" in what) notes.push({ midi: what.midi, at: 0, ms, vel: 0.8 });
  else twinkle({ candidates: what.cluster }, 0, ms * 1.6, notes, 0.6);
  const id = "midi" in what ? `n${what.midi}` : `c${what.cluster.join(".")}`;
  return asUri(mixWav(notes, [], v.pcm, v.ins, 1), `static-${v.name}-${id}-${ms}`);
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
/** The song as a sound: each part at its share in `shares` (1, whole, where one is missing) -- null until the instrument
 *  has loaded. `pan` (C-487): -1 to 1, where it is heard; a battle's end leans its own daemon's song with its player. */
export function songUri(parts: SongPart[], shares: number[], level = 1, pan = 0): string | null {
  const v = voiceNow();
  if (!v || !parts.length) return null;
  const notes: Voicing[] = [], { starts } = songTimes(parts);
  parts.forEach((p, i) => voicePart(p, shares[i] ?? 1, starts[i], notes));
  const bytes = mixWav(notes, [], v.pcm, v.ins, level, pan);
  const id = parts.map((p, i) => `${p.name}${Math.round((shares[i] ?? 1) * 1000)}`).join("-");
  return asUri(bytes, `song-${v.name}-${id}-${Math.round(level * 100)}${pan ? `-p${Math.round(pan * 100)}` : ""}`);
}
