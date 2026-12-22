// C-277, C-753: a book's recording on this device -- where DAEMONS publishes it, fetched once and kept (or streamed, on the
// site), opened with its book's key where it is sealed, and where it was left. shared/ui/bookAudio.tsx plays it, and says
// how the recordings came to be.
import { Directory, File, Paths } from "expo-file-system";
import { ON_PHONE } from "./net";
import { unseal } from "../state/sealed";

export type Recorded = "guide" | "subtle" | "hermetic" | "eudaimon" | "unity" | "textbook"
  | "quick" | "manual" | "companion" | "social" | "tiiny" | "word" | "origin" | "watch" | "glass" | "cardputer" | "kodedot" | "site"
  | "embodied" | "lore" | "daemicom" | "familiars" | "talismans" | "shadow" | "streambook" | "sung";
export const AUDIO = "https://raw.githubusercontent.com/CodeMusic/DAEMONS/main/docs/books/audio/";
export const BOOKS: Record<Recorded, { file: string; title: string; reads: string; sealed?: boolean }> = {
  guide:    { file: "guide", title: "The Programmer's Guide to the Human Mind", reads: "Read aloud in reason's voice, even and unhurried." },   // DRAFT
  subtle:   { file: "the-subtle-layer", title: "The Subtle Layer", reads: "Read aloud in instinct's voice, warm and full." },                 // DRAFT
  hermetic: { file: "the-vault-audio", title: "The Hermetic Layer", reads: "Read aloud low and close, as the night would.", sealed: true },  // DRAFT
  eudaimon: { file: "the-vault-audio-2", title: "The Eudaimon Layer", reads: "Read aloud lighter and slower, as the dawn would.", sealed: true },  // DRAFT
  unity:    { file: "the-vault-audio-3", title: "The Unity Book", reads: "Read aloud in one voice, leaned neither way.", sealed: true },  // DRAFT
  textbook: { file: "principles-of-mind", title: "Principles of Mind", reads: "Read aloud by a professor, grave and warm." },             // DRAFT
  // T-543: each picked by the user from three samples, 2026-11-10
  quick:     { file: "quick-start", title: "Quick Start", reads: "Read aloud slowly and kindly, with time between." },                     // DRAFT
  manual:    { file: "the-players-manual", title: "The Player's Manual", reads: "Read aloud like the voice on the box, clear and keen." },   // DRAFT
  companion: { file: "the-companion", title: "The Companion", reads: "Read aloud as a friend would, warm and encouraging." },               // DRAFT
  social:    { file: "playing-together", title: "Playing Together", reads: "Read aloud by two voices speaking as one." },                  // DRAFT
  tiiny:     { file: "a-bigger-mind", title: "A Bigger Mind", reads: "Read aloud calm and exact, a little like a machine." },             // DRAFT
  word:      { file: "the-old-word", title: "The Old Word", reads: "Read aloud by an elder, slowly, as an old story is." },                // DRAFT
  // C-326: picked by the user from three samples, 2026-11-11 ("A: pocket")
  watch:     { file: "the-watch", title: "The Watch", reads: "Read aloud bright and close, like something you carry." },               // DRAFT
  // C-262: picked by the user from three samples, 2026-11-12 ("A: near"); recorded at DAEMONS 6e54552c
  glass:     { file: "the-glasses", title: "The Glasses", reads: "Read aloud soft and close, a voice in your ear." },               // DRAFT
  // C-393: picked by the user from three samples, 2026-11-16 ("A: tinkerer")
  cardputer: { file: "the-cardputers", title: "The Cardputers", reads: "Read aloud bright and quick, like someone showing you a gadget they love." },   // DRAFT
  // C-442: picked by the user from three samples, 2026-11-21 ("A: lodestone")
  kodedot:   { file: "the-kode-dot", title: "The Kode Dot", reads: "Read aloud low and steady, with a pull to it, like a lodestone." },   // DRAFT
  site:      { file: "the-site", title: "The Site", reads: "Read aloud bright and brisk, like a clerk who knows where every ticket is." },   // DRAFT
  // DAEMONS T-634: the DESIGNS shelf's book, picked by the user from three samples, 2026-11-24 ("A: workshop")
  embodied:  { file: "embodied", title: "Embodied", reads: "Read aloud plain and warm, like someone at a bench building the thing they describe." },   // DRAFT
  // DAEMONS T-622 to T-625: the DAEMICOM's four, each picked by the user from three samples, 2026-12-07
  lore:      { file: "the-lore-of-the-daemicom", title: "The Lore of the Daemicom", reads: "Read aloud by the fire, soft and unhurried." },   // DRAFT
  daemicom:  { file: "the-daemicom-user-manual", title: "The Daemicom User Manual", reads: "Read aloud dry and sensible, as a badger would." },   // DRAFT
  familiars: { file: "the-book-of-familiars", title: "The Book of Familiars", reads: "Read aloud close and low, by lamplight." },   // DRAFT
  talismans: { file: "the-book-of-talismans", title: "The Book of Talismans", reads: "Read aloud with every word placed, as a quill would." },   // DRAFT
  // C-474 (DAEMONS T-606): the book of shadows, in the Sorcerer's voice
  shadow:    { file: "the-spell-left-running", title: "The Spell Left Running", reads: "Read aloud by the Sorcerer, low and slow, as a spell is said." },   // DRAFT
  // the STREAM's textbook and the book of every daemon's song, each picked by the user from three samples, 2026-12-20
  streambook: { file: "the-stream", title: "The Stream", reads: "Read aloud by a tutor, steady, as a lesson is given." },   // DRAFT
  sung:      { file: "sung-into-being", title: "Sung into Being", reads: "Read aloud by the keeper of the songs, and every daemon sings its own verse." },   // DRAFT
  // DAEMONS T-533: the whole book, sealed; its key is on its last page
  origin:    { file: "the-origin-audio", title: "The Origin of a Daemon", reads: "Read aloud in its teller's own voice, the whole before it branched.", sealed: true },  // DRAFT
};
export type Chapter = { kind: "section" | "entry"; title: string; start: number; end: number };
export type Marks = { duration: number; chapters: Chapter[]; sources?: string };   // sources: which reading (bookaudio.py)
export type Heard = Marks & { uri: string; kept: boolean };

const audioDir = () => new Directory(Paths.document, "audio");
const mp3File = (w: Recorded) => new File(audioDir(), `${BOOKS[w].title}.mp3`);
const marksFile = (w: Recorded) => new File(audioDir(), `${BOOKS[w].file}.json`);
const whereFile = () => new File(audioDir(), "where.json");
function put(f: File, bytes: Uint8Array | string) {
  if (!audioDir().exists) audioDir().create();
  if (!f.exists) f.create();
  f.write(bytes);
}
const shown: Partial<Record<Recorded, Heard>> = {};                 // the site's, for as long as the page is open
let where: Partial<Record<Recorded, number>> | null = null;          // where each was left, in seconds
export function leftAt(): Partial<Record<Recorded, number>> {
  if (where) return where;
  try { where = ON_PHONE && whereFile().exists ? JSON.parse(whereFile().textSync()) : {}; } catch { where = {}; }
  return where!;
}
export function leave(w: Recorded, at: number) {
  leftAt()[w] = Math.floor(at);
  if (ON_PHONE) try { put(whereFile(), JSON.stringify(where)); } catch { /* it is only a bookmark */ }
}

// the one this device keeps (always null on the site, where it lasts as long as the page)
export function kept(w: Recorded): Heard | null {
  if (!ON_PHONE) return shown[w] ?? null;
  if (!mp3File(w).exists || !marksFile(w).exists) return null;
  try { return { ...(JSON.parse(marksFile(w).textSync()) as Marks), uri: mp3File(w).uri, kept: true }; } catch { return null; }
}

export async function fetched(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`DAEMONS did not give it (${r.status}). Try again in a while.`);   // DRAFT
  return new Uint8Array(await r.arrayBuffer());
}

// a book as it can be heard: kept, else fetched once (the phone) or streamed (the site) from DAEMONS -- or, sealed,
// opened here. The phone keeps every one first: GitHub sends a large MP3 as application/octet-stream, nosniff, which a
// phone's player need not stream, and a kept one plays with no signal and is the one SHARE hands on.
export async function heard(w: Recorded, key: string | null, say: (what: string) => void = () => {}, fresh = false): Promise<Heard> {
  const had = kept(w);
  if (had && !fresh) return had;
  const B = BOOKS[w];
  if (B.sealed) {
    if (!key) throw new Error("The book names no reader, so its recording will not open.");   // DRAFT
    const files = await unseal(await fetched(`${AUDIO}${B.file}.zip`), key, () => new Promise((go) => setTimeout(go, 0)));
    if (!files["sealed.mp3"] || !files["sealed.chapters.json"]) throw new Error("The sealed recording is not all there.");   // DRAFT
    const m: Marks = JSON.parse(new TextDecoder().decode(files["sealed.chapters.json"]));
    const marks = { duration: m.duration, chapters: m.chapters, sources: m.sources };
    if (ON_PHONE) {
      if (marksFile(w).exists) marksFile(w).delete();   // the marks go last, so a write cut short is fetched again
      put(mp3File(w), files["sealed.mp3"]);
      put(marksFile(w), JSON.stringify(marks));
      return { ...marks, uri: mp3File(w).uri, kept: true };
    }
    return (shown[w] = { ...marks, uri: URL.createObjectURL(new Blob([files["sealed.mp3"] as BlobPart], { type: "audio/mpeg" })), kept: false });
  }
  const m: Marks = JSON.parse(new TextDecoder().decode(await fetched(`${AUDIO}${B.file}.chapters.json`)));
  const marks = { duration: m.duration, chapters: m.chapters, sources: m.sources };
  if (!ON_PHONE) return (shown[w] = { ...marks, uri: `${AUDIO}${B.file}.mp3`, kept: false });
  if (!audioDir().exists) audioDir().create();
  const part = new File(audioDir(), `${B.file}.part`);   // the kept one is replaced only by a whole one
  await File.downloadFileAsync(`${AUDIO}${B.file}.mp3`, part, { idempotent: true, onProgress: ({ bytesWritten, totalBytes }) => {
    if (totalBytes > 0) say(`Fetching it from DAEMONS… ${Math.round((100 * bytesWritten) / totalBytes)}%`);   // DRAFT
  } });
  if (marksFile(w).exists) marksFile(w).delete();
  await part.move(mp3File(w), { overwrite: true });
  put(marksFile(w), JSON.stringify(marks));   // last, so a fetch cut short is fetched again
  return { ...marks, uri: mp3File(w).uri, kept: true };
}

// The reading DAEMONS has published now (bookaudio.py's sources hash), or null when it cannot be asked: an open book's
// from its chapters, a sealed one's from the comment at its zip's end -- its last bytes only, so nothing sealed is
// fetched to ask (GitHub refuses a range counted from the end, so its size first). On the phone, where a book is kept.
export async function published(w: Recorded): Promise<string | null> {
  const B = BOOKS[w];
  try {
    if (!B.sealed) return JSON.parse(new TextDecoder().decode(await fetched(`${AUDIO}${B.file}.chapters.json`))).sources ?? null;
    const url = `${AUDIO}${B.file}.zip`;
    const size = Number((await fetch(url, { method: "HEAD" })).headers.get("content-length"));
    if (!size) return null;
    const tail = new Uint8Array(await (await fetch(url, { headers: { range: `bytes=${Math.max(0, size - 512)}-` } })).arrayBuffer());
    return /sources (\w+)/.exec(String.fromCharCode(...tail))?.[1] ?? null;
  } catch { return null; }
}
