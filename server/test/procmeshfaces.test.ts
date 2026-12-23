// C-577: THE MESH's "faces" job -- a picture's faces read by a node that has a face reader (its caps say "faces"). Like
// a build (C-541), it is work the hub cannot do itself: it waits for an able node, is never run on the hub, and a node
// that fails it hands it to another able one.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ProcMesh, FACES_PICTURES_MOST, nodeRuns } from "../src/machine/procmesh.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const dir = () => { const d = mkdtempSync(join(tmpdir(), "meshfaces-")); dirs.push(d); return d; };
const host = (mesh: ProcMesh, id: string, caps: string[]) => mesh.heard({ id, name: id, caps, cores: 10, speed: 5, load: 0 });
const pictures = (d: string, n = 2) => Object.fromEntries(Array.from({ length: n }, (_, i) => { const f = join(d, `p${i}.jpg`); writeFileSync(f, `picture ${i}`); return [`p${i}`, f]; }));

describe("what a node of THE MESH runs (C-577)", () => {
  it("only what its caps say, and for ffmpeg only files the job itself names", () => {
    expect(nodeRuns({ kind: "ffmpeg", args: ["-i", "@in:a", "@out:b"] }, ["ffmpeg"])).toBe(true);
    expect(nodeRuns({ kind: "ffmpeg", args: ["-i", "/etc/passwd", "@out:b"] }, ["ffmpeg"])).toBe(false);
    expect(nodeRuns({ kind: "ffmpeg", args: ["-i", "@in:a", "@out:b"] }, ["faces"])).toBe(false);
    expect(nodeRuns({ kind: "faces", args: [] }, ["ffmpeg", "faces"])).toBe(true);
    expect(nodeRuns({ kind: "faces", args: [] }, ["ffmpeg"])).toBe(false);          // it has no reader
    expect(nodeRuns({ kind: "faces", args: ["--anything"] }, ["faces"])).toBe(false);   // a faces job names nothing to run
    expect(nodeRuns({ kind: "build", args: ["pizero", "a".repeat(40), "gamehat"] }, ["ffmpeg", "faces"])).toBe(false);   // builds are the standalone server's
  });
});

describe("THE MESH's faces job (C-577)", () => {
  it("waits for a node with a face reader: the hub never runs it, and a node without one is not given it", async () => {
    const mesh = new ProcMesh(null, { speed: 1 }), d = dir(), out = join(d, "faces.json");
    host(mesh, "plain", ["ffmpeg"]);
    const p = mesh.faces(pictures(d), out, { title: "two pictures' faces" });
    expect(mesh.take("plain")).toBeNull();
    expect(mesh.take("hub")).toBeNull();
    host(mesh, "seer", ["ffmpeg", "faces"]);
    const j = mesh.take("seer")!;
    expect(j).toMatchObject({ kind: "faces", args: [] });                 // the hub names nothing to run: the node runs its own reader
    expect(Object.keys(j.inputs)).toEqual(["p0", "p1"]);
    expect(readFileSync(mesh.inputFile(j.id, "p1")!, "utf8")).toBe("picture 1");
    writeFileSync(mesh.outputPart(j.id, "seer", "faces")!, '{"model":"m","pictures":{}}');
    mesh.done(j.id, "seer", true);
    expect(await p).toBe("seer");
    expect(readFileSync(out, "utf8")).toBe('{"model":"m","pictures":{}}');
  });
  it("says whether a face reader is here now", () => {
    let now = 1_000_000;
    const mesh = new ProcMesh(null, { speed: 1, now: () => now });
    expect(mesh.able("faces")).toBe(false);
    host(mesh, "plain", ["ffmpeg"]);
    expect(mesh.able("faces")).toBe(false);
    host(mesh, "seer", ["faces"]);
    expect(mesh.able("faces")).toBe(true);
    now += 60_000;                                                        // it has not been heard from: not here
    expect(mesh.able("faces")).toBe(false);
  });
  it("a reader that fails hands it to another; with none left it fails, saying why", async () => {
    const mesh = new ProcMesh(null, { speed: 1 }), d = dir();
    host(mesh, "one", ["faces"]); host(mesh, "two", ["faces"]);
    const p = mesh.faces(pictures(d, 1), join(d, "o.json"), { title: "a picture's faces" });
    const a = mesh.take("one")!; mesh.done(a.id, "one", false, "its model would not load");
    expect(mesh.take("one")).toBeNull();
    const b = mesh.take("two")!; expect(b.id).toBe(a.id);
    mesh.done(b.id, "two", false, "nor here");
    await expect(p).rejects.toThrow("nor here");
  });
  it("refuses a job with no pictures, too many, or a name that is not plain", async () => {
    const mesh = new ProcMesh(null, { speed: 1 }), d = dir();
    await expect(mesh.faces({}, join(d, "o"), { title: "x" })).rejects.toThrow(/pictures/);
    await expect(mesh.faces(pictures(d, FACES_PICTURES_MOST + 1), join(d, "o"), { title: "x" })).rejects.toThrow(/pictures/);
    await expect(mesh.faces({ "../etc": join(d, "p0.jpg") }, join(d, "o"), { title: "x" })).rejects.toThrow(/pictures/);
  });
  it("a build is still only a builder's, and a faces job only a reader's", async () => {
    const mesh = new ProcMesh(null, { speed: 1 }), d = dir();
    host(mesh, "builder", ["build:pizero"]); host(mesh, "reader", ["faces"]);
    void mesh.build("pizero", "a".repeat(40), "gamehat", {}, { title: "a build" }).catch(() => {});
    void mesh.faces(pictures(d, 1), join(d, "o.json"), { title: "faces" }).catch(() => {});
    expect(mesh.take("reader")?.kind).toBe("faces");
    expect(mesh.take("reader")).toBeNull();
    expect(mesh.take("builder")?.kind).toBe("build");
    expect(mesh.take("builder")).toBeNull();
  });
});
