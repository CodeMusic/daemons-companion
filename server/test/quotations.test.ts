// C-489, C-491: THE BOOK OF QUOTATIONS, as far as summoning and the daemons held have filled it -- a section a type, each
// line's forms in order, each form's verse filled as far as it was sung or is known. On synthetic saves only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { SONGS } from "../src/damagotchi/ownsong.js";
import { filledOf, quotationsBook, STYLES, type BookLine } from "../src/library/quotations.js";
import { syncSave } from "../src/game/save/writer.js";
import { buildSave } from "./build_save.js";
import { expFor } from "../src/game/save/growth.js";
import speciesJson from "../data/species.json" with { type: "json" };

const ROVERCUB = 1, ROVERSEER = 2, ROVERBYTE = 3, CAREMUSAI = 134;
const lineEnding = (book: ReturnType<typeof quotationsBook>, sp: number): BookLine | undefined =>
  book.sections.flatMap((s) => s.lines).find((l) => l.forms[l.forms.length - 1].species === sp);

describe("the book's pages (library/quotations.ts)", () => {
  const empty = quotationsBook([]);
  it("files every line under its first form's type, in the engine's order, each form once", () => {
    expect(empty.title).toBe("THE BOOK OF QUOTATIONS");
    expect(empty.forms).toBe(Object.keys(SONGS.parts).length);                 // all 400, a branch's first form counted once
    const order = STYLES.map(([t]) => t);
    expect(empty.sections.map((s) => order.indexOf(s.type))).toEqual([...empty.sections.map((s) => order.indexOf(s.type))].sort((a, b) => a - b));
    for (const s of empty.sections) {
      expect(s.key).toBe(SONGS.keys[s.type].name);
      expect(s.style).not.toBe("");
      for (const l of s.lines) expect(SONGS.parts[String(l.forms[0].species)].type).toBe(s.type);
      const firsts = s.lines.map((l) => l.forms[0].number);
      expect(firsts).toEqual([...firsts].sort((a, b) => a - b));               // by INDEX number
    }
    const rover = lineEnding(empty, ROVERBYTE)!;
    expect(rover.forms.map((f) => f.name)).toEqual(["ROVERCUB", "ROVERSEER", "ROVERBYTE"]);
    expect(rover.forms[0].number).toBe((speciesJson as Record<string, any>)["1"].national);
  });
  it("is blank until a daemon has come to its song", () => {
    expect([empty.heard, empty.whole]).toEqual([0, 0]);
    expect(empty.sections.every((s) => s.lines.every((l) => !l.heard && !l.chorus && l.forms.every((f) => f.share === 0)))).toBe(true);
  });
  it("fills a summoned daemon's earlier verses whole and its own as far as it knew it", () => {
    const book = quotationsBook([{ species: ROVERBYTE, share: 0.5 }]), rover = lineEnding(book, ROVERBYTE)!;
    expect(rover.forms.map((f) => [f.heard, f.share])).toEqual([[true, 1], [true, 1], [true, 0.5]]);
    expect(rover.chorus).toBe(false);                                         // the chorus waits on its last verse whole
    expect([book.heard, book.whole]).toEqual([3, 2]);
    expect(book.sections.find((s) => s.type === "GROWTH")!.heard).toBe(3);
  });
  it("keeps the most any summon sang, and hears the chorus once the last verse is whole", () => {
    expect(filledOf([{ species: ROVERCUB, share: 0.25 }, { species: ROVERCUB, share: 0.75 }, { species: ROVERCUB, share: 0.5 }]).get("1")).toBe(0.75);
    const book = quotationsBook([{ species: ROVERSEER, share: 0 }, { species: ROVERBYTE, share: 1 }]);
    const rover = lineEnding(book, ROVERBYTE)!;
    expect(rover.forms.every((f) => f.share === 1)).toBe(true);
    expect(rover.chorus).toBe(!!SONGS.chorus?.["3"]?.length);
    expect(lineEnding(quotationsBook([{ species: ROVERSEER }]), ROVERBYTE)!.forms.map((f) => f.share)).toEqual([1, 0, 0]);   // came knowing none
  });
  it("stands a branch's first form in each of its lines, and files a line that changes type under where it starts", () => {
    const musai = empty.sections.flatMap((s) => s.lines).filter((l) => l.forms[0].name === "MUSAI");
    expect(musai.length).toBeGreaterThan(1);
    const all = empty.sections.flatMap((s) => s.lines.map((l) => [s.type, l] as const));
    const care = all.find(([, l]) => l.forms.some((f) => f.name === "CAREMUSAI"))!;
    expect(care[0]).toBe(SONGS.parts[String(care[1].forms[0].species)].type);
    expect(care[1].forms.map((f) => SONGS.parts[String(f.species)].type)).toContain("CONTEXT");
  });
  it("says what each verse is sung to: its quotation, or what stands in for it until then", () => {
    const forms = empty.sections.flatMap((s) => s.lines.flatMap((l) => l.forms));
    expect(forms.some((f) => f.words === "quotation")).toBe(true);
    expect(forms.every((f) => ["quotation", "entry", "placeholder"].includes(f.words))).toBe(true);   // every verse has its own by December
    expect(lineEnding(empty, ROVERBYTE)!.forms[0].words).toBe("quotation");
  });
  it("opens whole as a bench check", () => {
    const whole = quotationsBook([], true);
    expect([whole.heard, whole.whole]).toEqual([whole.forms, whole.forms]);
    expect(lineEnding(whole, ROVERBYTE)!.chorus).toBe(!!SONGS.chorus?.["3"]?.length);
  });
});

describe("the book through the API (GET /api/quotations)", () => {
  const OLD = { personality: 0x22345678, otId: 0x00ab1234, species: 1, nickname: "OLD", level: 30,
                exp: expFor((speciesJson as Record<string, any>)["1"].growth ?? 0, 30) };
  // CARE has just changed form: its own verse is only begun, its first form's was learned whole
  const CARE = { personality: 0x32345679, otId: 0x00ab1234, species: CAREMUSAI, nickname: "CARE", level: 25,
                 exp: expFor((speciesJson as Record<string, any>)[String(CAREMUSAI)].growth ?? 0, 25) };
  const save = syncSave(buildSave({ player: "ROVER", trainerId: 0x00ab1234, slots: [{ counter: 1, party: [OLD, CARE] }, { counter: 2, party: [OLD, CARE] }] }),
                        { link: false, met: { seen: [ROVERCUB, ROVERSEER], friendship: 0 } }).save;
  const path = join(mkdtempSync(join(tmpdir(), "quotations-")), "copy.sav");
  writeFileSync(path, save);
  const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: path });
  let base = "";
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  const post = (b: unknown) => fetch(base + "/api/play/summoned", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const book = () => fetch(base + "/api/quotations").then((r) => r.json());

  it("holds the daemons owned before any is called: each as far as it knows its verse, its earlier forms whole", async () => {
    const b = await book(), rover = lineEnding(b, ROVERBYTE)!, care = lineEnding(b, CAREMUSAI)!;   // the user, 2026-12-31
    expect(rover.forms.map((f) => [f.heard, f.share])).toEqual([[true, 1], [false, 0], [false, 0]]);   // OLD knows its verse whole
    expect(care.forms[0]).toMatchObject({ name: "MUSAI", heard: true, share: 1 });
    expect(care.forms[1].heard).toBe(true);
    expect(care.forms[1].share).toBeGreaterThan(0);
    expect(care.forms[1].share).toBeLessThan(1);
    expect(care.chorus).toBe(false);
    expect([b.heard, b.whole]).toEqual([3, 2]);
  });
  it("still fills as daemons not owned come to their song in PLAY FREELY", async () => {
    await post({ species: ROVERSEER });                                        // seen, not held: knows none of its own
    const b = await book(), rover = lineEnding(b, ROVERBYTE)!;
    expect(rover.forms.map((f) => [f.heard, f.share])).toEqual([[true, 1], [true, 0], [false, 0]]);
    expect([b.heard, b.whole]).toEqual([4, 2]);
  });
  it("opens blank where there is no save", async () => {
    const bare = makeServer({ ...DEFAULTS, database: ":memory:", savePath: join(tmpdir(), "no-such-folder", "none.sav") });
    await new Promise<void>((r) => bare.listen(0, "127.0.0.1", () => r()));
    const r = await fetch(`http://127.0.0.1:${(bare.address() as AddressInfo).port}/api/quotations`), b = await r.json();
    bare.close();
    expect([r.status, b.heard, b.whole]).toEqual([200, 0, 0]);
  });
  it("opens whole as a bench check", async () => {
    const b = await fetch(base + "/api/quotations?preview=1").then((r) => r.json());
    expect(b.whole).toBe(b.forms);
  });
});
