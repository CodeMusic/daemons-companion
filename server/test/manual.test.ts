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
});
