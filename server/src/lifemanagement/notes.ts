// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-631 (the user, 2026-11-29: "you should also have a notes section along with your journals... they can be brought in
// [from] your device or synced with the server... all part of journey"; by multiple choice: a clear separation between
// the game's notes and your own notes, lists, shopping and the like; written in the app, imported from the phone, and kept
// as files in THE HOARD): NOTES, on JOURNEY beside the JOURNAL.
//
// A NOTE is your own -- never the game's NOTEBOOK, which is the daemon's world and stays in LIBRARY. It is a NOTE (words)
// or a LIST (lines to tick: shopping, packing, things to do), written in either TONGUE (tongues.ts, C-629: words, or
// emoji alone). Notes live in a PRAXIS space of their own, reach HOME, so they sync between the hub and every paired
// phone as the journals do. One brought in from the phone (a text or a file) is marked so. On the hub, a note may also be
// KEPT IN THE HOARD: a text file there, owned by whoever wrote it, rewritten each time the note changes (api.ts does that,
// the hub's own; this file only remembers which file is the note's). Notes earn no ARETE: they are a place to put
// things down, not a practice. Every word the app shows is DRAFT.
import type { Store } from "../shared/store.js";
import type { Form, Item } from "@daemons/praxis";
import { ensureSpace } from "./practice.js";
import { cleanTongue, emojiReading, tidyEmoji, type Tongue } from "./tongues.js";

const TEXT = { type: "text" as const }, LONG = { type: "long" as const };
export const NOTES: Form = {
  name: "notes", version: 1,
  kinds: {
    note: { title: "Note", prefix: "NOTE", states: [{ name: "kept", phase: "open" }, { name: "done", phase: "done" }],
            fields: { body: LONG, sort: TEXT, tongue: TEXT, from: TEXT, at: TEXT, edited: TEXT, inHoard: TEXT, hoardFile: TEXT, pinned: TEXT } },
  },
  views: [{ name: "list" }],
};

export const SORTS = ["note", "list"] as const;
export type Sort = (typeof SORTS)[number];
export const MOST = { title: 80, body: 20000, lines: 300, imported: 50 };
export type Line = { text: string; done: boolean };
export type NoteView = { id: number; title: string; shown: string; body: string; sort: Sort; tongue: Tongue; from: "app" | "phone";
                         at: string; edited: string | null; done: boolean; pinned: boolean; inHoard: boolean; hoardFile: string | null;
                         lines: Line[]; reading: { ideas: number; words: number } | null };

const SPACES = new WeakMap<Store, string>();
function space(store: Store): string {
  const had = SPACES.get(store);
  if (had) return had;
  const s = ensureSpace(store.life.px, NOTES, { title: "Notes", prefix: "NOTES" });
  SPACES.set(store, s);
  return s;
}
const str = (v: unknown): string => (v == null ? "" : typeof v === "object" && typeof (v as { text?: unknown }).text === "string" ? (v as { text: string }).text : String(v));
const clean = (v: unknown, most: number) => str(v).replace(/\s+/g, " ").trim().slice(0, most);
const block = (v: unknown, most: number) => str(v).replace(/\r\n?/g, "\n").replace(/\n{4,}/g, "\n\n\n").replace(/^\n+|\s+$/g, "").slice(0, most);
const sortOf = (v: unknown): Sort => (v === "list" ? "list" : "note");
const noteOf = (store: Store, id: number) => { const it = store.life.px.numbered(space(store), id, "note"); return it && !it.archived ? it : null; };

// ---- a list's lines: "[ ] milk" and "[x] bread"; a line written without a box is not yet ticked ------------------------
const BOX = /^\s*(?:[-*]\s*)?\[( |x|X)\]\s?/;
export function linesOf(body: string): Line[] {
  return body.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim()).slice(0, MOST.lines)
    .map((l) => { const m = BOX.exec(l); return { text: (m ? l.slice(m[0].length) : l).trim(), done: !!m && m[1] !== " " }; })
    .filter((l) => l.text);
}
export const listBody = (lines: Line[]): string => lines.map((l) => `[${l.done ? "x" : " "}] ${l.text}`).join("\n");

function view(it: Item): NoteView {
  const f = it.fields, body = str(f.body), sort = sortOf(f.sort), tongue = cleanTongue(f.tongue);
  const lines = sort === "list" ? linesOf(body) : [];
  const first = (sort === "list" ? lines[0]?.text : body.split("\n").find((l) => l.trim())) ?? "";
  const title = it.title === "-" ? "" : it.title;
  return { id: it.number as number, title, shown: title || first.trim().slice(0, 60) || (sort === "list" ? "A list" : "A note"),   // DRAFT
           body, sort, tongue, from: str(f.from) === "phone" ? "phone" : "app", at: str(f.at), edited: str(f.edited) || null,
           done: it.phase === "done", pinned: str(f.pinned) === "1", inHoard: str(f.inHoard) === "1", hoardFile: str(f.hoardFile) || null,
           lines, reading: tongue === "emoji" ? emojiReading(body) : null };
}

/** every note: the pinned first, then the latest written or changed */
export function notesOf(store: Store): { notes: NoteView[]; limits: typeof MOST } {
  const last = (n: NoteView) => n.edited ?? n.at;
  const notes = store.life.px.items(space(store), { kind: "note", archived: false }).map(view)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(a.done) - Number(b.done) || last(b).localeCompare(last(a)));
  return { notes, limits: MOST };
}
export function noteView(store: Store, id: number): NoteView | null { const it = noteOf(store, id); return it ? view(it) : null; }

/** a new note, or (with id) one changed: {title, body, sort, tongue, pinned, inHoard}; a field not sent is left as it was */
export function keepNote(store: Store, b: any, now = new Date(store.now())): { notes: NoteView[]; note: NoteView } | string {
  const px = store.life.px, s = space(store);
  const tidy = (body: string, tongue: Tongue, sort: Sort) => {
    const t = tongue === "emoji" && sort === "note" ? tidyEmoji(body) : body;
    return sort === "list" ? listBody(linesOf(t)) : t;
  };
  if (b?.id != null) {
    const it = noteOf(store, Number(b.id));
    if (!it) return "no such note";                                                         // DRAFT
    const was = view(it), sort = b.sort !== undefined ? sortOf(b.sort) : was.sort, tongue = b.tongue !== undefined ? cleanTongue(b.tongue) : was.tongue;
    const body = tidy(b.body !== undefined ? block(b.body, MOST.body) : was.body, tongue, sort);
    const title = b.title !== undefined ? clean(b.title, MOST.title) : was.title;
    if (!body && !title) return "a note needs something written";                          // DRAFT
    const next: Record<string, string> = { body, sort, tongue };
    if (b.pinned !== undefined) next.pinned = b.pinned ? "1" : "";
    if (b.inHoard !== undefined) next.inHoard = b.inHoard ? "1" : "";
    px.transaction(() => {
      if ((title || "-") !== it.title) px.set(it.id, "title", title || "-");
      let changed = (title || "-") !== it.title;
      for (const [f, v] of Object.entries(next)) if (str(it.fields[f]) !== v) { px.set(it.id, f, v); changed ||= f === "body" || f === "sort" || f === "tongue"; }
      if (changed) px.set(it.id, "edited", now.toISOString());
    });
    return { notes: notesOf(store).notes, note: noteView(store, Number(b.id))! };
  }
  const sort = sortOf(b?.sort), tongue = cleanTongue(b?.tongue), body = tidy(block(b?.body, MOST.body), tongue, sort), title = clean(b?.title, MOST.title);
  if (!body && !title) return "a note needs something written";                            // DRAFT
  const id = px.make(s, "note", { title: title || "-", body, sort, tongue, from: b?.from === "phone" ? "phone" : "app", at: now.toISOString(),
                                  edited: "", inHoard: b?.inHoard ? "1" : "", hoardFile: "", pinned: b?.pinned ? "1" : "" });
  return { notes: notesOf(store).notes, note: view(px.item(id)!) };
}

/** a list's line ticked or unticked; the list is DONE when every line is ticked, and open again when one is not */
export function tickLine(store: Store, id: number, line: number, now = new Date(store.now())) {
  const it = noteOf(store, id);
  if (!it) return "no such note";                                                           // DRAFT
  const v = view(it);
  if (v.sort !== "list" || !v.lines[line]) return "no such line";                           // DRAFT
  const lines = v.lines.map((l, i) => (i === line ? { ...l, done: !l.done } : l));
  const all = lines.every((l) => l.done), px = store.life.px;
  px.transaction(() => {
    px.set(it.id, "body", listBody(lines)); px.set(it.id, "edited", now.toISOString());
    if (all !== (it.phase === "done")) px.state(it.id, all ? "done" : "kept");
  });
  return { notes: notesOf(store).notes, note: noteView(store, id)! };
}

/** a note let go: archived, the log keeps it (its copy in THE HOARD stays there, the owner's to remove) */
export function removeNote(store: Store, id: number) {
  const it = noteOf(store, id);
  if (!it) return "no such note";                                                           // DRAFT
  store.life.px.archive(it.id);
  return { notes: notesOf(store).notes, note: null };
}

/** brought in from the phone: {notes: [{name?, text, tongue?}]} -- a shared text or a picked file, each one note; a file
 *  whose lines are mostly "- [ ]" boxes comes in as a list */
export function importNotes(store: Store, b: any, now = new Date(store.now())) {
  const given: unknown[] = Array.isArray(b?.notes) ? b.notes.slice(0, MOST.imported) : [];
  let made = 0;
  for (const n of given) {
    const o = (n ?? {}) as Record<string, unknown>, text = block(o.text, MOST.body);
    if (!text) continue;
    const name = clean(str(o.name).replace(/\.(txt|md|markdown|text)$/i, ""), MOST.title);
    const lines = text.split("\n").filter((l) => l.trim()), boxed = lines.filter((l) => BOX.test(l)).length;
    const r = keepNote(store, { title: name, body: text, sort: lines.length && boxed * 2 >= lines.length ? "list" : "note",
                                tongue: o.tongue, from: "phone", inHoard: !!b?.inHoard }, now);
    if (typeof r !== "string") made++;
  }
  if (!made) return "nothing came in: a note needs some text";                              // DRAFT
  return { notes: notesOf(store).notes, made };
}

/** api.ts, the hub's: the note's file in THE HOARD, once written there */
export function setHoardFile(store: Store, id: number, file: string | null) {
  const it = noteOf(store, id);
  if (it && str(it.fields.hoardFile) !== (file ?? "")) store.life.px.set(it.id, "hoardFile", file ?? "");
}
/** a note as a text file: its title as a heading, then its words (a list's boxes as Markdown's) */
export function noteFile(n: NoteView): { name: string; text: string } {
  const safe = n.shown.replace(/[\\/:*?"<>|\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || `note ${n.id}`;
  const body = n.sort === "list" ? n.lines.map((l) => `- [${l.done ? "x" : " "}] ${l.text}`).join("\n") : n.body;
  return { name: `${safe}.md`, text: `${n.title ? `# ${n.title}\n\n` : ""}${body}\n` };
}
