// DAEMONS T-622 to T-625: the DAEMICOM's four books on the LIBRARY's shelf -- for everyone, with no save; every picture
// they name drawn and served.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DAEMICOM_IDS, readDaemicomBooks, type DaemicomBook } from "../src/library/daemicombooks.js";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

const ART = join(__dirname, "..", "data", "art");
const { books } = readDaemicomBooks();

describe("T-622: the DAEMICOM's four books", () => {
  it("are the four, in order, DRAFT, every entry with words", () => {
    expect(books.map((b) => b.id)).toEqual([...DAEMICOM_IDS]);
    for (const b of books) {
      expect(b.draft).toBe(true);
      expect(b.lines).toHaveLength(2);
      for (const e of b.sections.flatMap((s) => s.entries)) expect(e.paragraphs.length, `${b.id} ${e.short}`).toBeGreaterThan(0);
    }
  });
  it("have every picture they name drawn, and their covers", () => {
    for (const b of books) {
      for (const e of b.sections.flatMap((s) => s.entries)) {
        expect(e.frames, e.picture).toBeGreaterThan(0);
        for (let f = 0; f < e.frames!; f++) expect(existsSync(join(ART, `${b.id}_${e.picture}_${f}.png`)), `${b.id} ${e.picture}`).toBe(true);
      }
      expect(existsSync(join(ART, `${b.id}_cover.png`))).toBe(true);
      expect(existsSync(join(ART, "books", `${b.id}.png`))).toBe(true);
    }
  });
  it("never write the frightening word", () => { expect(JSON.stringify(books)).not.toMatch(/\bdemon/i); });
});

const dir = mkdtempSync(join(tmpdir(), "companion-daemicom-"));
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: join(dir, "none.sav"), edition: "CONTENT" as const });
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

describe("GET /api/daemicom and its pictures", () => {
  it("answers the four with no save at all", async () => {
    const r = await fetch(`${base}/api/daemicom`).then((x) => x.json() as Promise<{ books: DaemicomBook[] }>);
    expect(r.books.map((b) => b.id)).toEqual([...DAEMICOM_IDS]);
  });
  it("serves a picture and a cover of each, both ways", async () => {
    for (const b of books) {
      const p = `${b.sections[0].entries[0].picture}_0`;
      for (const n of [p, "cover"]) {
        expect((await fetch(`${base}/art/${b.id}/${n}.png`)).status, `${b.id} ${n}`).toBe(200);
        const j = await fetch(`${base}/api/art?${b.id}=${n}`).then((x) => x.json() as Promise<{ png?: string }>);
        expect(j.png?.length, `${b.id} ${n}`).toBeGreaterThan(100);
      }
    }
  });
});
