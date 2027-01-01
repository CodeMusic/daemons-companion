// C-277: LISTEN plays every recording DAEMONS publishes, and none is made that no page of the app plays. Where DAEMONS is
// beside this repository (never in CI), its published files are held against the app's table: each there, each with its
// chapters in order, and each sealed one opened by the app's own code with the key its own book gives.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keyOfBook, type SealedBook } from "../src/library/bookkeys.js";
import hermetic from "../data/hermetic.json" with { type: "json" };
import eudaimon from "../data/eudaimon.json" with { type: "json" };
import unity from "../data/unity.json" with { type: "json" };
import origin from "../data/origin.json" with { type: "json" };

// the app's own code, by path: the server's tsc does not read the app's (its own does)
const at = (f: string) => import(new URL(`../../app/state/${f}.ts`, import.meta.url).href);
const { BOOKS } = await at("recordings") as { BOOKS: Record<string, { file: string; title: string; sealed?: boolean; draft?: false }> };
const { unseal } = await at("sealed") as { unseal: (zip: Uint8Array, key: string) => Promise<Record<string, Uint8Array>> };
const APP = join(import.meta.dirname, "..", "..", "app"), AUDIO = join(import.meta.dirname, "..", "..", "..", "DAEMONS", "docs", "books", "audio");
const names = Object.keys(BOOKS).sort();
const source = (f: string) => readFileSync(join(APP, f), "utf8");

// the words a sealed book's key is read from, as its page reads them: a torn book's first entry, the ORIGIN's last
type Words = { sections: { entries: { paragraphs: { text: string }[] }[] }[] };
const SEALED = { hermetic, eudaimon, unity, origin } as unknown as Record<SealedBook, Words>;
const keyWords = (w: SealedBook) => {
  const es = SEALED[w].sections.flatMap((s) => s.entries);
  return (w === "origin" ? es.at(-1)! : es[0]).paragraphs.map((p) => p.text).join(" ");
};

describe("LISTEN's recordings (C-277)", () => {
  it("has a page of the app for every one", () => {
    const pages = readdirSync(APP, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx") && !f.includes("node_modules") && /^(screens|shared)\//.test(f)).map(source).join("\n");
    const played = new Set([...pages.matchAll(/<Listen which="(\w+)"/g)].map((m) => m[1]));
    const heard = /const HEARD[^{]*=\s*\{([^}]*)\}/.exec(source("screens/library/Manual.tsx"))![1];
    for (const m of heard.matchAll(/\w+: "(\w+)"/g)) played.add(m[1]);
    const daemicom = /type DaemicomId =([^;]*);/.exec(source("screens/library/Daemicom.tsx"))![1];
    for (const m of daemicom.matchAll(/"(\w+)"/g)) played.add(m[1]);
    expect([...played].sort()).toEqual(names);
  });
  it("seals exactly the books that give a key", () => {
    expect(names.filter((w) => BOOKS[w].sealed)).toEqual(Object.keys(SEALED).sort());
  });

  describe.skipIf(!existsSync(AUDIO))("against what DAEMONS publishes", () => {
    it("names every recording, and each is there", () => {
      const published = readdirSync(AUDIO).filter((f) => /\.(mp3|zip)$/.test(f)).sort();
      expect(names.map((w) => `${BOOKS[w].file}${BOOKS[w].sealed ? ".zip" : ".mp3"}`).sort()).toEqual(published);
    });
    const inOrder = (m: { duration: number; chapters: { title: string; start: number; end: number }[] }, w: string) => {
      expect(m.chapters.length, w).toBeGreaterThan(0);
      m.chapters.forEach((c, i) => {
        expect(c.title, w).toBeTruthy();
        expect(c.end, `${w}: ${i}`).toBeGreaterThan(c.start);
        if (i) expect(c.start, `${w}: ${i}`).toBeGreaterThanOrEqual(m.chapters[i - 1].start);
      });
      expect(Math.abs(m.chapters.at(-1)!.end - m.duration), w).toBeLessThan(2);
    };
    it("has each open one's chapters, in order, to its end", () => {
      for (const w of names.filter((x) => !BOOKS[x].sealed)) inOrder(JSON.parse(readFileSync(join(AUDIO, `${BOOKS[w].file}.chapters.json`), "utf8")), w);
    });
    it("marks DRAFT exactly the open ones whose recording says so (C-861)", () => {
      for (const w of names.filter((x) => !BOOKS[x].sealed)) {
        const m = JSON.parse(readFileSync(join(AUDIO, `${BOOKS[w].file}.chapters.json`), "utf8")) as { draft?: string };
        expect(BOOKS[w].draft !== false, w).toBe(!!m.draft);
      }
    });
    it.each(Object.keys(SEALED) as SealedBook[])("opens %s with its own book's key", async (w) => {
      const files = await unseal(new Uint8Array(readFileSync(join(AUDIO, `${BOOKS[w].file}.zip`))), keyOfBook(w, keyWords(w))!);
      expect(files["sealed.mp3"].length).toBeGreaterThan(1_000_000);
      inOrder(JSON.parse(new TextDecoder().decode(files["sealed.chapters.json"])), w);
    }, 30_000);
  });
});
