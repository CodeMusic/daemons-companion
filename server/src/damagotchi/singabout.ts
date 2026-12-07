// C-290: this file runs on the phone too (C-111) -- the app imports it -- so keep it free of Node-only APIs (node:*, fs).
// C-740: "sing your song about ..." SUNG -- the words written for a daemon's own part, set to the part's own notes for
// the singing door (machine/sungverses.ts, C-710). A line is written for each PHRASE; its syllables are put on the
// phrase's notes one each. A line with too few holds its last words over the notes left; one with too many has the
// phrase's longest notes sung twice on their pitch, as a singer does, and past what that can hold loses its last words.
// A note the daemon has not learned is sung as its GUESS -- one of the notes its static still holds -- so the voice
// never gives away a note it does not know. The lengths never move, so the voice stays in time with the melody. DRAFT.
import { heardAt, SONGS, type SongPart, type SungAt } from "./ownsong.js";

export type Phrase = { at: number; notes: number };       // when it begins (ms), and how many notes it has

const SHORT = 5;                                           // fewer notes than this hold no line worth writing ("yes", "go on")

/** The phrases of a part: one ends after a held note (two beats or more), or at eight beats; one too short for a line of
 *  its own is sung with the shorter of its neighbours. */
export function phrasesOf(part: SongPart): Phrase[] {
  const beat = 60000 / part.bpm, out: Phrase[] = [];
  let t = 0, start = 0, n = 0, beats = 0;
  for (const [, b] of part.notes) {
    n++; beats += b; t += b * beat;
    if (b >= 2 || beats >= 8) { out.push({ at: start, notes: n }); start = t; n = 0; beats = 0; }
  }
  if (n) out.push({ at: start, notes: n });
  for (let i; out.length > 1 && (i = out.findIndex((p) => p.notes < SHORT)) >= 0;) {
    const back = i === out.length - 1 || (i > 0 && out[i - 1].notes <= out[i + 1].notes), a = back ? i - 1 : i;
    out.splice(a, 2, { at: out[a].at, notes: out[a].notes + out[a + 1].notes });
  }
  return out;
}

/** A word's syllables, near enough to sing: its groups of vowels, a silent last e left out. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 1;
  const silent = /[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w) ? 1 : 0;
  return Math.max(1, (w.match(/[aeiouy]+/g) ?? []).length - silent);
}

const sounds = (line: string) => line.split(/\s+/).filter(Boolean).reduce((t, w) => t + syllables(w), 0);

/** How far the worst of the lines misses its syllables: 0 not at all, 1 a line missing or twice too long. A short line is held, a long one
 *  loses its end (some thinkers write only the one, some only the other), so past OFF they are written once more. */
export const OFF = 0.35;
export const misfit = (lines: string[], counts: number[]): number =>
  Math.max(0, ...counts.map((n, i) => Math.abs((lines[i] ? sounds(lines[i]) : 0) - n) / n));

/** What is asked the second time: each line, how long it came out, and how long it must be. */
export const tooLongOrShort = (about: string, lines: string[], counts: number[]): string =>
  `${about}\n\nYou wrote:\n` + counts.map((n, i) => {
    const l = lines[i] ?? "", k = l ? sounds(l) : 0;
    return `${l} (${k} syllables; it must be ${n}${k > n ? ", so cut words" : k < n ? ", so add words" : ""})`;
  }).join("\n") + "\n\nWrite the lines again at the right lengths. Only the lines.";

const SHORTEST = 1;                                        // a note of fewer beats than this is never sung twice
const MOST_WORDS = 48, MOST_NOTES = 64;                    // the singing door's own limits
const ring = () => SONGS.ring ?? 2.5;

/** The words on the part's notes: what the door is sent, and the lines as they will be sung. null: nothing to sing. */
export function setLines(part: SongPart, share: number, lines: string[]): { notes: [number, number][]; sung: SungAt[]; lines: string[] } | null {
  const heard = heardAt(part, share).map((h, i): [number, number] => [h.candidates[(i * 7 + 3) % h.candidates.length], h.beats]);
  const notes: [number, number][] = [], sung: SungAt[] = [], said: string[] = [];
  let from = 0;
  for (const [i, ph] of phrasesOf(part).entries()) {
    const phrase = heard.slice(from, from + ph.notes);
    from += ph.notes;
    const words = (lines[i] ?? "").split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}'’.,;:!?-]/gu, "").slice(0, 24)).filter((w) => /[\p{L}\p{N}]/u.test(w));
    if (!words.length) break;                              // the voice stops here: a word is held only to its phrase's end
    const counts = words.map(syllables), total = () => counts.reduce((a, b) => a + b, 0);
    while (phrase.length < total()) {
      let k = -1;
      phrase.forEach(([, b], j) => { if (b >= SHORTEST && (k < 0 || Math.min(b, ring()) > Math.min(phrase[k][1], ring()))) k = j; });
      if (k < 0) break;
      const [m, b] = phrase[k], half = Math.min(b, ring()) / 2;
      phrase.splice(k, 1, [m, half], [m, b - half]);
    }
    while (total() > phrase.length && words.length > 1) { words.pop(); counts.pop(); }
    if (total() > phrase.length) counts[0] = phrase.length;
    for (let j = words.length - 1; total() < phrase.length; j = j > 0 ? j - 1 : words.length - 1) counts[j]++;
    if (sung.length + words.length > MOST_WORDS || notes.length + phrase.length > MOST_NOTES) break;
    let at = notes.length;
    words.forEach((w, j) => { sung.push([w, at]); at += counts[j]; });
    notes.push(...phrase);
    said.push(words.join(" "));
  }
  return sung.length ? { notes, sung, lines: said } : null;
}
