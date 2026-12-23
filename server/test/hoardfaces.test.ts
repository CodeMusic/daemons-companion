// C-577 (the user, 2026-11-26: "faces grouped across a set"): the faces a reader found in THE HOARD's pictures, grouped
// into people by arithmetic alone (hoard/faces.ts). The reader (a model on a node of THE MESH) says where each face is,
// where its mouth is, and gives a direction that is nearly the same for one person's face in any picture; which faces
// are one person is decided here, the same way every time, and a name given to a face stays with whoever that is.
import { describe, expect, it } from "vitest";
import { SAME, SURE, cosine, embOf, embSaid, group, mouthOfFaces, named, readFaces, type Face } from "../src/hoard/faces.js";

// a face pointing mostly along one axis: the same person is the same axis with a little noise
const face = (key: string, axis: number, o: Partial<Face> & { noise?: number[] } = {}): Face => {
  const emb = [0, 0, 0, 0, 0, 0];
  emb[axis] = 1;
  (o.noise ?? []).forEach((v, i) => { emb[i] += v; });
  return { key, emb: new Float32Array(emb), x: 0.4, y: 0.3, w: 0.2, h: 0.25, det: 0.9, mouth: { x: 0.5, y: 0.5, w: 0.1, chin: 0.09 }, ...o };
};

describe("which faces are one person (C-577)", () => {
  it("measures how alike two faces are, whatever their length", () => {
    expect(cosine(new Float32Array([1, 0]), new Float32Array([3, 0]))).toBeCloseTo(1);
    expect(cosine(new Float32Array([1, 0]), new Float32Array([0, 2]))).toBeCloseTo(0);
    expect(cosine(new Float32Array([1, 0]), new Float32Array([0, 0]))).toBe(0);          // nothing to compare
    expect(cosine(new Float32Array([1, 0]), new Float32Array([1, 0, 0]))).toBe(0);       // two readers' faces are never compared
  });
  it("puts one person's faces together and another's apart", () => {
    const people = group([face("a:0", 0), face("b:0", 1), face("c:0", 0, { noise: [0, 0.3] }), face("d:1", 1, { noise: [0.2] })]);
    expect(people.map((p) => p.faces)).toEqual([["a:0", "c:0"], ["b:0", "d:1"]]);
    expect(people.map((p) => p.id)).toEqual(["a:0", "b:0"]);                             // a person is known by their first face
  });
  // faces with chosen likenesses: one person's faces are `c` alike to each other (a shared part and a part of each one's
  // own); a look-alike is `d` alike to every one of them. Measured with the real model, 2026-12-22: one made-up person in
  // genuinely different pictures 0.52 to 0.55; a different, look-alike made-up person 0.43 to 0.45; real strangers 0.21 at most
  const alikeSet = (n: number, c: number, d: number) => {
    const dims = n + 2, of = (xs: [number, number][]) => { const e = new Float32Array(dims); for (const [i, v] of xs) e[i] = v; return e; };
    const ones = Array.from({ length: n }, (_, i) => ({ ...face(`p${i}:0`, 0), emb: of([[0, Math.sqrt(c)], [i + 1, Math.sqrt(1 - c)]]) }));
    const a = d / Math.sqrt(c), other = { ...face("z:0", 0), emb: of([[0, a], [n + 1, Math.sqrt(1 - a * a)]]) };
    return { ones, other };
  };
  it("takes one person's faces from different pictures as one, and a look-alike as someone else", () => {
    const { ones, other } = alikeSet(2, 0.55, 0.45);
    expect(cosine(ones[0].emb, ones[1].emb)).toBeCloseTo(0.55);
    expect(cosine(ones[0].emb, other.emb)).toBeCloseTo(0.45);
    expect(group([...ones, other]).map((p) => p.faces)).toEqual([["p0:0", "p1:0"], ["z:0"]]);
  });
  it("does not fold a look-alike into a person because that person has many pictures", () => {
    // four pictures of one person, 0.55 alike; a look-alike 0.45 alike to each. Measured against the four TOGETHER (their
    // average direction) the look-alike would seem 0.55 alike; it is 0.45 alike to each of them, and that is what counts
    const { ones, other } = alikeSet(4, 0.55, 0.45);
    expect(group([...ones, other]).map((p) => p.faces.length)).toEqual([4, 1]);
    expect(group([other, ...ones].reverse()).map((p) => p.faces.length)).toEqual([4, 1]);
  });
  it("gives the same people whatever order the faces come in", () => {
    const faces = [face("a:0", 0), face("b:0", 1), face("c:0", 0, { noise: [0, 0.3] }), face("d:0", 2), face("e:0", 1, { noise: [0.1, 0, 0.2] })];
    const one = group(faces), two = group([...faces].reverse()), three = group([faces[3], faces[0], faces[4], faces[2], faces[1]]);
    expect(two).toEqual(one);
    expect(three).toEqual(one);
  });
  it("joins two groups that turn out to be one person once the faces between them are seen", () => {
    // a and c alone are not alike enough; b stands between them
    const a = face("a:0", 0), b = face("b:0", 0, { noise: [0, 0.75] }), c = face("c:0", 0, { noise: [0, 1.6] });
    expect(cosine(a.emb, c.emb)).toBeLessThan(SAME + 0.15);
    expect(group([a, c], 0.6).length).toBe(2);
    expect(group([a, b, c], 0.6).map((p) => p.faces)).toEqual([["a:0", "b:0", "c:0"]]);
    // and when the face between them is the last to be looked at: the two groups it joins become one
    const last = group([face("a:0", 0), face("b:0", 0, { noise: [0, 1.6] }), face("c:0", 0, { noise: [0, 0.75] })], 0.6);
    expect(last.map((p) => p.faces)).toEqual([["a:0", "b:0", "c:0"]]);
  });
  it("leaves out a face the reader was not sure of, and one with no direction", () => {
    const people = group([face("a:0", 0), face("b:0", 0, { det: SURE - 0.1 }), face("c:0", 0, { emb: new Float32Array(6) })]);
    expect(people).toEqual([{ id: "a:0", faces: ["a:0"] }]);
  });
  it("biggest group first, then by their first face", () => {
    const people = group([face("z:0", 2), face("a:0", 0), face("b:0", 1), face("c:0", 1, { noise: [0.1] }), face("d:0", 1, { noise: [0, 0, 0.1] })]);
    expect(people.map((p) => `${p.id}x${p.faces.length}`)).toEqual(["b:0x3", "a:0x1", "z:0x1"]);
  });
});

describe("a name stays with whoever it was given to (C-577)", () => {
  it("a group takes the name given to any face in it; an unnamed group has none", () => {
    const people = group([face("a:0", 0), face("b:0", 1), face("c:0", 0, { noise: [0, 0.2] })]);
    expect(named(people, { "c:0": "GRAN" })).toEqual([{ id: "a:0", faces: ["a:0", "c:0"], label: "GRAN" }, { id: "b:0", faces: ["b:0"], label: "" }]);
  });
  it("the name follows the face into whatever group it is in later", () => {
    const before = named(group([face("b:0", 0)]), { "b:0": "GRAN" });
    const after = named(group([face("a:0", 0, { noise: [0, 0.1] }), face("b:0", 0)]), { "b:0": "GRAN" });   // an earlier picture is added
    expect(before[0]).toMatchObject({ id: "b:0", label: "GRAN" });
    expect(after[0]).toMatchObject({ id: "a:0", faces: ["a:0", "b:0"], label: "GRAN" });
  });
  it("two names in one group: the earlier face's", () => {
    const people = group([face("a:0", 0), face("b:0", 0, { noise: [0, 0.1] })]);
    expect(named(people, { "b:0": "LATER", "a:0": "FIRST" })[0].label).toBe("FIRST");
  });
});

describe("the mouth of a picture, from its faces (C-577)", () => {
  it("is the largest face's", () => {
    const small = face("a:0", 0, { w: 0.1, h: 0.1, mouth: { x: 0.2, y: 0.2, w: 0.05, chin: 0.04 } });
    const big = face("a:1", 1, { w: 0.4, h: 0.5, mouth: { x: 0.6, y: 0.7, w: 0.2, chin: 0.15 } });
    expect(mouthOfFaces([small, big])).toEqual({ x: 0.6, y: 0.7, w: 0.2, chin: 0.15 });
  });
  it("is nothing when no face has one", () => {
    expect(mouthOfFaces([])).toBeNull();
    expect(mouthOfFaces([face("a:0", 0, { mouth: null })])).toBeNull();
    expect(mouthOfFaces([face("a:0", 0, { det: 0.1 })])).toBeNull();                       // a face it was not sure of is no face
  });
});

describe("what the reader said, read strictly (C-577)", () => {
  const emb = embSaid(new Float32Array([0.5, -0.25, 1, 0, 0, 0, 0, 0]));
  const said = { model: "buffalo_l", pictures: { p0: { w: 720, h: 720, faces: [{ x: 0.4, y: 0.3, w: 0.2, h: 0.25, det: 0.93, emb, mouth: { x: 0.5, y: 0.52, w: 0.09, chin: 0.08 } }] }, p1: { w: 720, h: 720, faces: [] } } };
  it("carries an embedding as text and back, bit for bit", () => {
    expect([...embOf(emb)]).toEqual([0.5, -0.25, 1, 0, 0, 0, 0, 0]);
    expect(() => embOf("not base64 of floats")).toThrow();
    expect(() => embOf(Buffer.from([1, 2, 3]).toString("base64"))).toThrow(/embedding/);
  });
  it("reads each picture's faces: where, how sure, the mouth, the direction", () => {
    const r = readFaces(said);
    expect(r.model).toBe("buffalo_l");
    expect(Object.keys(r.pictures)).toEqual(["p0", "p1"]);
    expect(r.pictures.p1).toEqual([]);
    expect(r.pictures.p0[0]).toMatchObject({ x: 0.4, y: 0.3, w: 0.2, h: 0.25, det: 0.93, mouth: { x: 0.5, y: 0.52, w: 0.09, chin: 0.08 } });
    expect(r.pictures.p0[0].emb.length).toBe(8);
  });
  it("keeps a box inside the picture, and drops a mouth that is not there", () => {
    const r = readFaces({ model: "m", pictures: { p: { faces: [{ x: -0.1, y: 0.9, w: 0.5, h: 0.5, det: 2, emb, mouth: { x: "left" } }] } } });
    expect(r.pictures.p[0]).toMatchObject({ x: 0, y: 0.9, w: 0.5, h: 0.1, det: 1, mouth: null });
  });
  it("refuses what is not a reading: no pictures, a face with no direction, too many faces", () => {
    expect(() => readFaces(null)).toThrow(/reading/);
    expect(() => readFaces({ pictures: [] })).toThrow(/reading/);
    expect(() => readFaces({ model: "m", pictures: { p: { faces: [{ x: 0, y: 0, w: 1, h: 1, det: 1 }] } } })).toThrow(/embedding/);
    expect(() => readFaces({ model: "m", pictures: { p: { faces: Array.from({ length: 65 }, () => ({ x: 0, y: 0, w: 0.1, h: 0.1, det: 1, emb })) } } })).toThrow(/too many/);
  });
});
