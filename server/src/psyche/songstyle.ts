// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831, SONGS OF THE MIND (DAEMONS docs/superpowers/specs/2026-12-10-songs-of-the-mind-design.md; the user decided its four
// calls 2026-12-12, and approved it 2026-12-13): "personality writes the song once; mood performs it every time it is
// played". MIND: a daemon's nature (OCEAN) becomes a SongStyle -- who the song is: its family of genres, how many voices,
// how the backing is played, its era -- and its State becomes a Performance -- how it feels now: tempo, loudness, note
// length, groove. Both become music words for a music model. This file plays nothing (C-387): the shared mixer
// (shared/songmix.ts) performs the approved notes with them, and the music door renders the words.
//
// Fixed, whatever either says (the spec): the key stays its type's, a part's first seven notes (its summon, T-598) keep
// their pitches, an earlier form's part is voiced by that form, and a note not yet learned stays static (T-611).
// Every number and every word here is DRAFT, the user's to change (the plan's "Numbers" tables).
import type { Axis, Mood, Nature, State, Trait } from "./mind/types.js";

/** The ten families, one for each end of each trait (decided 2026-12-12), each named for its first genre. */
export type Family = "folk" | "jazz" | "lo-fi" | "baroque" | "chamber" | "pop" | "punk" | "lullaby" | "bossa nova" | "blues";
export const FAMILIES: Record<Trait, [low: Family, high: Family]> = {
  O: ["folk", "jazz"], C: ["lo-fi", "baroque"], E: ["chamber", "pop"], A: ["punk", "lullaby"], N: ["bossa nova", "blues"],
};
// DRAFT: the genres of each family, as the design's table has them
export const FAMILY_WORDS: Record<Family, string> = {
  folk: "folk, hymn, traditional", jazz: "jazz, experimental, ambient electronic", "lo-fi": "lo-fi, free jazz, jam",
  baroque: "baroque, classical, counterpoint", chamber: "chamber, solo piano, ambient", pop: "pop, funk, dance",
  punk: "punk, industrial, minimal techno", lullaby: "lullaby, gospel, folk ballad", "bossa nova": "bossa nova, reggae, easy listening",
  blues: "blues, post-rock, darkwave",
};

/** How the bass is played under the tune. */
export type Backing = "held" | "drone" | "broken" | "pulse" | "walk";
export const BACKING: Record<Family, Backing> = {
  chamber: "held", lullaby: "held", "bossa nova": "held", folk: "drone", baroque: "broken", pop: "pulse", punk: "pulse",
  jazz: "walk", "lo-fi": "walk", blues: "walk",
};

export type Meter = "strict" | "even" | "free";
export type Form = "developing" | "verse and chorus" | "repeating";
export type Setting = "sleeping" | "walking" | "training" | "battle" | "late at night";

/** Who the song is: fixed while its nature is. */
export type SongStyle = {
  family: Family;
  colour: Family | null;     // the second strongest trait's family; none when that trait is 0
  voices: 1 | 2 | 3;         // 1 the tune alone, 2 the tune over its bass (today), 3 with a harmony a third below
  blend: number;             // -1..1: high, the voices sit together; low, the tune stands out
  backing: Backing;
  fullness: number;          // -1..1: how full the accompaniment is
  meter: Meter;
  form: Form;
  era: string;
  complexity: 0 | 1 | 2 | 3; // made songs only: the approved notes are never added to
  bend: number;              // 0.5..1.5: how far mood moves the song (N lets it, C holds it)
};

/** How it feels now: read at the moment it sings. */
export type Performance = {
  tempo: number;             // 0.75..1.25 of the written tempo (decided 2026-12-12: at most 25% either side)
  level: number;             // 0.6..1.3
  length: number;            // the share of a note's length it sounds: 0.55 staccato .. 1 legato
  swing: number;             // 0..0.33: the off-beat of the backing's pairs falls late
  rubato: number;            // 0..1: the backing wanders
  drift: number;             // 0..1, RESTLESS: the tempo rises through the song and the tune pushes ahead
  tag: string;
  marking: string;
  timbre: string;
  valence: "bright" | "dark" | null;
};

/** A song's performance: a style per part, in the parts' order (each voiced by its own form), one performance (the
 *  singer's), and a seed so the same mood plays the same way. */
export type How = { styles: SongStyle[]; perf: Performance; seed: number; names?: string[] };

const TRAITS: Trait[] = ["O", "C", "E", "A", "N"];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const ZERO: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };

// DRAFT: the era, from the line's first form's O
export const ERAS = ["plainchant and early music", "folk tradition", "classic", "modern", "electronic, music not yet named"];
const eraOf = (o: number) => ERAS[o <= -5 ? 0 : o <= -2 ? 1 : o <= 1 ? 2 : o <= 4 ? 3 : 4];

/** Who a form's song is, from its nature (none: all zeros) and its line's first form's (for the era; none: its own). */
export function styleOf(nature: Nature | null | undefined, first?: Nature | null): SongStyle {
  const n = { ...ZERO, ...(nature ?? {}) };
  const ranked = [...TRAITS].sort((a, b) => Math.abs(n[b]) - Math.abs(n[a]) || TRAITS.indexOf(a) - TRAITS.indexOf(b));
  const end = (t: Trait): Family => FAMILIES[t][n[t] < 0 ? 0 : 1];
  const family: Family = n[ranked[0]] === 0 ? "chamber" : end(ranked[0]);   // no trait leads: the plainest
  const colour = n[ranked[1]] === 0 ? null : end(ranked[1]);
  return {
    family, colour: colour === family ? null : colour,
    voices: n.E <= -4 ? 1 : n.E >= 4 ? 3 : 2,
    blend: clamp(n.A / 10, -1, 1),
    backing: BACKING[family],
    fullness: clamp((n.E + n.A) / 20, -1, 1),
    meter: n.C >= 3 ? "strict" : n.C <= -3 ? "free" : "even",
    form: n.O >= 3 ? "developing" : n.O <= -3 ? "repeating" : "verse and chorus",
    era: eraOf((first ?? n).O ?? 0),
    complexity: Math.round(clamp((n.O + n.C) / 2 + 5, 0, 10) * 0.3) as 0 | 1 | 2 | 3,
    bend: clamp(1 + n.N / 20 - n.C / 40, 0.5, 1.5),
  };
}

// DRAFT: each mood's tag, at its high end and (for the five that have one) its low end
const HIGH_TAG: Record<Axis, string> = {
  glad: "euphoric", sad: "melancholic", mad: "furioso", afraid: "anxious", excitement: "triumphant",
  companionship: "warm", belonging: "warm", engagement: "focused",
};
const LOW_TAG: Partial<Record<Axis, string>> = {
  glad: "joyless", companionship: "lonely", belonging: "adrift", engagement: "listless", excitement: "flat",
};
const MARKING: Record<string, string> = {
  furioso: "furioso", melancholic: "pianissimo", anxious: "pianissimo", warm: "dolce", euphoric: "brillante",
  triumphant: "brillante", focused: "con moto", calm: "tranquillo", joyless: "morendo", lonely: "morendo",
  adrift: "morendo", listless: "morendo", flat: "morendo",
};
const TIMBRE: Record<string, string> = { anxious: "choppy", furioso: "gritty", melancholic: "airy", euphoric: "warm", warm: "warm" };
export const TAG_AT = 3;

/** The calm performance: the song as written. */
export const REST: Performance = {
  tempo: 1, level: 1, length: 0.95, swing: 0, rubato: 0, drift: 0, tag: "calm", marking: "tranquillo", timbre: "clear", valence: null,
};

/** How the song feels now, from the singer's State (what a face shows: mood - base / 2) and style. None: REST. */
export function performanceOf(s: Pick<State, "mood" | "base" | "restless"> | null | undefined, style: Pick<SongStyle, "bend">): Performance {
  if (!s) return { ...REST };
  const seen = {} as Mood;
  for (const a of Object.keys(HIGH_TAG) as Axis[]) seen[a] = (s.mood?.[a] ?? 0) - (s.base?.[a] ?? 0) / 2;
  const bend = style.bend;
  const push = (seen.excitement + seen.mad + seen.afraid) / 15 - (seen.sad + Math.max(0, -seen.excitement)) / 10;
  const tempo = 1 + 0.25 * clamp(push * bend, -1, 1);
  const level = clamp(1 + bend * (0.03 * (seen.mad + seen.excitement) - 0.03 * (seen.sad + seen.afraid)), 0.6, 1.3);
  // the strongest of afraid (staccato), mad (accented) and glad or companionship (legato), once it is 4 or more
  const art: [number, number][] = [[seen.afraid, 0.55], [seen.mad, 0.8], [Math.max(seen.glad, seen.companionship), 1]];
  const top = art.filter(([v]) => v >= 4).sort((a, b) => b[0] - a[0])[0];
  let tag = "calm", most = TAG_AT - 1e-9;
  for (const a of Object.keys(HIGH_TAG) as Axis[]) {
    const v = seen[a];
    if (v > most) { tag = HIGH_TAG[a]; most = v; }
    else if (LOW_TAG[a] && -v > most) { tag = LOW_TAG[a]!; most = -v; }
  }
  const g = seen.glad - seen.sad;
  return {
    tempo, level, length: top ? top[1] : 0.95,
    swing: clamp((seen.engagement + seen.excitement) / 20, 0, 0.33),
    rubato: clamp(-(seen.engagement + seen.excitement) / 20, 0, 1),
    drift: clamp((s.restless ?? 0) / 10, 0, 1),
    tag, marking: MARKING[tag] ?? "tranquillo", timbre: TIMBRE[tag] ?? "clear",
    valence: g >= 2 ? "bright" : g <= -2 ? "dark" : null,
  };
}

/** The tempo at `p` (0..1) of the way through what follows the hook: RESTLESS raises it by up to 8%, never past 25%. */
export const tempoAt = (perf: Performance, p: number) => clamp(perf.tempo * (1 + 0.08 * perf.drift * clamp(p, 0, 1)), 0.75, 1.25);
export const HOOK = 7;   // T-598: a part's first notes are its summon; RESTLESS waits until after them

// DRAFT: the music words
const METER_WORDS: Record<Meter, string> = { strict: "strict meter", even: "steady meter", free: "free meter" };
const FORM_WORDS: Record<Form, string> = { developing: "through-composed", "verse and chorus": "verse and chorus", repeating: "strophic, exact repeats" };
const COMPLEXITY_WORDS = ["plain", "lightly ornamented", "ornamented", "virtuosic"];
const VOICE_WORDS = ["a solo instrument", "melody over a bass line", "melody with harmony"];
const tempoWord = (t: number) => (t < 0.92 ? "slow" : t > 1.08 ? "quick" : "steady");

/** The song's music words, under 40, for a music model: nothing in them but these tables' words. */
export function songWords(style: SongStyle, perf: Performance, setting?: Setting | null): string {
  return [
    FAMILY_WORDS[style.family], style.colour ? `touches of ${style.colour}` : "", style.era, METER_WORDS[style.meter],
    FORM_WORDS[style.form], COMPLEXITY_WORDS[style.complexity], VOICE_WORDS[style.voices - 1],
    style.blend >= 0.4 ? "blended voices" : style.blend <= -0.4 ? "soloist forward" : "",
    perf.tag, perf.marking, tempoWord(perf.tempo), perf.timbre, perf.valence ? `${perf.valence} harmony` : "", setting ?? "",
  ].filter(Boolean).join(", ");
}

/** Every word songWords can write (Review Focus 6: nothing personal reaches a music model). */
export const SONG_VOCABULARY: ReadonlySet<string> = new Set(
  [...Object.values(FAMILY_WORDS), ...Object.keys(FAMILY_WORDS), "touches of", ...ERAS, ...Object.values(METER_WORDS),
   ...Object.values(FORM_WORDS), ...COMPLEXITY_WORDS, ...VOICE_WORDS, "blended voices", "soloist forward",
   ...Object.values(HIGH_TAG), ...Object.values(LOW_TAG), "calm", ...Object.values(MARKING), "slow", "quick", "steady",
   ...Object.values(TIMBRE), "clear", "bright harmony", "dark harmony", "sleeping", "walking", "training", "battle", "late at night"]
    .flatMap((w) => w.split(/[ ,]+/)).filter(Boolean));

/** A song's How: each part's form's nature (oldest first), the line's first form's, and the singer's State now; `names`,
 *  each part's name in the same order, so a part is found by name (a lesson's one part, a song with its chorus). */
export function howOf(forms: (Nature | null | undefined)[], first: Nature | null | undefined, s: Pick<State, "mood" | "base" | "restless"> | null | undefined,
                      seed: number, names?: string[]): How {
  const styles = forms.map((n) => styleOf(n, first ?? null));
  const singer = styles[styles.length - 1] ?? styleOf(null);
  return { styles, perf: performanceOf(s, singer), seed: seed >>> 0, ...(names ? { names } : {}) };
}

/** The style a part is voiced in: its own form's, found by name when the How names its parts (a part it does not name,
 *  T-613's CHORUS, is the singer's: the final form sings it), else by its place. */
export function styleFor(how: How, part: { name: string }, i: number): SongStyle {
  const k = how.names ? how.names.indexOf(part.name) : i;
  return how.styles[k >= 0 ? k : how.styles.length - 1] ?? how.styles[how.styles.length - 1] ?? styleOf(null);
}

/** The same How kept to the written tempo: for a song with a SUNG voice over it (C-710, C-740), which the singing door
 *  rendered at the written tempo, so the voice and the notes stay together. Loudness, note length and backing still move. */
export const inTime = (how: How): How => ({ ...how, perf: { ...how.perf, tempo: 1, drift: 0 } });
