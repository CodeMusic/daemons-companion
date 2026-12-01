// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-589 (the user, 2026-11-26: "I like the QR codes we embedded, can u spawn a new section with a list of the content
// share -- and a link to the files (if they have some); also make sure if there were naming exceptions ... that u have a
// graceful way"): CONTENT SHARES -- every QR code the game prints at the end of a page (DAEMONS T-315, T-402), each once,
// with where it goes. Read from what the companion already holds: each NOTEBOOK page's link (data/notebook.json) and the
// GUIDE's last entry (data/guide.json). A share's name is read from its address -- a track number dropped, a spelt-out
// S-T-A-R-R joined -- and when an address says nothing a name can be made of, the place it goes is said instead, never
// a blank or an error. The pages that carry it are named only once found in the save; the rest are counted, so the list
// gives nothing away. Every word DRAFT.
import notebookJson from "../../../data/notebook.json" with { type: "json" };
import guideJson from "../../../data/guide.json" with { type: "json" };
import { blocks, LAYOUT, type Layout } from "./reader.js";
import { flagReader } from "./profile.js";

export type ShareKind = "song" | "post" | "text" | "episode" | "link";
export interface Share {
  name: string;                 // read from the address, or the place it goes
  kind: ShareKind;
  where: string;                // the site: SoundCloud, Seeing Sharp, GitHub, Spotify, or the host
  url: string | null;           // null: an address the list could not read (shown, never opened)
  found: string[];              // the pages that carry it, found in the save
  unfound: number;              // and how many are not found yet
  book: "NOTEBOOK" | "GUIDE";
}

type NbPage = { title: string; flag: number; flag2: number; link?: string | null };
const NB = notebookJson as unknown as { pages: NbPage[] };
const G = guideJson as unknown as { flag: number; sections: { entries: { link?: string }[] }[] };

const SITES: [RegExp, string, ShareKind][] = [
  [/(^|\.)soundcloud\.com$/, "SoundCloud", "song"], [/(^|\.)spotify\.com$/, "Spotify", "episode"],
  [/(^|\.)wordpress\.com$/, "Seeing Sharp", "post"], [/(^|\.)github\.com$/, "GitHub", "text"],
];

/** A share's name and place from its address -- never throws, whatever the address. */
export function nameOf(url: string): { name: string; where: string; kind: ShareKind; ok: boolean } {
  let u: URL;
  try { u = new URL(url); } catch { return { name: "AN ADDRESS THE LIST CANNOT READ", where: "", kind: "link", ok: false }; }
  const host = u.hostname.replace(/^www\./, "");
  const [, where, kind] = SITES.find(([re]) => re.test(host)) ?? [null, host, "link" as ShareKind];
  const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
  let slug = "";
  try { slug = decodeURIComponent(last); } catch { slug = last; }
  slug = slug.replace(/\.(md|html?|pdf)$/i, "")
             .replace(/^\d{1,2}(-\d{2})?-/, "")                   // a track's number: 06-, 14-25- (a 1001 is a title's)
             .replace(/[^\p{L}\p{N}]+/gu, " ").trim();             // an emoji, a dash, a stray mark: a space
  if (kind === "episode" || !slug || /^[A-Za-z0-9]{16,}$/.test(slug)) slug = "";   // an id is not a name
  const words = slug.split(" ").filter(Boolean);
  const joined: string[] = [];
  const letter = (w?: string) => !!w && w.length === 1 && /\p{L}/u.test(w);
  words.forEach((w, i) => {                                        // S T A R R -> STARR: letters spelt out are one word
    if (letter(w) && letter(words[i - 1])) joined[joined.length - 1] += w;
    else joined.push(w);
  });
  const name = joined.join(" ").replace(/\b(part)(\d+)\b/gi, "$1 $2").toUpperCase();
  return { name: name || (kind === "episode" ? `AN EPISODE ON ${where.toUpperCase()}` : where.toUpperCase()), where, kind, ok: true };
}

/** Every share the game's pages carry, in the order the game first prints them; `flag` reads the save. */
export function sharesOf(flag: (f: number) => boolean): Share[] {
  const by = new Map<string, Share>();
  const add = (link: string, title: string | null, held: boolean, book: Share["book"]) => {
    let s = by.get(link);
    if (!s) {
      const n = nameOf(link);
      s = { name: n.name, kind: n.kind, where: n.where, url: n.ok ? link : null, found: [], unfound: 0, book };
      by.set(link, s);
    }
    if (held && title) { if (!s.found.includes(title)) s.found.push(title); } else s.unfound++;
  };
  for (const p of NB.pages) if (p.link) add(p.link, p.title, flag(p.flag) && (!p.flag2 || flag(p.flag2)), "NOTEBOOK");
  const guide = G.sections.at(-1)?.entries.at(-1)?.link;
  if (guide) add(guide, "THE GUIDE", flag(G.flag), "GUIDE");
  return [...by.values()];
}

/** The shares, read against a save. */
export function readShares(save: Uint8Array, l: Layout = LAYOUT): Share[] {
  const { sb1, sb2 } = blocks(save, l);
  return sharesOf(flagReader(sb1, sb2));
}
