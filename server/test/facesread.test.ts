// C-577: the face reader a node of THE MESH runs (server/tools/faces_read.py) and how the node calls it
// (machine/facesrun.ts). The model itself is only on a machine that has one; what is tried here is everything around it:
// that the node names nothing but the job's own pictures, and that the reader's own arithmetic -- a mouth from a face's
// landmarks, a box as fractions of the picture -- is right. It runs the script's real functions with this machine's python.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { FACES_SCRIPT, facesArgv } from "../src/machine/facesrun.js";
import { readFaces } from "../src/hoard/faces.js";

const PY = ["python3", "/usr/bin/python3"].find((p) => { try { execFileSync(p, ["-c", "import json, base64, struct"], { stdio: "ignore" }); return true; } catch { return false; } });
// run a few lines of python with the reader loaded as a module (its model is not loaded: main() is not called)
const py = (lines: string) => JSON.parse(execFileSync(PY!, ["-c",
  `import importlib.util, json\nspec = importlib.util.spec_from_file_location("faces_read", ${JSON.stringify(FACES_SCRIPT)})\nm = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(m)\n${lines}`], { encoding: "utf8" }));

describe("how a node calls its face reader (C-577)", () => {
  it("runs its own script on the job's pictures and nothing else", () => {
    expect(FACES_SCRIPT).toMatch(/server\/tools\/faces_read\.py$/);
    expect(facesArgv({ p0: "/work/in-p0", p1: "/work/in-p1" }, "/work/out-faces")).toEqual([FACES_SCRIPT, "--out", "/work/out-faces", "p0=/work/in-p0", "p1=/work/in-p1"]);
  });
  it("refuses a picture whose name is not plain", () => {
    expect(() => facesArgv({ "--out": "/x" }, "/o")).toThrow(/plainly named/);
    expect(() => facesArgv({ "a=b": "/x" }, "/o")).toThrow(/plainly named/);
    expect(() => facesArgv({}, "/o")).toThrow(/plainly named/);
  });
});

describe.skipIf(!PY)("the reader's own arithmetic (C-577)", () => {
  it("places a mouth from a face's landmarks, as fractions of the picture", () => {
    // lips around (360, 500) in a 720 x 720 picture; the mouth's corners 80 apart, level; the face's box ends at 590
    const m = py(`lips = [[320, 490], [400, 490], [320, 510], [400, 510]]\nprint(json.dumps(m.mouth_of(lips, [320, 500], [400, 500], 590, 720, 720)))`);
    expect(m.x).toBeCloseTo(0.5); expect(m.y).toBeCloseTo(500 / 720);
    expect(m.w).toBeCloseTo(80 / 720); expect(m.chin).toBeCloseTo(90 / 720); expect(m.ang).toBeCloseTo(0);
  });
  it("says a tilted mouth's tilt, and never a chin above the mouth", () => {
    const m = py(`print(json.dumps(m.mouth_of([[100, 100], [200, 200]], [100, 100], [200, 200], 120, 400, 400)))`);
    expect(m.ang).toBeCloseTo(Math.PI / 4);
    expect(m.chin).toBeGreaterThan(0);
  });
  it("says a face the way the hub reads one: its box inside the picture, its direction as text", () => {
    const said = py(`import base64, struct\nemb = struct.pack("<8f", 0.5, -0.25, 1, 0, 0, 0, 0, 0)\nface = m.face_said([-20, 100, 300, 800], 0.93, emb, {"x": 0.2, "y": 0.6, "w": 0.1, "chin": 0.1, "ang": 0}, 720, 720)\nprint(json.dumps({"model": "t", "pictures": {"p0": {"w": 720, "h": 720, "faces": [face]}}}))`);
    const r = readFaces(said);                                             // the hub's own strict reading takes it
    expect(r.pictures.p0[0]).toMatchObject({ x: 0, y: 100 / 720, det: 0.93 });
    expect(r.pictures.p0[0].w).toBeCloseTo(300 / 720, 5);
    expect(r.pictures.p0[0].y + r.pictures.p0[0].h).toBeLessThanOrEqual(1.000001);
    expect([...r.pictures.p0[0].emb]).toEqual([0.5, -0.25, 1, 0, 0, 0, 0, 0]);
  });
  it("names each picture from its argument, and refuses one it was not given plainly", () => {
    expect(py(`print(json.dumps(m.named(["p0=/a/b.jpg", "p1=/c=d.jpg"])))`)).toEqual({ p0: "/a/b.jpg", p1: "/c=d.jpg" });
    expect(() => py(`print(json.dumps(m.named(["../x=/a"])))`)).toThrow();
  });
});
