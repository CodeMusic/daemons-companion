// C-577: a speaking picture's mouth is where its face is. The seeing model guesses where a mouth is (and is asked for
// one even of a thing with no face); a face reader places it from the face's own shape. When the reader knows the
// picture, a making uses its mouth; otherwise the guess stands, as before.
import { afterAll, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Store } from "../src/shared/db.js";
import { Hoard } from "../src/hoard/hoard.js";
import { Makings, type Makers } from "../src/hoard/makings.js";
import { SIDE } from "../src/hoard/render.js";
import type { Who } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "hoard-mouth-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const ada: Who = { key: "kaaaaaaaaaaaa", name: "Ada" };
function tone(seconds: number, rate = 8000): Buffer {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0, "latin1"); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8, "latin1"); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36, "latin1"); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 6) * 20000), 44 + i * 2);
  return b;
}
const GUESS = { x: 0.5, y: 0.6, w: 0.2 }, FACE = { x: 0.41, y: 0.47, w: 0.09, chin: 0.08 };
function rig(name: string) {
  const store = new Store(":memory:"), H = new Hoard(store, join(tmp, name));
  H.setHere({ dir: mkdtempSync(join(tmp, `${name}-drive-`)), bytes: 50e6, kind: "extend" });
  const asked: { sha: string; squareThere: boolean }[] = [];
  const makers: Makers = {
    see: async () => JSON.stringify({ tag: "person", faces: 1, description: "A woman at a table.", colours: "amber", mood: "warm", mouth: GUESS }),
    write: async () => '{"persona":"A warm voice.","phrase":"Come and sit."}',
    speak: async () => tone(0.5),
    hear: async () => null,
    ffmpeg: async (_a, _i, outs) => { for (const [k, p] of Object.entries(outs)) writeFileSync(p, k === "pixels" ? Buffer.alloc(SIDE * SIDE * 3, 90) : Buffer.from(k)); },
    music: null,
    daemon: () => null,
  };
  const M = new Makings(H, store, join(tmp, `${name}-makings`), makers);
  const speak = async () => {
    const f = (await H.take(Readable.from([Buffer.from(`a picture ${Math.random()}`)]), { name: "her.jpg" }, ada)).file;
    const j = M.ask("magic", { of: f.id }, ada);
    await M.idle();
    const done = M.list(ada).jobs.find((x) => x.id === j.id)!;
    return { f, done, made: done.result ? H.list(ada).find((x) => x.id === done.result)! : null };
  };
  const again = async (id: string) => { const j = M.ask("magic", { of: id }, ada); await M.idle(); const d = M.list(ada).jobs.find((x) => x.id === j.id)!; return H.list(ada).find((x) => x.id === d.result)!; };
  return { H, M, makers, speak, again, asked };
}

describe("a speaking picture's mouth (C-577)", () => {
  it("is its face's when a reader knows the picture, not the seeing model's guess", async () => {
    const r = rig("a");
    r.makers.mouth = async (sha, square) => { r.asked.push({ sha, squareThere: existsSync(square) }); return FACE; };
    const { f, made } = await r.speak();
    expect(made!.meta.mouth).toEqual(FACE);
    expect(r.asked).toEqual([{ sha: f.sha, squareThere: true }]);          // asked of this picture, with the square the reader would be shown
  });
  it("stays the seeing model's guess when the picture has no face, or no reader is here", async () => {
    const none = rig("b");
    none.makers.mouth = async () => null;
    expect((await none.speak()).made!.meta.mouth).toMatchObject(GUESS);
    const absent = rig("c");                                               // no mouth maker at all: as it always was
    expect((await absent.speak()).made!.meta.mouth).toMatchObject(GUESS);
  });
  it("a picture seen before takes its face's mouth once a reader knows it", async () => {
    const r = rig("d");
    const first = await r.speak();
    expect(first.made!.meta.mouth).toMatchObject(GUESS);
    r.makers.mouth = async () => FACE;
    expect((await r.again(first.f.id)).meta.mouth).toEqual(FACE);
  });
  it("a reader that fails does not stop the picture speaking", async () => {
    const r = rig("e");
    r.makers.mouth = async () => { throw new Error("its model would not load"); };
    const { done, made } = await r.speak();
    expect(done.state).toBe("done");
    expect(made!.meta.mouth).toMatchObject(GUESS);
  });
});
