// BRAIN: none -- arithmetic: which faces are one person, by how alike their directions are
// The hub's only: never imported by core.ts or routes.ts.
// C-577 (the user, 2026-11-26: "faces grouped across a set"): THE FACES of THE HOARD's pictures. A READER -- a face model
// on a node of THE MESH that has one (machine/procmesh.ts, the "faces" job; server/tools/faces_read.py) -- looks at a
// picture and says, for each face in it: where it is, where its mouth is, how sure it is that this is a face, and a
// DIRECTION (its embedding: a few hundred numbers that point nearly the same way for one person's face in any picture).
// Everything after that is arithmetic, and it is here:
//
//   ALIKE     how alike two faces are is the cosine between their directions: 1 the same way, 0 nothing in common
//   PEOPLE    faces are taken in the order of their keys; each joins the group it is most like, if that is at least
//             SAME, else it begins a group; then any two groups that have grown alike are joined. So the same faces
//             give the same people whatever order they were read in, and a person is known by their first face
//   A NAME    is given to a FACE, never to a group: groups are worked out again whenever they are asked for, and a
//             group carries the name of the earliest named face in it. So a name follows its face
//   THE MOUTH of a picture is its largest face's, where the reader put it from the face's own shape -- surer than the
//             seeing model's guess (psyche/photovoice.ts), which stays for a picture with no face
//
// It calls no model and keeps nothing: what is kept, and who may ask, is people.ts. Every number here is DRAFT.
import type { Mouth } from "../psyche/photovoice.js";

export type Face = {
  key: string;                    // which face of which picture: "<the picture's hash>:<its number there>"
  emb: Float32Array;              // its direction, as the reader gave it (not made unit length)
  x: number; y: number; w: number; h: number;   // its box, as fractions of the picture
  det: number;                    // how sure the reader was that it is a face, 0 to 1
  mouth: Mouth | null;
};
export type Person = { id: string; faces: string[] };
export type Reading = { model: string; pictures: Record<string, Omit<Face, "key">[]> };

/** Faces at least this alike are one person (the reader's own model: buffalo_l's w600k_r50). DRAFT, from what was
 *  measured with it on 2026-12-22: one made-up person in genuinely different pictures 0.52 to 0.55 alike; a different,
 *  look-alike made-up person 0.43 to 0.45 (0.42, the first number here, took those two for one); real strangers 0.21
 *  at most. A household's pictures are full of relatives, so the line is drawn on the careful side: a person shown
 *  twice can be seen and put right; two people shown as one cannot be told apart again */
export const SAME = 0.5;
/** a face the reader was less sure of than this is not counted: a blur, a face on a poster far away */
export const SURE = 0.5;
/** the most faces read from one picture (a crowd is not people the household knows) */
export const FACES_MOST = 64;

const length = (a: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s); };
/** how alike two faces are: the cosine between their directions. Faces from two readers (two lengths) are never alike */
export function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  const la = length(a), lb = length(b);
  if (!(la > 0) || !(lb > 0)) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot / (la * lb);
}
const unit = (a: Float32Array) => { const l = length(a), out = new Float32Array(a.length); if (l > 0) for (let i = 0; i < a.length; i++) out[i] = a[i] / l; return out; };

// A group keeps the sum of its faces' unit directions, so how alike a face (or another group) is to it ON AVERAGE --
// the mean of every pair's likeness -- is one multiplication. Not the likeness to the group's average direction: that
// number grows with the size of the group, and folded a look-alike into whoever had the most pictures.
type Group = { keys: string[]; sum: Float32Array };
const dot = (a: Float32Array, b: Float32Array) => { if (a.length !== b.length) return 0; let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; };
const mostAlike = (groups: Group[], to: Float32Array, n: number, not = -1) => {
  let best = -1, alike = -Infinity;
  groups.forEach((g, i) => { if (i === not) return; const c = dot(g.sum, to) / (g.keys.length * n); if (c > alike) { alike = c; best = i; } });
  return { best, alike };
};

/** the people among these faces: biggest group first, then by their first face */
export function group(faces: Face[], same = SAME): Person[] {
  const counted = faces.filter((f) => f.det >= SURE && length(f.emb) > 0).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const groups: Group[] = [];
  for (const f of counted) {
    const u = unit(f.emb), { best, alike } = mostAlike(groups, u, 1);
    if (best >= 0 && alike >= same) { const g = groups[best]; g.keys.push(f.key); for (let i = 0; i < u.length; i++) g.sum[i] += u[i]; }
    else groups.push({ keys: [f.key], sum: u });
  }
  // two groups that have grown alike are one person: joined, the most alike pair first, until none are
  for (;;) {
    let a = -1, b = -1, alike = same;
    for (let i = 0; i < groups.length; i++) {
      const m = mostAlike(groups, groups[i].sum, groups[i].keys.length, i);
      if (m.best > i && m.alike >= alike) { a = i; b = m.best; alike = m.alike; }
    }
    if (a < 0) break;
    const into = groups[a], from = groups[b];
    into.keys = [...into.keys, ...from.keys].sort();
    for (let i = 0; i < into.sum.length; i++) into.sum[i] += from.sum[i];
    groups.splice(b, 1);
  }
  return groups.map((g) => ({ id: g.keys[0], faces: g.keys }))
    .sort((p, q) => q.faces.length - p.faces.length || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
}

/** each group with the name given to a face in it: the earliest named face's, or none */
export function named(people: Person[], labels: Record<string, string>): (Person & { label: string })[] {
  return people.map((p) => ({ ...p, label: labels[p.faces.find((k) => labels[k]) ?? ""] ?? "" }));
}

/** the mouth of a picture, from its faces: the largest face's the reader was sure of */
export function mouthOfFaces(faces: Pick<Face, "w" | "h" | "det" | "mouth">[]): Mouth | null {
  const sure = faces.filter((f) => f.det >= SURE && f.mouth).sort((a, b) => b.w * b.h - a.w * a.h);
  return sure[0]?.mouth ?? null;
}

// ---- what the reader said ----
/** a direction as text: its numbers' own bytes (32-bit, the way every machine here keeps them), in base64 */
export const embSaid = (emb: Float32Array) => Buffer.from(emb.buffer, emb.byteOffset, emb.byteLength).toString("base64");
export function embOf(text: string): Float32Array {
  const b = Buffer.from(String(text ?? ""), "base64");
  if (b.length < 16 || b.length % 4 !== 0 || b.toString("base64").replace(/=+$/, "") !== String(text).replace(/=+$/, ""))
    throw new Error("that is not a face's embedding");
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
const part = (v: unknown, most = 1) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(most, n)) : NaN; };
const round = (n: number) => Math.round(n * 1e6) / 1e6;
function mouthSaid(m: unknown): Mouth | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>, x = part(o.x), y = part(o.y), w = part(o.w, 0.8), chin = part(o.chin, 0.6);
  return [x, y, w, chin].some(Number.isNaN) || !(w > 0) || !(chin > 0) ? null : { x, y, w, chin };
}
/** the reader's answer, read strictly: every picture it was shown, each face's box kept inside the picture */
export function readFaces(said: unknown): Reading {
  const s = said as { model?: unknown; pictures?: unknown } | null;
  if (!s || typeof s !== "object" || !s.pictures || typeof s.pictures !== "object" || Array.isArray(s.pictures)) throw new Error("that is not a reading of faces");
  const pictures: Reading["pictures"] = {};
  for (const [name, p] of Object.entries(s.pictures as Record<string, { faces?: unknown }>)) {
    const faces = Array.isArray(p?.faces) ? p.faces : null;
    if (!faces) throw new Error("that is not a reading of faces");
    if (faces.length > FACES_MOST) throw new Error("too many faces in one picture");
    pictures[name] = faces.map((f: Record<string, unknown>) => {
      if (typeof f?.emb !== "string") throw new Error("a face came without its embedding");
      const x = part(f.x), y = part(f.y);
      if (Number.isNaN(x) || Number.isNaN(y)) throw new Error("a face came without its place");
      const w = Math.min(part(f.w) || 0, 1 - x), h = Math.min(part(f.h) || 0, 1 - y);
      return { x, y, w: round(w), h: round(h), det: part(f.det) || 0, mouth: mouthSaid(f.mouth), emb: embOf(f.emb) };
    });
  }
  return { model: String(s.model ?? "").slice(0, 60), pictures };
}
