// C-660: MOVE IT THERE -- the hub's own HOARD folder to another drive, when the hub is the only node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import { Hoard } from "../src/hoard/hoard.js";
import { DiskStore, FOLDER } from "../src/hoard/node.js";
import { Store } from "../src/shared/db.js";

const MB = 1024 * 1024, tmp = mkdtempSync(join(tmpdir(), "hoardmove-"));
const bytesOf = (n: number, seed: string) => { const out = Buffer.alloc(n); for (let i = 0, h = createHash("sha256").update(seed).digest(); i < n; i += 32, h = createHash("sha256").update(h).digest()) h.copy(out, i); return out; };
const shaOf = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const who = { key: "k000000000001", name: "Ada" };
const files = [bytesOf(200_000, "one"), bytesOf(300_000, "two"), bytesOf(5_000, "three")];
let H!: Hoard, store!: Store, stage = "", a = "", b = "", ids: string[] = [];
const keep = async (bytes: Buffer, name: string) => (await H.take(Readable.from([bytes]), { name }, who)).file.id;
const inFolder = (dir: string) => new DiskStore(dir).list().map((x) => x.sha).sort();
const all = () => files.map(shaOf).sort();

beforeEach(async () => {
  const at = mkdtempSync(join(tmp, "t-"));
  [stage, a, b] = ["stage", "card", "drive"].map((n) => { const d = join(at, n); mkdirSync(d); return d; });
  store = new Store(":memory:");
  H = new Hoard(store, stage);
  H.setHere({ dir: a, bytes: 2 * MB });
  ids = [];
  for (const [i, f] of files.entries()) ids.push(await keep(f, `f${i}.bin`));
  expect(inFolder(a)).toEqual(all());
});

describe("C-660: MOVE IT THERE", () => {
  it("copies and checks every file, makes the new folder the offer, and lets the old one go", async () => {
    writeFileSync(join(a, "theirs.txt"), "not THE HOARD's");
    expect(() => H.setHere({ dir: b, bytes: 4 * MB })).toThrow(/MOVE IT THERE/);
    const m = await H.moveHere({ dir: b, bytes: 4 * MB });
    expect(m).toMatchObject({ state: "done", files: 3, filesDone: 3, bytes: 505_000, bytesDone: 505_000 });
    expect(H.hereOffer()).toEqual({ dir: b, bytes: 4 * MB, kind: "extend" });
    expect(inFolder(b)).toEqual(all());
    expect(existsSync(join(a, FOLDER))).toBe(false);
    expect(existsSync(join(a, "theirs.txt"))).toBe(true);
    for (const f of files) expect(shaOf(readFileSync(H.find(shaOf(f))!))).toBe(shaOf(f));
    expect(H.view()).toMatchObject({ capacity: 4 * MB, safe: 3, blobs: 3, waiting: 0 });
    const again = new Hoard(store, stage);                                // and after a restart
    expect(again.view()).toMatchObject({ safe: 3, capacity: 4 * MB });
    expect(again.find(shaOf(files[0]))).toContain(b);
  });
  it("never moves a folder onto itself, however it is spelled", async () => {
    const link = join(a, "..", "by-another-name"); symlinkSync(a, link);
    const names = [link, join(a, "..", "CARD"), join("/System/Volumes/Data", realpathSync(a))].filter((d) => existsSync(d));
    for (const dir of names) expect(() => H.startMove({ dir, bytes: 4 * MB }), dir).toThrow(/folder it is in now/);
    const within = join(a, FOLDER, "deeper"); mkdirSync(within);
    expect(() => H.startMove({ dir: within, bytes: 4 * MB })).toThrow(/not inside/);
    expect(inFolder(a)).toEqual(all());
  });
  it("takes a file that came in meanwhile, and not one that was removed for good", async () => {
    const late = bytesOf(40_000, "late"), { done } = H.startMove({ dir: b, bytes: 4 * MB });
    await keep(late, "late.bin");
    expect(() => H.setHere(null)).toThrow(/being moved/);
    expect(() => H.startMove({ dir: b, bytes: 4 * MB })).toThrow(/already/);
    store.db.prepare("DELETE FROM hoard_files WHERE id = ?").run(ids[0]); H.replan();
    expect((await done).state).toBe("done");
    expect(inFolder(b)).toEqual([...files.slice(1), late].map(shaOf).sort());
    expect(existsSync(join(a, FOLDER))).toBe(false);
  });
  it("a file that is not whole stops it, with nothing removed; moving again carries on", async () => {
    const sha = shaOf(files[1]), at = H.find(sha)!;
    writeFileSync(at, "spoilt");
    const m = await H.moveHere({ dir: b, bytes: 4 * MB });
    expect(m.state).toBe("failed");
    expect(m.why).toMatch(/not the bytes/);
    expect(H.hereOffer()!.dir).toBe(a);
    expect(inFolder(a)).toEqual(all());
    writeFileSync(at, files[1]);
    expect((await H.moveHere({ dir: b, bytes: 4 * MB })).state).toBe("done");
    expect(inFolder(b)).toEqual(all());
  });
  it("a spoilt copy already in the new folder is written again", async () => {
    const d = new DiskStore(b), sha = shaOf(files[0]);
    mkdirSync(join(d.root, sha.slice(0, 2)), { recursive: true }); writeFileSync(d.path(sha), "half of it");
    expect((await H.moveHere({ dir: b, bytes: 4 * MB })).state).toBe("done");
    expect(shaOf(readFileSync(d.path(sha)))).toBe(sha);
  });
  it("the new drive pulled out stops it", async () => {
    const { done } = H.startMove({ dir: b, bytes: 4 * MB });
    rmSync(b, { recursive: true });
    expect((await done).state).toBe("failed");
    expect(H.hereOffer()!.dir).toBe(a);
    expect(inFolder(a)).toEqual(all());
  });
  it("stopped by hand: what was copied is cleared, and no other starts until it has been", async () => {
    const { done } = H.startMove({ dir: b, bytes: 4 * MB });
    H.stopMove();
    expect(() => H.startMove({ dir: b, bytes: 4 * MB })).toThrow(/still stopping/);
    expect((await done).state).toBe("stopped");
    expect(existsSync(join(b, FOLDER))).toBe(false);
    expect(inFolder(a)).toEqual(all());
    expect((await H.moveHere({ dir: b, bytes: 4 * MB })).state).toBe("done");
  });
  it("refuses the same folder, one inside the other, and too small an offer", () => {
    expect(() => H.startMove({ dir: a, bytes: 4 * MB })).toThrow(/in now/);
    const inside = join(a, FOLDER, "inner"); mkdirSync(inside);
    expect(() => H.startMove({ dir: inside, bytes: 4 * MB })).toThrow(/inside/);
    expect(() => H.startMove({ dir: join(b, "nope"), bytes: 4 * MB })).toThrow(/no such folder/);
    const big = bytesOf(1_100_000, "big");
    return keep(big, "big.bin").then(() => expect(() => H.startMove({ dir: b, bytes: MB })).toThrow(/as much room/));
  });
  it("an offer taken back with nowhere for its files to go can still be moved, and is never left behind", async () => {
    H.setHere(null);
    expect(() => H.setHere({ dir: b, bytes: 4 * MB })).toThrow(/still holds files/);
    expect((await H.moveHere({ dir: b, bytes: 4 * MB })).state).toBe("done");
    expect(H.view()).toMatchObject({ safe: 3, capacity: 4 * MB });
  });
  it("C-783: a hub restarted while its offer is being taken back still has the files", async () => {
    H.setHere(null);
    const again = new Hoard(store, stage);
    again.replan();
    expect(again.view()).toMatchObject({ capacity: 0, blobs: 3, safe: 3 });
    expect(again.find(shaOf(files[0]))).toContain(a);
    expect(again.view().nodes[0]).toMatchObject({ here: true, state: "retiring", has: 3 });
    again.setHere({ dir: a, bytes: 2 * MB });                             // offered again after all
    expect(new Hoard(store, stage).view()).toMatchObject({ capacity: 2 * MB, safe: 3 });
    // and once its files are gone the folder is let go for good
    again.setHere(null);
    store.db.prepare("DELETE FROM hoard_files").run();
    again.replan();
    expect(new Hoard(store, stage).view().nodes).toEqual([]);
  });
});
