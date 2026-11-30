// C-631: NOTES beside the journals -- your own notes and lists, written here, brought in from the phone, and kept in THE
// HOARD on the hub. C-629: the two TONGUES, words and emoji alone, in NOTES and the JOURNAL. C-622: PROGRESSION, the
// journey read as quests.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { route } from "../src/routes.js";
import { importNotes, keepNote, linesOf, noteFile, notesOf, removeNote, tickLine } from "../src/lifemanagement/notes.js";
import { emojiReading, hasEmoji, ideasOf, tidyEmoji, EMOJI_ROWS } from "../src/lifemanagement/tongues.js";
import { journalOf, keepEntry, newJournal } from "../src/lifemanagement/journal.js";
import { atLevel, levelOf, progression, rankOf } from "../src/lifemanagement/progression.js";

const T = new Date("2026-11-30T15:00:00Z");

describe("C-629: the two tongues", () => {
  it("reads an emoji entry as its ideas, the odd word among them", () => {
    expect(ideasOf("3️⃣🌧️  🏠😌\n🫂 tired")).toEqual(["3️⃣🌧️", "🏠😌", "🫂", "tired"]);
    expect(emojiReading("3️⃣🌧️ 🏠😌 🫂 tired")).toEqual({ ideas: 4, words: 1 });
    expect(tidyEmoji("  🌊   🔥\r\n\n\n\n🌱 ")).toBe("🌊 🔥\n\n🌱");
    expect(hasEmoji("🫠")).toBe(true);
    expect(hasEmoji("plain")).toBe(false);
    for (const row of EMOJI_ROWS) for (const e of row.emoji) expect(hasEmoji(e), `${row.name} ${e}`).toBe(true);
  });

  it("keeps a journal entry's tongue, and an edit that does not say it keeps it", () => {
    const s = new Store(":memory:", { now: () => T.getTime() });
    const j = newJournal(s, "This autumn", T);
    if (typeof j === "string") throw new Error(j);
    let v = keepEntry(s, { journal: j.id, title: "", body: "🌧️   🏠\n😌", tongue: "emoji" }, T);
    if (typeof v === "string") throw new Error(v);
    expect(v.entries[0]).toMatchObject({ body: "🌧️ 🏠\n😌", tongue: "emoji", reading: { ideas: 3, words: 0 } });
    v = keepEntry(s, { journal: j.id, id: v.entries[0].id, title: "rain", body: "🌧️ 🏠 home" }, T) as typeof v;
    expect(v.entries[0]).toMatchObject({ title: "rain", tongue: "emoji", reading: { ideas: 3, words: 1 } });
    v = keepEntry(s, { journal: j.id, body: "A walk by the water, a little 🌊" }, T) as typeof v;
    expect(v.entries[0]).toMatchObject({ tongue: "words", reading: null });
    expect(journalOf(s, j.id, T)!.entries.map((e) => e.tongue)).toEqual(["words", "emoji"]);
  });
});

describe("C-631: NOTES", () => {
  it("keeps notes and lists apart from the game's NOTEBOOK, a list's lines ticked until it is done", () => {
    const s = new Store(":memory:", { now: () => T.getTime() });
    expect(notesOf(s).notes).toEqual([]);
    expect(keepNote(s, { body: "  " })).toMatch(/something written/);
    const a = keepNote(s, { body: "Call about the boiler\nbefore Friday" }, T);
    if (typeof a === "string") throw new Error(a);
    expect(a.note).toMatchObject({ title: "", shown: "Call about the boiler", sort: "note", tongue: "words", from: "app", done: false });
    const list = keepNote(s, { title: "Shopping", sort: "list", body: "milk\n[x] bread\n- [ ] eggs\n\n" }, T);
    if (typeof list === "string") throw new Error(list);
    expect(list.note.lines).toEqual([{ text: "milk", done: false }, { text: "bread", done: true }, { text: "eggs", done: false }]);
    expect(list.note.body).toBe("[ ] milk\n[x] bread\n[ ] eggs");
    let t = tickLine(s, list.note.id, 0, T); if (typeof t === "string") throw new Error(t);
    t = tickLine(s, list.note.id, 2, T) as typeof t;
    expect(t.note).toMatchObject({ done: true });                                         // every line ticked: the list is done
    t = tickLine(s, list.note.id, 1, T) as typeof t;
    expect(t.note.done).toBe(false);
    expect(tickLine(s, a.note.id, 0, T)).toBe("no such line");                         // a note has no lines to tick
    const pin = keepNote(s, { id: a.note.id, pinned: true }, T);
    if (typeof pin === "string") throw new Error(pin);
    expect(pin.notes[0].id).toBe(a.note.id);                                             // pinned first
    expect(pin.note.edited).toBeNull();                                                   // pinning is not an edit
    const feel = keepNote(s, { body: "🌧️   🏠😌", tongue: "emoji" }, T);
    if (typeof feel === "string") throw new Error(feel);
    expect(feel.note).toMatchObject({ body: "🌧️ 🏠😌", tongue: "emoji", reading: { ideas: 2, words: 0 } });
    expect(removeNote(s, a.note.id)).toMatchObject({ note: null });
    expect(notesOf(s).notes.map((n) => n.id)).not.toContain(a.note.id);
    expect(linesOf("[X] done\n   \nopen")).toEqual([{ text: "done", done: true }, { text: "open", done: false }]);
  });

  it("brings notes in from the phone, a boxed file as a list, and writes each as a file", () => {
    const s = new Store(":memory:", { now: () => T.getTime() });
    expect(importNotes(s, { notes: [{ text: " " }] })).toMatch(/nothing came in/);
    const r = importNotes(s, { notes: [{ name: "Packing.md", text: "- [ ] socks\n- [x] charger" }, { name: "idea.txt", text: "a garden by the door" }] }, T);
    if (typeof r === "string") throw new Error(r);
    expect(r.made).toBe(2);
    const [pack, idea] = ["Packing", "idea"].map((t) => r.notes.find((n) => n.title === t)!);
    expect(pack).toMatchObject({ sort: "list", from: "phone", lines: [{ text: "socks", done: false }, { text: "charger", done: true }] });
    expect(idea).toMatchObject({ sort: "note", from: "phone", body: "a garden by the door" });
    expect(noteFile(pack)).toEqual({ name: "Packing.md", text: "# Packing\n\n- [ ] socks\n- [x] charger\n" });
    expect(noteFile({ ...idea, title: "", shown: "a/b: c?" }).name).toBe("a b c.md");
  });

  it("answers the same on a phone alone (routes.ts)", () => {
    const s = new Store(":memory:", { now: () => T.getTime() });
    const host = { name: "test" } as any;
    const made = route(host, s, { method: "POST", path: "/api/notes", deviceId: "", query: {}, body: { body: "hello" } });
    expect(made.status).toBe(201);
    const id = (made.body as any).note.id;
    expect(route(host, s, { method: "POST", path: "/api/notes/remove", deviceId: "", query: {}, body: { id: 999 } }).status).toBe(404);
    expect((route(host, s, { method: "GET", path: "/api/notes", deviceId: "", query: {}, body: {} }).body as any).notes[0].id).toBe(id);
    expect(route(host, s, { method: "GET", path: "/api/progression", deviceId: "", query: {}, body: {} }).status).toBe(200);
  });
});

describe("C-631: a note kept in THE HOARD, on the hub", () => {
  const tmp = mkdtempSync(join(tmpdir(), "notes-hoard-"));
  const store = new Store(":memory:");
  const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
  const A = "phone-a-key-0123456789abcdef";
  let hub = "";
  beforeAll(async () => {
    store.addPhone(A, "Ada's phone");
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => { server.close(); rmSync(tmp, { recursive: true, force: true }); });
  const post = async (p: string, b: unknown) => {
    const r = await fetch(hub + p, { method: "POST", headers: { authorization: `Bearer ${A}`, "content-type": "application/json" }, body: JSON.stringify(b) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const files = async () => (await (await fetch(`${hub}/api/hoard/files`, { headers: { authorization: `Bearer ${A}` } })).json()) as any;

  it("says when THE HOARD has no room, and keeps the note anyway", async () => {
    const r = await post("/api/notes", { title: "Shopping", sort: "list", body: "milk", inHoard: true });
    expect(r.status).toBe(201);
    expect(r.body.note).toMatchObject({ title: "Shopping", inHoard: true, hoardFile: null });
    expect(r.body.hoard).toMatch(/no room/);
  });
  it("writes it there once there is room, again only when it changes, the old copy let go", async () => {
    expect((await post("/api/engine/hoard/offer", { dir: tmp, gb: 0.01, kind: "extend" })).status).toBe(200);
    const id = (await post("/api/notes", { title: "A thought", body: "kept here only" })).body.note.id;
    const r = await post("/api/notes/tick", { id: 1, line: 0 });                         // any change writes what waits
    expect(r.body.hoard).toBeUndefined();
    const first = r.body.notes.find((n: any) => n.title === "Shopping").hoardFile;
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(r.body.notes.find((n: any) => n.id === id).hoardFile).toBeNull();               // not asked to be kept there
    const listed = await files();
    const mine = (listed.files ?? listed).filter((f: any) => f.name === "Shopping.md");
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ owner: expect.any(String), mime: "text/markdown", share: "me" });
    const same = await post("/api/notes", { id: 2, body: "kept here only" });
    expect(same.body.notes.find((n: any) => n.title === "Shopping").hoardFile).toBe(first);   // nothing of it changed
    const again = await post("/api/notes/tick", { id: 1, line: 0 });
    const second = again.body.note.hoardFile;
    expect(second).not.toBe(first);
    const now = await files();
    expect((now.files ?? now).filter((f: any) => f.name === "Shopping.md").map((f: any) => f.id)).toEqual([second]);
  });
});

describe("C-622: PROGRESSION", () => {
  it("levels by ARETE, quick at first, then steadier", () => {
    expect([1, 2, 3, 4].map(atLevel)).toEqual([0, 10, 30, 60]);
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 10 });
    expect(levelOf(35)).toEqual({ level: 3, into: 5, need: 30 });
    expect(rankOf(1)).toBe("WANDERER");
    expect(rankOf(99)).toBe("SAGE");
  });

  it("reads goals as main quests and every other space as a side quest, with a log of what was finished", () => {
    let now = T.getTime();
    const s = new Store(":memory:", { now: () => now });
    let p = progression(s, new Date(now));
    expect(p).toMatchObject({ level: 1, xp: 0, streak: 0, main: [], log: [] });
    const g = s.addGoal("Plant a garden", { subitems: [{ title: "Start", steps: ["Buy soil", "Dig the bed"] }, { title: "Grow", steps: ["Sow"] }] });
    s.completeStep(g.subitems[0].steps[0].id);
    now += 60_000;
    s.completeStep(g.subitems[0].steps[1].id);
    // a side quest: a journal, an entry written in it
    const j = newJournal(s, "Notes to self", new Date(now));
    if (typeof j === "string") throw new Error(j);
    keepEntry(s, { journal: j.id, body: "🌱 ➡️ 🌳" , tongue: "emoji" }, new Date(now));
    p = progression(s, new Date(now));
    expect(p.main).toHaveLength(1);
    expect(p.main[0]).toMatchObject({ title: "Plant a garden", state: "current", done: 2, of: 3,
                                      chapters: [{ title: "Start", done: 2, of: 2, finished: true }, { title: "Grow", done: 0, of: 1, finished: false }] });
    expect(p.counts).toMatchObject({ mainOpen: 1, mainDone: 0, steps: 2 });
    expect(Date.parse(p.main[0].begun)).toBeGreaterThan(T.getTime() - 86400000);           // a real date, not an hlc misread
    expect(p.log.every((l) => l.points > 0)).toBe(true);
    expect(p.xp).toBeGreaterThan(0);
    expect(p.streak).toBe(1);
    expect(p.log[0]).toMatchObject({ main: false, quest: "Notes to self" });                // the latest first
    expect(p.log.find((l) => l.title === "Dig the bed")).toMatchObject({ main: true, quest: "Plant a garden" });
    expect(p.side.map((x) => x.form)).not.toContain("life");
    expect(p.side.map((x) => x.form)).not.toContain("journals");
    expect(p.side.find((x) => x.title === "Notes to self")).toMatchObject({ form: "journal", done: 1, of: 1 });
    expect(p.side.find((x) => x.title === "Notes to self")!.arete).toBeGreaterThan(0);
  });
});
