// C-290: this file runs on the phone too (C-111) -- the app imports it -- so keep it free of Node-only APIs (node:*, fs).
// C-490 (the user, 2026-11-24): A DAEMON'S PALETTE, as DEVELOPER MODE shows it on its INDEX entry -- "a palette icon
// (like the artist's palette, a note on each colour) that opens a window listing each category (TYPE, DAY, MONTH), its
// key (e.g. A#/Bb MAJOR) and its colours". Its three notes are SYNESTHESIA's (T-612, Synesthesia.daemon); this only
// lays them out as rows, with the wheels' own words beside them -- nothing new written (T-612 section 6). A second
// type gives no note (T-615) and is named beside TYPE. Every word DRAFT.
import songsJson from "../../data/songs.json" with { type: "json" };
import speciesJson from "../../data/species.json" with { type: "json" };
import week from "../../data/week.json" with { type: "json" };
import { Synesthesia, type DaemonNotes, type Qualia, type TypeKey } from "./synesthesia.js";
import { monthOf, type Hemisphere } from "./months.js";
import type { Palette } from "./days.js";

const KEYS = (songsJson as unknown as { keys: Record<string, TypeKey> }).keys;
const SPECIES = speciesJson as unknown as Record<string, { national: number; types: string[] }>;
const DAYS = (week as { days: { day: string; virtue: string; shadow: string; chakra: string }[] }).days;

export type PaletteRow = {
  category: "TYPE" | "DAY" | "MONTH";
  name: string;             // "LOGIC", "SUNDAY", "SEPTEMBER"
  also?: string;            // a second type, named and silent
  note: string;             // "G", "G♯/A♭"
  label: string;            // "G MINOR", "SUNDAY · C", "SEPTEMBER · G♯/A♭"
  colours: string[];        // as the screen wears them: a minor key's dimmed
  hues: string;             // "blue", "blue into indigo"
  words: string;            // the wheel's own: its kind, what it practises, what it brings
  accidental: boolean;      // outside its key: sounded in passing, never held
};

const mix = (h: string, t: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, "0")).join("")}`;
/** A minor key's colour: the same, dimmer (as SYNESTHESIA, FELT draws it). */
export const dimmed = (hex: string) => mix(hex, 0.45);

/** A daemon's palette by its INDEX number and its types; null when its first type has no key (none yet). */
export function daemonPalette(national: number, types: string[], palette: Palette = "checkpoint",
                              hemisphere: Hemisphere = "north"): PaletteRow[] | null {
  const first = types[0]?.toUpperCase(), key = first ? KEYS[first] : undefined;
  if (!key) return null;
  const d = Synesthesia.daemon(national, key, palette);
  const day = DAYS[d.day.ordinal - 1], month = monthOf(d.month.ordinal, hemisphere, palette);
  const row = (category: PaletteRow["category"], q: Qualia, name: string, words: string, accidental: boolean): PaletteRow =>
    ({ category, name, note: q.shown, label: `${name} · ${q.shown}`, colours: q.colours, hues: Synesthesia.colourWords(q), words, accidental });
  const second = types[1]?.toUpperCase();
  return [
    { category: "TYPE", name: first, ...(second && second !== first ? { also: second } : {}), note: d.key.shown,
      label: `${d.key.shown} ${key.minor ? "MINOR" : "MAJOR"}`,
      colours: key.minor ? d.key.colours.map(dimmed) : d.key.colours, hues: Synesthesia.colourWords(d.key),
      words: `Its kind: ${key.minor ? "a minor key, dim" : "a major key, bright"}.`, accidental: false },
    row("DAY", d.day, d.day.name.toUpperCase(),
        `What it practises: ${day.virtue} over ${day.shadow}, the ${day.chakra}.`, d.accidentals.includes("day")),
    row("MONTH", d.month, d.month.name.toUpperCase(),
        `What it brings: ${month.tone}, ${month.movement}.`, d.accidentals.includes("month")),
  ];
}

/** A species' three notes (T-612), by its species number as the save holds it; null when it has none. */
export function notesOf(species: number | null | undefined, palette: Palette = "checkpoint"): DaemonNotes | null {
  const s = species === null || species === undefined ? null : SPECIES[String(species)];
  const key = s ? KEYS[s.types[0]?.toUpperCase()] : undefined;
  return s && key ? Synesthesia.daemon(s.national, key, palette) : null;
}

/** C-490: its DAY and MONTH notes as music words: inside its key leant on, outside it touched in passing and resolved. */
export function passingNotes(notes: DaemonNotes | null | undefined): string {
  if (!notes) return "";
  const name = (q: Qualia) => Synesthesia.keyscale(q).split(" ")[0];
  const both = [["day", notes.day], ["month", notes.month]] as const;
  const inside = [...new Set(both.filter(([w]) => !notes.accidentals.includes(w)).map(([, q]) => name(q)))];
  const outside = [...new Set(both.filter(([w]) => notes.accidentals.includes(w)).map(([, q]) => name(q)))];
  return [inside.length ? `a melody leaning on ${inside.join(" and ")}` : "",
          outside.length ? `an occasional ${outside.join(" and ")} touched in passing and resolved home` : ""].filter(Boolean).join(", ");
}
