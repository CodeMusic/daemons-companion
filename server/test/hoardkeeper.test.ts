// C-600 (found 2026-12-22): a keeper of THE HOARD, in THE ENGINE ROOM, sees that every file is there so it can be
// managed -- "seeing is not reading". What a making learned of a file is kept with it (a picture's description, what is
// heard in a recording, how a text opens, a question and its answer): that is what the file holds, and so is its hash.
// Neither is a keeper's to be handed for a file they may not read.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Store } from "../src/shared/db.js";
import { Hoard } from "../src/hoard/hoard.js";
import type { Who } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "hoard-keeper-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const ada: Who = { key: "kaaaaaaaaaaaa", name: "Ada" }, keeper: Who = { key: "kcccccccccccc", name: "Cy", keeper: true };

describe("what a keeper is shown of a file (C-600)", () => {
  it("a file the keeper may not read is listed without what it holds: no meta, no hash", async () => {
    const H = new Hoard(new Store(":memory:"), join(tmp, "a"));
    H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 50e6, kind: "extend" });
    const f = (await H.take(Readable.from([Buffer.from("a private recording")]), { name: "memo.wav", share: "me" }, ada)).file;
    H.noteMeta(f.id, { heard: "what was said in private", seen: { description: "who is in the picture" } });

    const row = H.list(keeper).find((x) => x.id === f.id)!;
    expect(row).toMatchObject({ name: "memo.wav", ownerName: "Ada", size: 19, share: "me", kind: "file" });   // enough to manage it
    expect(row.meta).toEqual({});
    expect(row.sha).toBe("");
    expect(JSON.stringify(H.list(keeper))).not.toContain("what was said in private");
  });
  it("marking another's file PROTECTED answers with the same guarded view", async () => {
    const H = new Hoard(new Store(":memory:"), join(tmp, "p"));
    H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 50e6, kind: "extend" });
    const f = (await H.take(Readable.from([Buffer.from("a private picture")]), { name: "photo.png", share: "me" }, ada)).file;
    H.noteMeta(f.id, { seen: { description: "who is in the picture" } });
    const r = H.change(f.id, { protected: true }, keeper);
    expect(r.file).toMatchObject({ name: "photo.png", protected: true, meta: {}, sha: "" });
    expect(H.change(f.id, { protected: false }, ada).file).toMatchObject({ protected: false, sha: f.sha, meta: { seen: { description: "who is in the picture" } } });   // its owner: all of it
  });
  it("a file the keeper may read is listed whole, as to anyone it is shared with", async () => {
    const H = new Hoard(new Store(":memory:"), join(tmp, "b"));
    H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 50e6, kind: "extend" });
    const f = (await H.take(Readable.from([Buffer.from("for the house")]), { name: "list.txt", share: "household" }, ada)).file;
    H.noteMeta(f.id, { persona: "a clear reader" });
    const row = H.list(keeper).find((x) => x.id === f.id)!;
    expect(row.meta).toEqual({ persona: "a clear reader" });
    expect(row.sha).toBe(f.sha);
  });
  it("its owner is still shown all of it", async () => {
    const H = new Hoard(new Store(":memory:"), join(tmp, "c"));
    H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 50e6, kind: "extend" });
    const f = (await H.take(Readable.from([Buffer.from("mine")]), { name: "mine.txt", share: "me" }, ada)).file;
    H.noteMeta(f.id, { opening: "mine" });
    expect(H.list(ada).find((x) => x.id === f.id)).toMatchObject({ meta: { opening: "mine" }, sha: f.sha, mine: true });
  });
});
