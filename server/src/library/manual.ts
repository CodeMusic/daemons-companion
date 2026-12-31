// C-233 on the devices (the user, 2026-10-29: "I want to make sure all 3 books and user manual ,etc are all on the tab5"):
// THE PLAYER'S MANUAL as words a device can read -- the app shows DAEMONS' PDF, which a Tab5 cannot draw. Its source,
// DAEMONS docs/manual/manual.md as published now, read into chapters (a # heading), each of sections (a ##), each of
// paragraphs: the formatting taken out, a table read row by row ("you knew: here it is"), and the build's own pieces
// (screens, the patch list) left out -- they are pictures and tables the PDF prints. Kept by its ETag, so a device asking
// again costs one HEAD. No node: imports.
import type { Store } from "../shared/store.js";
import patchesJson from "../../data/patches.json" with { type: "json" };
import marksJson from "../../data/marks.json" with { type: "json" };
import songsJson from "../../data/songs.json" with { type: "json" };
import speciesJson from "../../data/species.json" with { type: "json" };

export const MANUAL_MD = "https://raw.githubusercontent.com/CodeMusic/DAEMONS/main/docs/manual/manual.md";
// C-581: PRINCIPLES OF MIND, CALLOW SCHOOL's TEXTBOOK in full (DAEMONS T-520), read the same way for the Tab5's LIBRARY
export const TEXTBOOK_MD = "https://raw.githubusercontent.com/CodeMusic/DAEMONS/main/docs/manual-textbook/manual.md";
// C-137: every book on the app's MANUALS, HISTORY AND STUDY and DESIGNS shelves, read the same way for the Tab5's LIBRARY
// (the app shows each one's PDF; a Tab5 reads its words). The keys are the app's (Manual.tsx's Which); the titles its.
const md = (folder: string) => `https://raw.githubusercontent.com/CodeMusic/DAEMONS/main/docs/${folder}/manual.md`;
const OTHERS = {
  quick: ["manual-quick", "QUICK START"], micro: ["manual-micro", "MICRO-START"], social: ["manual-social", "PLAYING TOGETHER"],
  tiiny: ["manual-tiiny", "A BIGGER MIND"], word: ["manual-etymology", "THE OLD WORD"], companion: ["manual-companion", "THE COMPANION"],
  watch: ["manual-watch", "THE WATCH"], glass: ["manual-glass", "THE GLASSES"], cardputer: ["manual-cardputer", "THE CARDPUTERS"],
  kodedot: ["manual-kodedot", "THE KODE DOT"], retroid: ["manual-retroid", "RETROID POCKET 5+"], embodied: ["manual-embodied", "EMBODIED"], site: ["manual-eudaimonia", "THE SITE"],
  streambook: ["manual-stream", "THE STREAM"], sung: ["manual-sung", "SUNG INTO BEING"],   // C-817: built from shortcodes, below
} as const;
export type ManualBook = "player" | "textbook" | keyof typeof OTHERS;
// C-817: a book's own files beside its manual.md, which its shortcodes are filled from (SUNG INTO BEING's words)
const NEEDS: Partial<Record<ManualBook, readonly (keyof ManualMore)[]>> = { sung: ["entries", "types"] };
type Book = { url: string; title: string; kept: string };
const BOOKS: Record<ManualBook, Book> = {
  player: { url: MANUAL_MD, title: "THE PLAYER'S MANUAL", kept: "manual.text" },
  textbook: { url: TEXTBOOK_MD, title: "PRINCIPLES OF MIND", kept: "manual.text.textbook" },   // DRAFT (C-276's name)
  ...Object.fromEntries(Object.entries(OTHERS).map(([k, [folder, title]]) => [k, { url: md(folder), title, kept: `manual.text.${k}` }])),
} as Record<ManualBook, Book>;
/** The book a request names (?book=), or the PLAYER'S MANUAL. */
export const manualBookOf = (b: string | null): ManualBook => (b && b in BOOKS ? (b as ManualBook) : "player");
export type ManualSection = { title: string; paragraphs: string[] };
export type ManualChapter = { title: string; sections: ManualSection[] };
export interface ManualText { title: string; release: string | null; chapters: ManualChapter[] }
/** SUNG INTO BEING's own files (DAEMONS docs/manual-sung/): each daemon's song by its species number, each key's songs. */
export interface ManualMore {
  entries?: Record<string, { song: string; about: string; does: string; tale: string }>;
  types?: Record<string, { songs: string; hold: string }>;
}

const P = patchesJson as unknown as { latest?: string; releases?: { version: string; bible?: string }[] };
const plain = (s: string) => s
  .replace(/\s*\{[#.][^}]*\}\s*$/, "")                         // a heading's {#id .class}
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")                        // a picture
  .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")                     // a link: its words
  .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1$2").replace(/`([^`]+)`/g, "$1")
  .replace(/\s+/g, " ").trim();

// C-817: the shortcodes DAEMONS tools/manual.py fills at the print, as words (tools/bookaudio.py says the same aloud).
// A lecture is this repo's own marks.json, a song's words are songs.json's as sung; what a daemon's song is called and
// does is the book's entries.json. One with nothing to say (a picture, a staff, words that did not come) is left out.
// Only the Tab5's own glyphs: its type has no middle dot and no curled quote. Every word DRAFT.
type Built = { section?: string; say?: string };
const LECTURES = marksJson as unknown as { marks: { title: string; found: string; lesson: string[] }[]; understandings: { name: string; lesson: string[] }[] };
const SONGS = songsJson as unknown as { keys: Record<string, { name: string }>; parts: Record<string, { sung?: [string, number][] }> };
const SPECIES = speciesJson as unknown as Record<string, { name: string; national: number; types: string[] }>;
const keyOf = (k: string) => (SPECIES[k]?.name === "MISSINGNO" ? "ORACLE" : SPECIES[k]?.types[0]);   // as the book files it
function sungOf(type: string, more: ManualMore): string[] {
  return Object.keys(more.entries ?? {}).filter((k) => SPECIES[k] && keyOf(k) === type).sort((a, b) => SPECIES[a].national - SPECIES[b].national);
}
const no = (k: string) => `No. ${String(SPECIES[k].national).padStart(3, "0")}`;
function built(kind: string, args: string[], caption: string, md: string, more: ManualMore): Built[] {
  const t = args[0] ?? "", holds = more.types?.[t], key = SONGS.keys[t]?.name;
  if (kind === "lecture") {
    const n = Number(args[1]) - 1, mark = t === "mark" ? LECTURES.marks[n] : undefined, root = t === "root" ? LECTURES.understandings[n] : undefined;
    const row = mark ?? root;
    if (!row) return [];
    return [{ say: mark ? `On the STREAM: ${mark.title.toUpperCase()}. Its BENCHMARK is in ${mark.found}.` : `On the STREAM: ${root!.name}. A ROOT.` },
            ...row.lesson.flatMap((screen) => screen.split(/\n\s*\n/)).map((say) => ({ say }))];
  }
  if (kind === "diagram") return caption ? [{ say: caption }] : [];
  if (kind === "keystaff") return holds && key ? [{ say: `${t}, ${key}. ${holds.songs}.` }] : [];
  if (kind === "songlist") return [...md.matchAll(/^\{\{songs (\w+)\}\}/gm)].flatMap(([, type]) => {
    const ks = sungOf(type, more), h = more.types?.[type];
    if (!ks.length || !h) return [];
    return [{ say: `${type}, ${SONGS.keys[type]?.name ?? ""}. ${h.songs}: ${h.hold}.` }, { say: ks.map((k) => `${no(k)} ${SPECIES[k].name}, ${more.entries![k].song}`).join(" • ") }];
  });
  if (kind === "songs") return sungOf(t, more).flatMap((k) => {
    const w = more.entries![k], d = SPECIES[k], words = (SONGS.parts[k]?.sung ?? []).map(([word]) => word).join(" ");
    return [{ section: `${d.name}: ${w.song}` }, { say: `${no(k)}. ${[t, ...(d.name === "MISSINGNO" ? [] : d.types.filter((x) => x !== t))].join(", ")}.` },
            ...(words ? [{ say: `"${words}"` }] : []), { say: w.about }, { say: `What it does. ${w.does}` }, { say: w.tale }];
  });
  return [];
}

export function manualText(md: string, release = P.latest ?? null, book = BOOKS.player.title, more: ManualMore = {}): ManualText {
  const r = P.releases?.find((x) => x.version === release);
  const vars: Record<string, string> = { release: release ? `v${release}` : "this release", bible: r?.bible ? `v${r.bible}` : "", date: "" };
  const chapters: ManualChapter[] = [];
  let ch: ManualChapter | null = null, sec: ManualSection | null = null, para: string[] = [];
  const flush = () => {
    const t = plain(para.join(" ")); para = [];
    if (!t) return;
    if (!ch) { ch = { title: book, sections: [] }; chapters.push(ch); }
    if (!sec) { sec = { title: "", paragraphs: [] }; ch.sections.push(sec); }
    sec.paragraphs.push(t);
  };
  for (const raw of md.split("\n")) {
    const line = raw.replace(/\{\{\s*(release|bible|date)\s*\}\}/g, (_, k) => vars[k] ?? "").replace(/\s*\(\s*\)/g, "");
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const title = plain(h[2]);
      if (h[1] === "#") { ch = { title, sections: [] }; chapters.push(ch); sec = null; }
      else { if (!ch) { ch = { title: book, sections: [] }; chapters.push(ch); } sec = { title, paragraphs: [] }; ch.sections.push(sec); }
      continue;
    }
    const sc = /^\s*\{\{(\w+)\s*([^|}]*)(?:\|(.*))?\}\}\s*$/.exec(line);
    if (sc) {                                                                           // C-817: a shortcode, as words if it has any
      flush();
      for (const b of built(sc[1], sc[2].trim().split(/\s+/).filter(Boolean), (sc[3] ?? "").trim(), md, more)) {
        if (b.section !== undefined) { if (!ch) { ch = { title: book, sections: [] }; chapters.push(ch); } sec = { title: b.section, paragraphs: [] }; ch.sections.push(sec); }
        else if (b.say) para.push(b.say), flush();
      }
      continue;
    }
    if (/^\s*\{\{.*\}\}\s*$/.test(line) || /^:::/.test(line)) { flush(); continue; }   // the build's pictures and lists; a box's fence
    if (/^\s*\|/.test(line)) {                                                          // a table, a row at a time
      flush();
      const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((c) => plain(c));
      if (cells.every((c) => /^:?-*:?$/.test(c))) continue;                             // its rule
      const said = cells.filter(Boolean);
      if (said.length) para.push(said.length === 2 ? `${said[0]}: ${said[1]}` : said.join(" · ")), flush();
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) { flush(); para.push(line.replace(/^\s*[-*]\s+/, "• ")); continue; }
    para.push(line);
  }
  flush();
  return { title: book, release, chapters: chapters.filter((c) => c.sections.length) };
}

// the manual as published now, kept by its ETag; the copy kept when GitHub does not answer
const FRESH_MS = 10 * 60 * 1000;   // a device asks every half minute; GitHub is asked at most every ten
export async function fetchManualText(store: Store, f: typeof fetch = fetch, now = Date.now(), which: ManualBook = "player"): Promise<ManualText | { error: string }> {
  const B = BOOKS[which];
  let kept: { etag: string | null; text: ManualText; at?: number } | null = null;
  try { kept = JSON.parse(store.getSetting(B.kept) ?? "null"); } catch { /* none kept */ }
  if (kept?.at && now - kept.at < FRESH_MS) return kept.text;
  try {
    const needs = NEEDS[which] ?? [];                              // C-817: a book with files of its own is asked for whole, each time
    const r = await f(B.url, kept?.etag && !needs.length ? { headers: { "if-none-match": kept.etag } } : {});
    if (r.status === 304 && kept) { store.setSetting(B.kept, JSON.stringify({ ...kept, at: now })); return kept.text; }
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const more: ManualMore = {};
    for (const n of needs) {
      const x = await f(B.url.replace(/manual\.md$/, `${n}.json`));
      if (!x.ok) throw new Error(`GitHub answered ${x.status}`);
      more[n] = await x.json() as never;
    }
    const text = manualText(await r.text(), which === "player" ? P.latest ?? null : null, B.title, more);
    store.setSetting(B.kept, JSON.stringify({ etag: r.headers.get("etag"), text, at: now }));
    return text;
  } catch (e) {
    return kept?.text ?? { error: `the manual could not be fetched: ${(e as Error).message}` };   // DRAFT
  }
}
