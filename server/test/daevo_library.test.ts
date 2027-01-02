// C-860: what each node says it holds, and the list of it by title.
import { describe, expect, it } from "vitest";
import { GONE_MOST, Library, OFFER_MOST } from "../src/daevo/library.js";
import { Store } from "../src/shared/db.js";

const FACTS = { container: "matroska,webm", seconds: 60, bitRate: 1000, audio: [], subs: [],
  video: { codec: "hevc", profile: null, width: 3840, height: 2160, fps: 24, bitDepth: 10, chroma: "4:2:0", primaries: null, transfer: null, matrix: null, hdr: null, dolbyVision: null, mastering: null, light: null } };
const item = (path: string, size = 10, mtime = 5) => ({ path, size, mtime, facts: FACTS, version: 3 });
const fresh = () => {
  let at = 1000;
  const L = new Library(new Store(":memory:", { now: () => at }));
  return { L, tick: () => { at += 1000; } };
};

describe("DAEVO's library", () => {
  it("keeps what a node offers, and answers it by title", () => {
    const { L } = fresh();
    expect(L.offer("den", "Den", [item("Lanterns/Season 01/Lanterns - S01E02.mkv"), item("The Long Tide (1999).mkv"), item("Lanterns/Season 01/Lanterns - S01E01.mkv")], [])).toEqual({ kept: 3, refused: 0, gone: 0 });
    const list = L.list();
    expect(list.map((v) => v.path)).toEqual(["The Long Tide (1999).mkv", "Lanterns/Season 01/Lanterns - S01E01.mkv", "Lanterns/Season 01/Lanterns - S01E02.mkv"]);
    expect(list[0]).toMatchObject({ id: expect.stringMatching(/^[0-9a-f]{16}$/), node: "den", nodeName: "Den", size: 10, title: { kind: "film", name: "The Long Tide", year: 1999 }, facts: FACTS });
    expect(L.one(list[0].id)).toEqual(list[0]);
    expect(L.one("0000000000000000")).toBeNull();
    expect(L.held("den")).toHaveLength(3);
    expect(L.held("attic")).toEqual([]);
  });
  it("sorts films by name whatever its case, a film with no year after one with", () => {
    const { L } = fresh();
    L.offer("den", "Den", ["Lanterns S02E01.mkv", "amber S01E10.mkv", "amber S01E02.mkv", "zinc.mkv", "Ferry.mkv", "Ferry (2001).mkv", "Ferry (1990).mkv", "apple.mkv"].map((p) => item(p)), []);
    expect(L.list().map((v) => v.path)).toEqual(["apple.mkv", "Ferry (1990).mkv", "Ferry (2001).mkv", "Ferry.mkv", "zinc.mkv", "amber S01E02.mkv", "amber S01E10.mkv", "Lanterns S02E01.mkv"]);
  });
  it("gives the same path on two nodes two ids", () => {
    const { L } = fresh();
    L.offer("den", "Den", [item("a.mkv")], []); L.offer("attic", "Attic", [item("a.mkv")], []);
    expect(new Set(L.list().map((v) => v.id)).size).toBe(2);
  });
  it("replaces a changed file and keeps when it was first added", () => {
    const { L, tick } = fresh();
    L.offer("den", "Den", [item("a.mkv", 10, 5)], []);
    const first = L.list()[0];
    tick();
    L.offer("den", "Den", [item("a.mkv", 20, 6)], []);
    expect(L.list()).toHaveLength(1);
    expect(L.list()[0]).toMatchObject({ id: first.id, size: 20, added: first.added, seen: first.added + 1000 });
    expect(L.held("den")).toEqual([{ path: "a.mkv", size: 20, mtime: 6, version: 3 }]);
  });
  it("lets go of what a node says is gone, and of a whole node", () => {
    const { L } = fresh();
    L.offer("den", "Den", [item("a.mkv"), item("b.mkv")], []); L.offer("attic", "Attic", [item("c.mkv")], []);
    expect(L.offer("den", "Den", [], ["a.mkv", "never.mkv"])).toEqual({ kept: 0, refused: 0, gone: 1 });
    expect(L.forget("den")).toBe(1);
    expect(L.list().map((v) => v.path)).toEqual(["c.mkv"]);
  });
  it("refuses one bad item and keeps the rest", () => {
    const { L } = fresh();
    const bad = [item("../up.mkv"), item("/abs.mkv"), item("a/./b.mkv"), item("nul\0.mkv"), item("notes.txt"), item("x".repeat(1021) + ".mkv"),
      { ...item("neg.mkv"), size: -1 }, { ...item("half.mkv"), mtime: 1.5 }, { ...item("huge.mkv"), size: 2 ** 60 }, { ...item("nofacts.mkv"), facts: {} },
      { ...item("list.mkv"), facts: [] }, { ...item("nosize.mkv"), facts: { ...FACTS, video: { codec: "hevc" } } }, { ...item("zero.mkv"), facts: { ...FACTS, video: { ...FACTS.video, width: 0 } } },
      { ...item("container.mkv"), facts: { ...FACTS, container: 7 } }, { ...item("containers.mkv"), facts: { ...FACTS, container: ["mp4"] } }, { ...item("noaudio.mkv"), facts: { ...FACTS, audio: null } }, { ...item("badsub.mkv"), facts: { ...FACTS, subs: ["x"] } },
      { ...item("big.mkv"), facts: { ...FACTS, pad: "x".repeat(17000) } }, null, "text"];
    expect(L.offer("den", "Den", [...bad, item("good.mkv")], [])).toEqual({ kept: 1, refused: bad.length, gone: 0 });
    expect(L.list().map((v) => v.path)).toEqual(["good.mkv"]);
  });
  it("keeps the version the facts were read at, 0 when none is said, and the newer one when offered again", () => {
    const { L } = fresh();
    L.offer("den", "Den", [{ ...item("a.mkv"), version: undefined }, { ...item("b.mkv"), version: -1 }, item("c.mkv")], []);
    expect(L.held("den").map((h) => h.version)).toEqual([0, 0, 3]);
    L.offer("den", "Den", [{ ...item("a.mkv"), version: 4 }], []);
    expect(L.held("den")[0].version).toBe(4);
  });
  it("gives a table made before there was a version the column, and its rows 0", () => {
    const store = new Store(":memory:");
    store.db.exec(`CREATE TABLE daevo_videos (id TEXT PRIMARY KEY, node TEXT NOT NULL, node_name TEXT NOT NULL, path TEXT NOT NULL,
      size INTEGER NOT NULL, mtime INTEGER NOT NULL, facts TEXT NOT NULL, added INTEGER NOT NULL, seen INTEGER NOT NULL, UNIQUE(node, path));
      INSERT INTO daevo_videos VALUES ('0000000000000001', 'den', 'Den', 'old.mkv', 1, 2, '${JSON.stringify(FACTS)}', 1, 1);`);
    const L = new Library(store);
    expect(L.held("den")).toEqual([{ path: "old.mkv", size: 1, mtime: 2, version: 0 }]);
    expect(new Library(store).list()).toHaveLength(1);
  });
  it("refuses an offer that is not lists, or is too long", () => {
    const { L } = fresh();
    expect(() => L.offer("den", "Den", "no", [])).toThrow("offer");
    expect(() => L.offer("den", "Den", [], "no")).toThrow("offer");
    expect(() => L.offer("den", "Den", Array.from({ length: OFFER_MOST + 1 }, (_, i) => item(`${i}.mkv`)), [])).toThrow("offer");
    expect(() => L.offer("den", "Den", [], Array.from({ length: GONE_MOST + 1 }, (_, i) => `${i}.mkv`))).toThrow("offer");
    expect(L.list()).toEqual([]);
  });
});
