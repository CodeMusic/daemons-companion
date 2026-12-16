// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-386 (the user, 2026-11-16: "the remade content should reflect the active daemon, it's 1st person index entry,
// yesterdays dream, goals, journal allusions we should have a general function to get this combined context + along
// with the base prompt, this way if u remake one u get new feeling dream sounds"): THE MUSE -- what a daemon makes
// things FROM. Every creation (a sleep piece's image, a song, a painting) begins here, so each draws on the same whole
// of it: the persona of the day (persona.ts, from personaof.ts -- its own telling, how it is cared for, its person's
// goals, last night's dream, the day's virtue over its shadow), a thread of its person's journal to ALLUDE to and never
// quote, and the synesthesia of now -- the month's note and colour, the day's (synesthesia.ts).
//
// The muse is said to a THINKER only (the house's mind, the Tiiny, the player's own endpoints); what reaches a music or
// an image model is what that thinker answers, cleaned to music or picture words by each caller -- never the muse.
//
// THE PALETTE (the user, same day): a painting's BACKGROUND in the month's colours, its main FORM in the day's.
// C-490 (the user, 2026-11-30, by multiple choice): what a daemon makes leans on ITS OWN three notes (T-612). Its songs
// and sleep sounds are in its own key -- its first type's, major or minor, the key its INDEX song is in -- whatever its
// mood (the mood still moves the words and the tempo); its DAY and MONTH notes are woven in, one outside its key only in
// passing and resolved home. Its paintings: the main form in its KEY's colour (deep and muted when minor), accents in its
// DAY's and MONTH's, the light in today's colour. With no daemon known, the month's key and now's palette, as before.
//
// Every word here is DRAFT, words to a model, never shown.
import type { Store } from "../shared/store.js";
import { journalOf, journalsOf } from "../lifemanagement/journal.js";
import { monthOf, type Hemisphere } from "./months.js";
import { Synesthesia, type DaemonNotes } from "./synesthesia.js";

export type MuseFacts = {
  persona: string;              // the persona of the day's text (persona.ts), or personaOf's
  journal?: string[] | null;    // threads of the journal (journalThreads), newest first
  at?: Date;
  hemisphere?: Hemisphere;
};

const JOURNAL_DAYS = 14, THREADS = 2, THREAD_MOST = 180;
const clip = (s: string, most: number) => s.replace(/\s+/g, " ").trim().slice(0, most);

/** The newest entries of the person's own (standard) journals from the last fortnight, each its title and a few words. */
export const journalThreads = (store: Store, now = new Date(), most = THREADS): string[] => threadsOf(store, now, most).map((x) => x.text);

/** The same, each with whether its entry was kept with a feeling (C-779). */
export function threadsOf(store: Store, now = new Date(), most = THREADS): { text: string; felt: boolean }[] {
  const since = now.getTime() - JOURNAL_DAYS * 86_400_000;
  const out: { at: string; text: string; felt: boolean }[] = [];
  for (const j of journalsOf(store).filter((x) => x.kind === "standard" && x.last && Date.parse(x.last) >= since).slice(0, 3)) {
    for (const e of journalOf(store, j.id, now)?.entries.slice(0, most) ?? []) {
      if (Date.parse(e.at) < since) continue;
      out.push({ at: e.at, text: clip(`${e.title ? `${e.title}: ` : ""}${e.body}`, THREAD_MOST), felt: !!e.feeling });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, most).map(({ text, felt }) => ({ text, felt }));
}

// C-779: where a journal's threads may go when a painting, a song or a sleep sound is made.
//   auto      an important piece is made at home first; a mind in the world is never given the threads (the default)
//   without   the usual order; a mind in the world is never given the threads
//   home      these are made by home minds only
//   anywhere  the threads go to whichever mind is asked
export const JOURNAL_OUTS = ["auto", "without", "home", "anywhere"] as const;
export type JournalOut = (typeof JOURNAL_OUTS)[number];
export const JOURNAL_OUT_KEY = "muse.journal";
export const journalOut = (v: unknown): JournalOut => JOURNAL_OUTS.find((x) => x === v) ?? "auto";

// Judged here, by rule, so that no model has to read the journal to say whether it may
const OF_THEMSELVES = /\b(journal|diary|about me|how i(?:'m| am|'ve been| have been)?\s+(?:feel|felt|feeling|doing)|my (?:own )?(?:day|week|month|year|life|mood|feelings?|heart|grief|family|mum|mom|dad|mother|father|partner|wife|husband|child|children|kids?|son|daughter|friends?|work|job|health))\b/i;
export const important = (request: string, threads: { felt: boolean }[]) =>
  threads.length > 0 && (threads.some((t) => t.felt) || OF_THEMSELVES.test(request.replace(/\u2019/g, "'")));

/** How one piece is to be written: what to ask, what to ask a mind in the world instead, and which minds may be asked. */
export type MuseAsk = { ask: string; away?: string; ring?: "home"; homeFirst?: boolean };
export function museAsk(how: JournalOut, request: string, threads: { text: string; felt: boolean }[],
                        ask: (journal: string[], away: boolean) => string): MuseAsk {
  const whole = ask(threads.map((t) => t.text), false);
  if (how === "home") return { ask: whole, ring: "home" };
  if (how === "anywhere" || !threads.length) return { ask: whole };
  return { ask: whole, away: ask([], true), ...(how === "auto" && important(request, threads) ? { homeFirst: true } : {}) };
}

/** The synesthesia of now, in words for a thinker: the month and the day, each its note, its colour and its virtue. */
export function nowSensed(at = new Date(), hemisphere: Hemisphere = "north"): string {
  const { day, month } = Synesthesia.now(at), m = monthOf(month.ordinal, hemisphere);
  return `The month is ${m.name}: the note ${month.note}, the colour ${Synesthesia.colourWords(month)}, its tone ${m.tone.toLowerCase()} ` +
         `(${m.movement}). The day is ${day.name}: the note ${day.note}, the colour ${Synesthesia.colourWords(day)}.`;
}

/** A painting's colours: the month's for the background, the day's for the main form -- picture words, no names. */
export function paintPalette(at = new Date(), notes?: DaemonNotes | null): string {
  const { day, month } = Synesthesia.now(at);
  if (!notes) return `the background in ${month.hues.join(" and ")} tones, the main form in ${day.hues[0]}`;
  const accents = [...new Set([...notes.day.hues, ...notes.month.hues])].filter((h) => !notes.key.hues.includes(h));
  return `the main form in ${notes.key.minor ? "deep, muted " : "bright "}${notes.key.hues.join(" and ")}` +
         `${accents.length ? `, accents of ${accents.join(" and ")}` : ""}, lit by ${day.hues[0]} light`;
}

/** The music's key: a daemon's own (C-490) when its notes are known, else the month's, minor or major as the mood asks. */
export const museKey = (at = new Date(), minor = false, notes?: DaemonNotes | null) =>
  notes ? Synesthesia.keyscale(notes.key, notes.key.minor) : Synesthesia.keyscale(Synesthesia.month(at.getMonth() + 1), minor);

/** THE MUSE: the whole of what a daemon makes from, as one text for a thinker (put where its persona went). */
export function museOf(f: MuseFacts): string {
  const at = f.at ?? new Date();
  const threads = (f.journal ?? []).filter(Boolean);
  return [
    f.persona.trim(),
    threads.length
      ? `What your person has been writing lately, to let colour what you make -- allude to it, as a feeling or an image, and ` +
        `never quote it, name it, or say where it came from:\n${threads.map((t) => `- ${t}`).join("\n")}`
      : "",
    `The colours and notes of now, which you feel as a synaesthete does: ${nowSensed(at, f.hemisphere)}`,
  ].filter(Boolean).join("\n\n");
}
