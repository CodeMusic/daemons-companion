// C-233 on the devices (the user, 2026-10-29: "I want to make sure all 3 books and user manual ,etc are all on the tab5"):
// THE PLAYER'S MANUAL as words a device can read -- the app shows DAEMONS' PDF, which a Tab5 cannot draw. Its source,
// DAEMONS docs/manual/manual.md as published now, read into chapters (a # heading), each of sections (a ##), each of
// paragraphs: the formatting taken out, a table read row by row ("you knew: here it is"), and the build's own pieces
// (screens, the patch list) left out -- they are pictures and tables the PDF prints. Kept by its ETag, so a device asking
// again costs one HEAD. No node: imports.
import type { Store } from "../shared/store.js";
import patchesJson from "../../data/patches.json" with { type: "json" };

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
} as const;
export type ManualBook = "player" | "textbook" | keyof typeof OTHERS;
const BOOKS: Record<ManualBook, { url: string; title: string; kept: string }> = {
  player: { url: MANUAL_MD, title: "THE PLAYER'S MANUAL", kept: "manual.text" },
  textbook: { url: TEXTBOOK_MD, title: "PRINCIPLES OF MIND", kept: "manual.text.textbook" },   // DRAFT (C-276's name)
  ...Object.fromEntries(Object.entries(OTHERS).map(([k, [folder, title]]) => [k, { url: md(folder), title, kept: `manual.text.${k}` }])),
} as Record<ManualBook, { url: string; title: string; kept: string }>;
/** The book a request names (?book=), or the PLAYER'S MANUAL. */
export const manualBookOf = (b: string | null): ManualBook => (b && b in BOOKS ? (b as ManualBook) : "player");
export type ManualSection = { title: string; paragraphs: string[] };
export type ManualChapter = { title: string; sections: ManualSection[] };
export interface ManualText { title: string; release: string | null; chapters: ManualChapter[] }

const P = patchesJson as unknown as { latest?: string; releases?: { version: string; bible?: string }[] };
const plain = (s: string) => s
  .replace(/\s*\{[#.][^}]*\}\s*$/, "")                         // a heading's {#id .class}
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")                        // a picture
  .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")                     // a link: its words
  .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1$2").replace(/`([^`]+)`/g, "$1")
  .replace(/\s+/g, " ").trim();

export function manualText(md: string, release = P.latest ?? null, book = BOOKS.player.title): ManualText {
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
    const r = await f(B.url, kept?.etag ? { headers: { "if-none-match": kept.etag } } : {});
    if (r.status === 304 && kept) { store.setSetting(B.kept, JSON.stringify({ ...kept, at: now })); return kept.text; }
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const text = manualText(await r.text(), which === "player" ? P.latest ?? null : null, B.title);
    store.setSetting(B.kept, JSON.stringify({ etag: r.headers.get("etag"), text, at: now }));
    return text;
  } catch (e) {
    return kept?.text ?? { error: `the manual could not be fetched: ${(e as Error).message}` };   // DRAFT
  }
}
