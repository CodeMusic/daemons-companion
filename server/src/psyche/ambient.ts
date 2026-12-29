// Runs on the phone too (C-111): no node: imports.
// C-849 (the user, 2026-12-26/27): ambient sets grown through twilight -- background music and soundscapes for
// everywhere. The season sets the sound (the house's seasons, seasons.ts, by the save's edition); the month sets the
// key and its colour the mood (C-386, the twelve-tone wheel), so a season moves through three keys and a month a season turns in has two sets.
// A set is three looping pieces. SongGeneration sings over them; the voice is kept, softened under the mix (`under`).
// Every word here is DRAFT.
import { season as seasonOf, type Edition, type Season } from "./seasons.js";
import { Synesthesia } from "./synesthesia.js";
import { fnv, type SleepRecipe } from "./sleepsound.js";

export type AmbientPart = "bed" | "soundscape" | "hush";
export const AMBIENT_PARTS: AmbientPart[] = ["bed", "soundscape", "hush"];
export type SetName = { season: Season; month: number };

// DRAFT: each season's instruments, textures and sounds
const SEASON_SOUND: Record<Season, { instruments: string; texture: string; sounds: string }> = {
  winter: { instruments: "felt piano, celesta, bowed glass, low cello drone", texture: "cold air, long reverb, sparse",
            sounds: "snow settling, a fire crackling far off, wind against a window" },
  spring: { instruments: "nylon guitar, soft flute, kalimba, light strings", texture: "fresh, opening, gentle movement",
            sounds: "rain on new leaves, birdsong at a distance, a stream" },
  summer: { instruments: "warm Rhodes, slide guitar, marimba, soft pads", texture: "warm haze, slow swell, open sky",
            sounds: "crickets at dusk, distant waves, a warm breeze through grass" },
  autumn: { instruments: "harp, viola, woodwinds, muted brass, hand drum", texture: "amber, wistful, drifting",
            sounds: "leaves skittering, rain on a roof, an old clock" },
};
const PART: Record<AmbientPart, { words: string; bpm: number }> = {
  bed: { words: "ambient background music, calm melody, loopable", bpm: 62 },
  soundscape: { words: "ambient soundscape, nature sounds in front, music faint beneath", bpm: 56 },
  hush: { words: "very quiet ambient piece, few notes, much space, loopable", bpm: 50 },
};
// DRAFT: each colour of the bow as a mood; a black-key month blends its two (C-386)
const COLOUR_SOUND: Record<string, string> = {
  red: "warm and glowing, a slow heartbeat pulse", orange: "amber warmth, a gentle lift",
  yellow: "bright and sunlit, airy", green: "verdant, unhurried, growing", blue: "cool, deep and spacious",
  indigo: "dusky and mysterious, night-deep", violet: "dreamlike twilight, softly shimmering",
};
const SECONDS = 300;

// the month's colour as sound: one mood, or the first turning toward the second
export function colourMood(month: number): string {
  const [a, b] = Synesthesia.month(month).hues.map((h) => COLOUR_SOUND[h] ?? "");
  return b ? `${a}, turning toward ${b}` : a;
}

// the set playing on a day
export function setFor(edition: Edition, date: Date): SetName {
  return { season: seasonOf(edition, date), month: date.getMonth() + 1 };
}
// every set the coming days need, in order, once each
export function setsAhead(edition: Edition, now: Date, days = 10): SetName[] {
  const out: SetName[] = [];
  for (let d = 0; d <= days; d++) {
    const s = setFor(edition, new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, 12));
    if (!out.some((x) => x.season === s.season && x.month === s.month)) out.push(s);
  }
  return out;
}
export const setKey = (s: SetName) => `amb-${s.season}-m${s.month}`;

export function ambientRecipe(season: Season, month: number, part: AmbientPart): SleepRecipe & { under: true } {
  const s = SEASON_SOUND[season], p = PART[part];
  const q = Synesthesia.month(month), keyscale = Synesthesia.keyscale(q);
  const caption = [p.words, colourMood(month), s.instruments, s.texture, part === "hush" ? "" : s.sounds, `${season}`].filter(Boolean).join(", ");
  const key = `${setKey({ season, month })}-${part}`;
  return { key, caption, bpm: p.bpm, keyscale, seconds: SECONDS, seed: fnv(key) % 2147483647, under: true,
           bands: { season, month: String(month), colour: Synesthesia.colourWords(q), part } };
}
