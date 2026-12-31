// C-233 on the devices: THE PLAYER'S MANUAL as chapters of plain words, from DAEMONS' manual.md
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fetchManualText, manualBookOf, manualText } from "../src/library/manual.js";
import { Store } from "../src/shared/db.js";

const MD = `# Welcome to DAEMONS {#welcome .t-CONTEXT}

DAEMONS is a total conversion of *FireRed*. You keep an **INDEX**,
and [bind](https://x) daemons.

{{screens hello crystal | The opening.}}

## A few words {#words}

::: two
| you knew | here it is |
|---|---|
| Pokédex | **THE INDEX** |
:::

- one
- two

# About this manual {#colophon}

This manual describes **{{release}}**, built against the design bible **{{bible}}** ({{date}}).
`;

describe("THE PLAYER'S MANUAL, as words (C-233)", () => {
  it("reads chapters and sections, the formatting and the build's pictures taken out, a table row by row", () => {
    const m = manualText(MD, "11.331.1");
    expect(m.chapters.map((c) => c.title)).toEqual(["Welcome to DAEMONS", "About this manual"]);
    expect(m.chapters[0].sections[0].paragraphs).toEqual(["DAEMONS is a total conversion of FireRed. You keep an INDEX, and bind daemons."]);
    expect(m.chapters[0].sections[1]).toEqual({ title: "A few words", paragraphs: ["you knew: here it is", "Pokédex: THE INDEX", "• one", "• two"] });
    expect(m.chapters[1].sections[0].paragraphs[0]).toBe("This manual describes v11.331.1, built against the design bible v11.331.");
  });

  it("is kept by its ETag, and the kept copy answers when GitHub does not", async () => {
    const store = new Store(":memory:");
    let asked = 0;
    const ok = (async (_u: string, init: any) => { asked++; return init?.headers?.["if-none-match"] === "e1"
      ? { status: 304, ok: false, headers: new Headers(), text: async () => "" }
      : { status: 200, ok: true, headers: new Headers({ etag: "e1" }), text: async () => MD }; }) as unknown as typeof fetch;
    const t = 1_000_000, later = t + 11 * 60_000;
    const first = await fetchManualText(store, ok, t);
    expect("chapters" in first && first.chapters.length).toBe(2);
    expect(await fetchManualText(store, ok, t + 60_000)).toEqual(first);
    expect(asked).toBe(1);                                         // within ten minutes, GitHub is not asked
    expect(await fetchManualText(store, ok, later)).toEqual(first);
    expect(asked).toBe(2);                                         // then asked, and it had not changed
    expect(await fetchManualText(store, (async () => { throw new Error("offline"); }) as unknown as typeof fetch, later + 11 * 60_000)).toEqual(first);
  });

  it("reads DAEMONS' own manual, when it is beside this repo", () => {
    const at = `${process.env.HOME}/Projects/DAEMONS/docs/manual/manual.md`;
    if (!existsSync(at)) return;
    const m = manualText(readFileSync(at, "utf8"));
    expect(m.chapters.length).toBeGreaterThan(5);
    const all = JSON.stringify(m);
    expect(all).not.toMatch(/\{\{|\{#|:::|\*\*/);
  });

  // C-581: PRINCIPLES OF MIND, the TEXTBOOK, for the Tab5's LIBRARY -- kept apart from the manual, asked of its own file
  it("reads the TEXTBOOK the same way, kept apart from the manual", async () => {
    const store = new Store(":memory:");
    const urls: string[] = [];
    const ok = (async (u: string) => { urls.push(u); return { status: 200, ok: true, headers: new Headers({ etag: "t1" }), text: async () => MD }; }) as unknown as typeof fetch;
    const tb = await fetchManualText(store, ok, 1_000_000, "textbook");
    expect("title" in tb && tb.title).toBe("PRINCIPLES OF MIND");
    expect(urls[0]).toMatch(/manual-textbook\/manual\.md$/);
    const player = await fetchManualText(store, ok, 1_000_000);
    expect("title" in player && player.title).toBe("THE PLAYER'S MANUAL");
    expect(urls).toHaveLength(2);                                  // its own copy, never the manual's
    const at = `${process.env.HOME}/Projects/DAEMONS/docs/manual-textbook/manual.md`;
    if (existsSync(at)) expect(manualText(readFileSync(at, "utf8"), null, "PRINCIPLES OF MIND").chapters.length).toBeGreaterThan(6);
  });

  it("reads every book on the app's shelves by its key, each kept apart (C-137); an unknown book is the PLAYER'S MANUAL", async () => {
    expect(manualBookOf("companion")).toBe("companion");
    expect(manualBookOf("word")).toBe("word");
    expect(manualBookOf("nonsense")).toBe("player");
    expect(manualBookOf(null)).toBe("player");
    const store = new Store(":memory:"), urls: string[] = [];
    const f = (async (u: string) => { urls.push(u); return { status: 200, ok: true, headers: new Headers(), text: async () => "# One\n\nWords." }; }) as unknown as typeof fetch;
    const w = await fetchManualText(store, f, 1, "word");
    expect("title" in w && w.title).toBe("THE OLD WORD");
    expect(urls[0]).toContain("/docs/manual-etymology/manual.md");
    await fetchManualText(store, f, 1, "site");
    expect(urls[1]).toContain("/docs/manual-eudaimonia/manual.md");
    expect(store.getSetting("manual.text.word")).toBeTruthy();
    expect(store.getSetting("manual.text")).toBeNull();
  });
  // C-817: THE STREAM and SUNG INTO BEING are built from shortcodes the print fills; a device reads the same words
  describe("the books the print builds (C-817)", () => {
    it("reads a lecture word for word, a MARK's and a ROOT's, and a drawing's caption", () => {
      const m = manualText("# The Slate Mark\n\nBefore.\n\n{{lecture mark 1}}\n\n{{diagram record | **Figure 1.1** A picture and a record.}}\n\n{{lecture root 1}}\n", null, "THE STREAM");
      const p = m.chapters[0].sections[0].paragraphs;
      expect(p[0]).toBe("Before.");
      expect(p[1]).toBe("On the STREAM: THE SLATE MARK. Its BENCHMARK is in SLATE CITY.");
      expect(p[2]).toBe("The SLATE MARK.");
      expect(p[3]).toBe("CAIRN cuts his records into stone. Do you know why stone?");
      expect(p).toContain("Figure 1.1 A picture and a record.");
      expect(p).toContain("On the STREAM: STILL. A ROOT.");
      expect(JSON.stringify(m)).not.toMatch(/\{\{|\\n/);
      expect(manualText("# A\n\n{{lecture mark 99}}\n\nAfter.\n").chapters[0].sections[0].paragraphs).toEqual(["After."]);   // no such lecture: left out
    });

    const SUNG = "# The Songs, by Key\n\n{{songlist}}\n\n# GROWTH {#growth}\n\n{{keystaff GROWTH}}\n\nWhat grows.\n\n{{songs GROWTH}}\n\n# ORACLE\n\n{{songs ORACLE}}\n";
    const more = {
      entries: { "2": { song: "Toward the Window", about: "About two.", does: "It opens one.", tale: "A tale." },
                 "1": { song: "What the Small Ones Keep", about: "About one.", does: "It slows.", tale: "A drover." },
                 "252": { song: "The Missing Number", about: "About it.", does: "It answers.", tale: "No tale." } },
      types: { GROWTH: { songs: "TENDING SONGS", hold: "care: they keep a thing growing" }, ORACLE: { songs: "ANSWERING SONGS", hold: "an answer" } },
    };

    it("reads each daemon's song under its key, in the INDEX's order: its title, its words as sung, what it does", () => {
      const m = manualText(SUNG, null, "SUNG INTO BEING", more);
      expect(m.chapters.map((c) => c.title)).toEqual(["The Songs, by Key", "GROWTH", "ORACLE"]);
      expect(m.chapters[0].sections[0].paragraphs).toEqual([
        "GROWTH, F major. TENDING SONGS: care: they keep a thing growing.",
        "No. 001 ROVERCUB, What the Small Ones Keep • No. 002 ROVERSEER, Toward the Window",
        "ORACLE, B major. ANSWERING SONGS: an answer.",
        "No. 400 MISSINGNO, The Missing Number",
      ]);
      const g = m.chapters[1].sections;
      expect(g[0]).toEqual({ title: "", paragraphs: ["GROWTH, F major. TENDING SONGS.", "What grows."] });
      expect(g.slice(1).map((s) => s.title)).toEqual(["ROVERCUB: What the Small Ones Keep", "ROVERSEER: Toward the Window"]);
      expect(g[2].paragraphs).toEqual(["No. 002. GROWTH.", "\"A thing kept indoors grows toward the window.\"", "About two.", "What it does. It opens one.", "A tale."]);
      expect(m.chapters[2].sections.map((s) => s.title)).toEqual(["MISSINGNO: The Missing Number"]);   // filed under ORACLE, as the book has it
    });

    it("leaves the songs out, and says nothing wrong, when their words did not come", () => {
      const m = manualText(SUNG, null, "SUNG INTO BEING");
      expect(m.chapters.map((c) => c.title)).toEqual(["GROWTH"]);
      expect(m.chapters[0].sections[0].paragraphs).toEqual(["What grows."]);
    });

    it("asks for a book's own files beside its manual.md, and keeps the book by its key", async () => {
      expect(manualBookOf("streambook")).toBe("streambook");
      expect(manualBookOf("sung")).toBe("sung");
      const store = new Store(":memory:");
      const urls: string[] = [];
      const ok = (async (u: string) => { urls.push(u); const body = /entries\.json$/.test(u) ? JSON.stringify(more.entries) : /types\.json$/.test(u) ? JSON.stringify(more.types) : SUNG;
        return { status: 200, ok: true, headers: new Headers({ etag: "s1" }), text: async () => body, json: async () => JSON.parse(body) }; }) as unknown as typeof fetch;
      const b = await fetchManualText(store, ok, 1_000_000, "sung");
      expect("title" in b && b.title).toBe("SUNG INTO BEING");
      expect(urls.map((u) => u.replace(/^.*\/docs\//, ""))).toEqual(["manual-sung/manual.md", "manual-sung/entries.json", "manual-sung/types.json"]);
      expect("chapters" in b && b.chapters[1].sections[1].title).toBe("ROVERCUB: What the Small Ones Keep");
      expect(await fetchManualText(store, ok, 1_060_000, "sung")).toEqual(b);
      expect(urls).toHaveLength(3);                                // within ten minutes, GitHub is not asked
      const s = await fetchManualText(store, ok, 1_000_000, "streambook");
      expect("title" in s && s.title).toBe("THE STREAM");
      expect(urls[3]).toMatch(/manual-stream\/manual\.md$/);
      expect(urls).toHaveLength(4);
    });

    it("reads DAEMONS' own two books whole, when they are beside this repo", () => {
      const docs = `${process.env.HOME}/Projects/DAEMONS/docs`;
      if (!existsSync(`${docs}/manual-sung/entries.json`)) return;
      const st = manualText(readFileSync(`${docs}/manual-stream/manual.md`, "utf8"), null, "THE STREAM");
      expect(JSON.stringify(st)).not.toMatch(/\{\{/);
      expect(JSON.stringify(st).match(/On the STREAM: /g)).toHaveLength(15);
      const entries = JSON.parse(readFileSync(`${docs}/manual-sung/entries.json`, "utf8"));
      const su = manualText(readFileSync(`${docs}/manual-sung/manual.md`, "utf8"), null, "SUNG INTO BEING",
        { entries, types: JSON.parse(readFileSync(`${docs}/manual-sung/types.json`, "utf8")) });
      expect(JSON.stringify(su)).not.toMatch(/\{\{/);
      const songs = su.chapters.flatMap((c) => c.sections).filter((s) => /^No\. \d{3}\. /.test(s.paragraphs[0] ?? ""));
      expect(songs).toHaveLength(Object.keys(entries).length);     // every daemon the book has words for
      for (const s of songs) expect(s.paragraphs[1]).toMatch(/^".+"$/);
    });
  });
});
