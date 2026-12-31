// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-489 (the user, 2026-11-24): THE BOOK OF QUOTATIONS, as far as summoning has filled it -- "made by the app in the final
// book's layout by category". MIND: which daemons it holds, filed by type, each line's forms in order and how much of each
// form's verse quote has been heard. The words and notes are DAEMONS' (songs.json, tools/gensongs.py from
// docs/quotations.md, T-599 and T-613); the book's layout is T-600's (a section a type in its key's colours, its style of
// quotation, each daemon's number, sprite and quotation) with C-491's line (the forms side by side, each verse's music and
// quote under its form, the whole song beneath), drawn by app/screens/library/Quotations.tsx.
//
// - A LINE is a final form's song, its forms oldest first (ownsong songOf). A branch is drawn once for each of its ends,
//   so its earlier forms stand in each.
// - A line is filed under its first form's first type: the key its song is in, as T-599's batches are (docs/quotations.md).
// - A form's verse is FILLED as far as a summon has sung it (routes.ts keeps play.summoned: each daemon that came, with
//   the most of its own verse it knew): a summoned daemon sings every earlier verse of its line whole and its own as far as
//   it knows it (app/screens/library/Summoned.tsx), so its earlier forms' quotes are filled whole by it. A daemon the
//   player HOLDS fills it the same way, uncalled (the user, 2026-12-31; routes.ts quotedOf).
// - The hidden CHORUS is heard in the book once the line's last verse is filled whole, as the summon sings it (withChorus).
// The title is the user's to choose (T-600); THE FULL BOOK, its code and its riddle, are the user's and are not here.
// Every word DRAFT.
import speciesJson from "../../data/species.json" with { type: "json" };
import { SONGS } from "../damagotchi/ownsong.js";

export const BOOK_TITLE = "THE BOOK OF QUOTATIONS";            // DRAFT: the title is the user's (T-600)

// the eighteen types in the engine's order, each with the style its quotations are written in (DAEMONS docs/quotations.md,
// picked 2026-11-30)
export const STYLES: [string, string][] = [
  ["CONTENT", "THE PLAIN SAYING"], ["LOGIC", "THE MAXIM"], ["VECTOR", "THE BEARING"], ["CORRUPT", "THE TAMPERED PROVERB"],
  ["STRATUM", "THE GROUND"], ["LEGACY", "THE INSCRIPTION"], ["SWARM", "THE CHORUS"], ["LATENT", "THE DEEP QUESTION"],
  ["HARDENED", "THE STAND"], ["ORACLE", "THE ANSWER"], ["ENTROPY", "THE DARE"], ["FLOW", "THE CURRENT"],
  ["GROWTH", "THE GARDENER'S"], ["SIGNAL", "THE SPARK"], ["CONTEXT", "THE TURN"], ["FROZEN", "THE STILL IMAGE"],
  ["EMERGENT", "THE EPIPHANY"], ["OPAQUE", "THE RIDDLE"],
];

type Species = { national?: number; name?: string; types?: string[] };
const SPECIES = speciesJson as unknown as Record<string, Species>;

/** One form on a line's page. `words` says what its verse is sung to: its quotation, or its INDEX entry (or a
 *  placeholder) standing in until T-599's quote is set to its verse. */
export interface BookForm { species: number; number: number; name: string; types: string[];
                            share: number; heard: boolean; words: "quotation" | "entry" | "placeholder" }
export interface BookLine { forms: BookForm[]; chorus: boolean; heard: boolean }
export interface BookSection { type: string; key: string; tonic: number; minor: boolean; why: string; style: string;
                               lines: BookLine[]; heard: number; whole: number; forms: number }
export interface QuotationsBook { title: string; sections: BookSection[]; heard: number; whole: number; forms: number }
export type Summoned = { species: number; share?: number };

const FORM_SPECIES: Record<string, number> = {};               // a part's form -> its species (the same number today)
for (const f of Object.keys(SONGS.parts)) FORM_SPECIES[f] = Number(f);

// every line: a final form's song (no other song has it before its end), in INDEX order of its first form, then its last
function linesOf(): string[][] {
  const earlier = new Set<string>();
  for (const forms of Object.values(SONGS.songs)) forms.slice(0, -1).forEach((f) => earlier.add(f));
  const num = (f: string) => SPECIES[String(FORM_SPECIES[f])]?.national ?? FORM_SPECIES[f];
  return Object.entries(SONGS.songs).filter(([sp, forms]) => !earlier.has(sp) && forms.length && forms.every((f) => SONGS.parts[f]))
    .map(([, forms]) => forms)
    .sort((a, b) => num(a[0]) - num(b[0]) || num(a[a.length - 1]) - num(b[b.length - 1]));
}
const LINES = linesOf();

/** How much of each form's verse is filled: the most any daemon that came, or is held, has known of it. */
export function filledOf(summoned: Summoned[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of summoned) {
    const forms = SONGS.songs[String(s.species)] ?? [];
    forms.forEach((f, i) => {
      const share = i < forms.length - 1 ? 1 : Math.max(0, Math.min(1, Number(s.share) || 0));
      out.set(f, Math.max(out.get(f) ?? -1, share));
    });
  }
  return out;
}

/** The book as summoning has filled it; `whole`, every verse as if heard whole (DEVELOPER MODE's preview, a bench check). */
export function quotationsBook(summoned: Summoned[], whole = false): QuotationsBook {
  const filled = filledOf(summoned);
  const byType = new Map<string, BookLine[]>(STYLES.map(([t]) => [t, []]));
  for (const forms of LINES) {
    const page = forms.map((f): BookForm => {
      const sp = FORM_SPECIES[f], s = SPECIES[String(sp)] ?? {}, p = SONGS.parts[f];
      const heard = whole || filled.has(f), share = whole ? 1 : Math.max(0, filled.get(f) ?? 0);
      const w = (p as { words?: string }).words;
      return { species: sp, number: s.national ?? sp, name: p.name, types: s.types ?? [p.type], share, heard,
               words: w === "quotation" || w === "placeholder" ? w : "entry" };
    });
    const last = page[page.length - 1], runs = SONGS.chorus?.[forms[forms.length - 1]];
    const line: BookLine = { forms: page, heard: page.some((x) => x.heard),
                             chorus: !!runs?.length && page.length > 1 && last.heard && last.share >= 1 };
    const type = SONGS.parts[forms[0]].type;
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type)!.push(line);
  }
  const sections = [...byType].map(([type, lines]): BookSection => {
    const k = SONGS.keys[type] ?? { tonic: 0, minor: false, name: "C major", why: "" };
    return { type, key: k.name, tonic: k.tonic, minor: k.minor, why: k.why, style: STYLES.find(([t]) => t === type)?.[1] ?? "",
             lines, ...counted(lines) };
  }).filter((s) => s.lines.length);
  return { title: BOOK_TITLE, sections, ...counted(sections.flatMap((s) => s.lines)) };
}
// each form once, though a branch's earlier forms stand in each of its lines
function counted(lines: BookLine[]) {
  const forms = [...new Map(lines.flatMap((l) => l.forms).map((f) => [f.species, f])).values()];
  return { heard: forms.filter((f) => f.heard).length, whole: forms.filter((f) => f.heard && f.share >= 1).length, forms: forms.length };
}
