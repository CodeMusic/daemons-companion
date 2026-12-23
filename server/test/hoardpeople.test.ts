// C-577: THE PEOPLE in THE HOARD's pictures (hoard/people.ts) -- what the hub keeps of a reading, and who may ask.
// The rule is THE HOARD's own: a person is shown only from pictures the asker may read, so grouping never tells anyone
// that a picture they cannot read exists, or who is in it. A name is the namer's own. A face's direction (its
// embedding) is kept on the hub with its picture, is never handed out, and is forgotten when the picture is.
import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Store } from "../src/shared/db.js";
import { Hoard } from "../src/hoard/hoard.js";
import { embSaid } from "../src/hoard/faces.js";
import { People, type Readers } from "../src/hoard/people.js";
import type { Who } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "hoard-people-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const ada: Who = { key: "kaaaaaaaaaaaa", name: "Ada" }, ben: Who = { key: "kbbbbbbbbbbbb", name: "Ben" };

// a stand-in reader: each picture's bytes say who is in it ("gran", "gran+wren", "nobody"); a person is an axis
const AXIS: Record<string, number> = { gran: 0, wren: 1, otto: 2 };
const said = (who: string, i: number) => {
  const emb = new Float32Array(8); emb[AXIS[who]] = 1; emb[7] = 0.05 * i;
  return { x: 0.1 + 0.3 * i, y: 0.2, w: 0.2 + 0.1 * i, h: 0.25, det: 0.9, emb: embSaid(emb), mouth: { x: 0.2 + 0.3 * i, y: 0.4, w: 0.08, chin: 0.07 } };
};
function rig(name: string, o: { reader?: boolean } = {}) {
  const store = new Store(":memory:"), H = new Hoard(store, join(tmp, name));
  H.setHere({ dir: mkdtempSync(join(tmp, `${name}-drive-`)), bytes: 50e6, kind: "extend" });
  const calls = { squares: 0, jobs: [] as string[][] };
  const opens = { heic: false };                                           // whether this machine's ffmpeg opens a phone's HEIC
  const readers: Readers = {
    ffmpeg: async (_args, ins, outs) => {
      calls.squares++;
      if (String(readFileSync(ins.photo)).startsWith("heic") && !opens.heic) throw new Error("Invalid data found when processing input");   // as ffmpeg says of a picture it cannot open
      writeFileSync(outs.square, readFileSync(ins.photo));
    },
    faces: o.reader === false ? null : async (pictures, output) => {
      calls.jobs.push(Object.keys(pictures));
      const out: Record<string, unknown> = {};
      for (const [n, p] of Object.entries(pictures)) {
        const who = String(readFileSync(p)).split("#")[0];
        out[n] = { faces: who === "nobody" ? [] : who.split("+").map((w, i) => said(w, i)) };
      }
      writeFileSync(output, JSON.stringify({ model: "stand-in", pictures: out }));
      return "seer";
    },
  };
  const P = new People(H, store, join(tmp, `${name}-work`), readers);
  const put = async (who: Who, name: string, inIt: string, share = "me") =>
    (await H.take(Readable.from([Buffer.from(`${inIt}#${name}`)]), { name, share }, who)).file;
  return { H, P, put, calls, store, opens };
}

describe("THE PEOPLE in your pictures (C-577)", () => {
  it("reads the pictures you may read, once each, and groups who is in them", async () => {
    const { P, put, calls } = rig("a");
    const one = await put(ada, "one.jpg", "gran"), two = await put(ada, "two.jpg", "gran+wren"), three = await put(ada, "three.png", "nobody");
    await put(ada, "notes.txt", "gran");                                   // not a picture: never shown to the reader
    expect(P.people(ada)).toMatchObject({ people: [], unread: 3, read: 0, able: true, reading: false });
    await P.readAll(ada);
    const r = P.people(ada);
    expect(r).toMatchObject({ unread: 0, read: 3, reading: false });
    expect(r.people.map((p) => [p.count, p.files.slice().sort()])).toEqual([[2, [one.id, two.id].sort()], [1, [two.id]]]);   // gran in two, wren in one
    expect(r.people[0].face).toMatchObject({ file: expect.any(String), x: expect.any(Number), w: expect.any(Number) });
    expect([one.id, two.id]).toContain(r.people[0].face.file);
    expect(calls.jobs.flat().length).toBe(3);                              // the text file was never sent
    expect(three.id).toBeTruthy();
    await P.readAll(ada);
    expect(calls.jobs.flat().length).toBe(3);                              // nothing is read twice
  });
  it("never hands out a face's embedding", async () => {
    const { P, put } = rig("b");
    await put(ada, "one.jpg", "gran");
    await P.readAll(ada);
    const text = JSON.stringify(P.people(ada));
    expect(text).not.toMatch(/emb/);
    expect(text).not.toContain(said("gran", 0).emb.slice(0, 12));
  });
  it("shows a person only from pictures the asker may read", async () => {
    const { P, put } = rig("c");
    const hers = await put(ada, "hers.jpg", "gran+otto"), shared = await put(ada, "shared.jpg", "gran", "household");
    const his = await put(ben, "his.jpg", "wren");
    await P.readAll(ada); await P.readAll(ben);
    const forAda = P.people(ada), forBen = P.people(ben);
    expect(forAda.people.map((p) => p.count)).toEqual([2, 1]);             // gran (hers, shared) and otto (hers)
    expect(forAda.people.flatMap((p) => p.files)).not.toContain(his.id);
    // Ben reads the shared picture and his own: he is shown gran once and wren once -- nothing of Ada's private picture
    expect(forBen.people.map((p) => p.files)).toEqual(expect.arrayContaining([[shared.id], [his.id]]));
    expect(forBen.people.length).toBe(2);
    expect(JSON.stringify(forBen)).not.toContain(hers.id);
    expect(JSON.stringify(forBen)).not.toContain(hers.sha);
    expect(forBen.read).toBe(2);
  });
  it("reading asks only for the asker's own readable pictures", async () => {
    const { P, put, calls } = rig("d");
    await put(ada, "hers.jpg", "gran"); await put(ben, "his.jpg", "wren");
    await P.readAll(ben);
    expect(calls.jobs.flat().length).toBe(1);
    expect(P.people(ada)).toMatchObject({ unread: 1, read: 0 });
  });
  it("a name is given to a face, follows it, and is the namer's own", async () => {
    const { P, put } = rig("e");
    await put(ada, "one.jpg", "gran", "household");
    await P.readAll(ada);
    const id = P.people(ada).people[0].id;
    P.name(ada, id, "  Gran  ");
    expect(P.people(ada).people[0].label).toBe("Gran");
    expect(P.people(ben).people[0].label).toBe("");                        // Ben has not named her
    P.name(ben, id, "Nana");
    expect(P.people(ada).people[0].label).toBe("Gran");
    expect(P.people(ben).people[0].label).toBe("Nana");
    await put(ada, "another.jpg", "gran", "household");                    // another picture of her arrives
    await P.readAll(ada);
    expect(P.people(ada).people[0]).toMatchObject({ label: "Gran", count: 2 });
    P.name(ada, P.people(ada).people[0].id, "");                           // a name taken back
    expect(P.people(ada).people[0].label).toBe("");
  });
  it("refuses a name for a face the namer cannot see", async () => {
    const { P, put } = rig("f");
    await put(ada, "hers.jpg", "gran");
    await P.readAll(ada);
    const id = P.people(ada).people[0].id;
    expect(() => P.name(ben, id, "Stranger")).toThrow(/no such person/);
    expect(() => P.name(ada, "not-a-face", "x")).toThrow(/no such person/);
  });
  it("gives a picture's mouth from its largest face, and none for a picture without one", async () => {
    const { P, put } = rig("g");
    const two = await put(ada, "two.jpg", "gran+wren"), none = await put(ada, "none.jpg", "nobody");
    await P.readAll(ada);
    expect(P.mouth(two.sha)).toEqual({ x: 0.5, y: 0.4, w: 0.08, chin: 0.07 });   // wren's box is the larger
    expect(P.mouth(none.sha)).toBeNull();
    expect(P.wasRead(none.sha)).toBe(true);
    expect(P.wasRead("0".repeat(64))).toBe(false);
  });
  it("asked for a picture's mouth before it was read, reads that one picture now if a reader is here", async () => {
    const { P, put, calls } = rig("m");
    const one = await put(ada, "one.jpg", "gran+wren");
    const square = join(tmp, "m-square.jpg"); writeFileSync(square, "gran+wren#square");
    expect(await P.mouthFor(one.sha, square)).toEqual({ x: 0.5, y: 0.4, w: 0.08, chin: 0.07 });
    expect(calls.jobs).toEqual([["p0"]]);                                  // the one picture, as the square it was handed
    expect(calls.squares).toBe(0);                                         // not squared again
    expect(P.people(ada)).toMatchObject({ read: 1, unread: 0 });           // and so it is read, for THE PEOPLE too
    expect(await P.mouthFor(one.sha, square)).toEqual({ x: 0.5, y: 0.4, w: 0.08, chin: 0.07 });
    expect(calls.jobs.length).toBe(1);                                     // known now: not read twice
  });
  it("has no mouth to give when no reader is here, or the reader fails", async () => {
    const none = rig("n", { reader: false });
    const a = await none.put(ada, "one.jpg", "gran");
    expect(await none.P.mouthFor(a.sha, join(tmp, "nowhere.jpg"))).toBeNull();
    const broken = rig("o");
    const b = await broken.put(ada, "one.jpg", "gran");
    broken.P.readers.faces = async () => { throw new Error("its model would not load"); };
    expect(await broken.P.mouthFor(b.sha, join(tmp, "nowhere.jpg"))).toBeNull();
    expect(broken.P.wasRead(b.sha)).toBe(false);
  });
  it("a picture that cannot be opened is set aside and the rest are read", async () => {
    const { P, put, calls, opens } = rig("p");
    await put(ada, "a.jpg", "gran"); await put(ada, "phone.heic.jpg", "heic"); await put(ada, "c.jpg", "wren");
    await P.readAll(ada);
    const r = P.people(ada);
    expect(r).toMatchObject({ read: 2, unread: 0, unopened: 1, error: "", reading: false });
    expect(r.people.map((p) => p.count)).toEqual([1, 1]);                  // gran and wren were read all the same
    expect(calls.jobs).toEqual([["p0", "p1"]]);                            // the reader was shown only the two that opened, plainly named
    // asked again, it is tried again -- and read, once a machine that opens it is here
    await P.readAll(ada);
    expect(P.people(ada)).toMatchObject({ read: 2, unopened: 1 });
    opens.heic = true;
    await P.readAll(ada);
    expect(P.people(ada)).toMatchObject({ read: 3, unread: 0, unopened: 0 });
  });
  it("pictures that all fail to open leave the reader unasked, and stop nothing", async () => {
    const { P, put, calls } = rig("q");
    await put(ada, "phone.jpg", "heic");
    await P.readAll(ada);
    expect(calls.jobs).toEqual([]);
    expect(P.people(ada)).toMatchObject({ read: 0, unread: 0, unopened: 1, error: "" });
  });
  it("forgets a picture's faces, and the names given to them, when the picture is gone for good", async () => {
    const { H, P, put, store } = rig("h");
    const one = await put(ada, "one.jpg", "gran");
    await P.readAll(ada);
    P.name(ada, P.people(ada).people[0].id, "Gran");
    const count = () => (store.db.prepare("SELECT (SELECT COUNT(*) FROM hoard_faces) + (SELECT COUNT(*) FROM hoard_face_names) + (SELECT COUNT(*) FROM hoard_faces_read) AS n").get() as { n: number }).n;
    expect(count()).toBe(3);
    H.remove(one.id, ada);                                                 // it waits in RECENTLY DELETED: still kept
    P.tidy();
    expect(count()).toBe(3);
    store.db.prepare("DELETE FROM hoard_files WHERE id = ?").run(one.id);  // and then it is let go
    P.tidy();
    expect(count()).toBe(0);
  });
  it("with no face reader here it says so, and reads nothing", async () => {
    const { P, put } = rig("i", { reader: false });
    await put(ada, "one.jpg", "gran");
    expect(P.people(ada)).toMatchObject({ able: false, unread: 1 });
    await expect(P.readAll(ada)).rejects.toThrow(/no face reader/);
  });
  it("a reader that fails leaves the pictures unread and says why; the next ask tries again", async () => {
    const { P, put, calls } = rig("j");
    await put(ada, "one.jpg", "gran");
    const real = P.readers.faces!;
    P.readers.faces = async () => { throw new Error("its model would not load"); };
    await P.readAll(ada);
    expect(P.people(ada)).toMatchObject({ unread: 1, read: 0, error: "its model would not load" });
    P.readers.faces = real;
    await P.readAll(ada);
    expect(P.people(ada)).toMatchObject({ unread: 0, read: 1, error: "" });
    expect(calls.jobs.length).toBe(1);
  });
  it("reads many pictures a few at a time", async () => {
    const { P, put, calls } = rig("k");
    for (let i = 0; i < 19; i++) await put(ada, `p${i}.jpg`, i % 2 ? "gran" : "wren");
    await P.readAll(ada);
    expect(calls.jobs.map((j) => j.length)).toEqual([8, 8, 3]);
    expect(P.people(ada).people.map((p) => p.count).sort()).toEqual([10, 9].sort());
  });
});
