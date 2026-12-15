// C-418 (DAEMONS T-594; the user, 2026-11-18): a daemon's own song as it knows its part, on the save's own instrument
// (the harp for CONTENT, the flute for CONTEXT, tuneSound.ts). A note it has learned is sung clear; one it has not is
// STATIC -- the user: "a lot of agreeing potential notes are the static and gradually the noise is removed until just
// the daemon's song note is revealed" -- and DAEMONS T-611, "a chord of all the potential notes, but where that chord is
// intentionally out of tune": the true note and its nearest candidates held together, out of tune, coming into tune as
// it closes (server/src/damagotchi/ownsong.ts's chordOf says which; the game and DAEMONS tools/gensongs.py's previews play
// the same chord). Under it, softly, the part's bass: the CONTEXT it is heard over. Every sound DRAFT.
import type { SongPart } from "../../server/src/damagotchi/ownsong";
import { styleFor, type How } from "../../server/src/psyche/songstyle";   // T-831: SONGS OF THE MIND
import { mixWav, songVoicings, twinkle, voicePart, type Voicing } from "../../server/src/shared/songmix";
import { asUri, voiceNow } from "./tuneSound";

/** The part as sung at `share` (0..1 of it learned), as a sound to play -- null until the instrument has loaded. */
export function ownSongUri(part: SongPart, share: number, level = 1, tried: Record<number, number> = {}, how?: How | null): string | null {
  const v = voiceNow();
  if (!v) return null;
  const notes: Voicing[] = [];
  if (how) voicePart(part, share, 0, notes, tried, styleFor(how, part, 0), how.perf, how.seed);   // T-831: as it feels now
  else voicePart(part, share, 0, notes, tried);
  const bytes = mixWav(notes, [], v.pcm, v.ins, level);
  const t = Object.entries(tried).map(([i, m]) => `${i}.${m}`).join("_");
  return asUri(bytes, `ownsong-${v.name}-${part.name}-${Math.round(share * 1000)}-${Math.round(level * 100)}${t ? `-t${t}` : ""}${howKey(how)}`);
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

/** The song as a sound: each part at its share in `shares` (1, whole, where one is missing) -- null until the instrument
 *  has loaded. `pan` (C-487): -1 to 1, where it is heard; a battle's end leans its own daemon's song with its player. */
export function songUri(parts: SongPart[], shares: number[], level = 1, pan = 0, how?: How | null): string | null {
  const v = voiceNow();
  if (!v || !parts.length) return null;
  const bytes = mixWav(songVoicings(parts, shares, how), [], v.pcm, v.ins, level, pan);
  const id = parts.map((p, i) => `${p.name}${Math.round((shares[i] ?? 1) * 1000)}`).join("-");
  return asUri(bytes, `song-${v.name}-${id}-${Math.round(level * 100)}${pan ? `-p${Math.round(pan * 100)}` : ""}${howKey(how)}`);
}

// T-831: a performed sound's cache name carries its How, rounded, so a new mood is a new sound and the same mood the one
// already made
function howKey(how?: How | null): string {
  if (!how) return "";
  const r = (x: number) => Math.round(x * 100);
  const p = how.perf, st = how.styles.map((s) => `${s.family}${s.voices}${s.backing}${r(s.fullness)}${r(s.blend)}`).join(".");
  const key = `${st}|${r(p.tempo)}.${r(p.level)}.${r(p.length)}.${r(p.swing)}.${r(p.rubato)}.${r(p.drift)}|${how.seed}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `-h${h.toString(36)}`;
}

// the layout and the mixer live in server/src/shared/songmix.ts (C-749); re-exported so no caller changes
export { PART_GAP_MS, TWINKLE_MS, partMs, songTimes, twinkle } from "../../server/src/shared/songmix";
