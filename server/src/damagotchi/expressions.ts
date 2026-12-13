// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-119 (the user, 2026-10-12): expressions on any daemon's sprite -- "it still is the base sprite, but it can overlay
// changes to the base sprite ... asleep, awake, and even expressions for after train/water/food events like happy ...
// that way we can apply it to any given daemon we bring from the game." No art is drawn for any daemon: every sprite
// DAEMONS exports shares one palette layout (0 clear, 1..5 the body from light to the outline, 6..10 a second ramp,
// 11..14 the routines' streaks), so an expression is a SHADE of the body's colours, a POSE, a MARK drawn above the head,
// and the EYES (C-119's face map, when a daemon's are known).
//
// ONE DEFINITION, EVERY HOST. The server -- or a phone hosting alone (C-111) -- works out which expression is showing and
// hands each host a finished description (`expression` in the device state and the daemon's life). The boards, the
// Tab5, the app and the widget only draw what it says: none of them holds a rule of its own. The app and the widget
// take the shaded picture ready-made (GET /api/art?party=N&expression=NAME); the boards shade their own sixteen colours.
//
// Which one shows: asleep or drowsy first (C-114), then the strongest feeling past its threshold (C-120), else awake.
// The names are the code's -- a screen never says them (feelings.ts).
// T-831: a feeling is ONE MIND's State now, each mood read as a face reads it: half raw, half its distance from the
// daemon's own base (the user, 2026-12-12), so a timid species is not always frightened, only more than usual.
import type { Life } from "./life.js";
import type { Care } from "./care.js";
import type { Axis as MoodAxis, State } from "../psyche/mind/index.js";
import facesJson from "../../data/faces.json" with { type: "json" };
import mouthsFoundJson from "../../data/mouths.found.json" with { type: "json" };   // C-303

export type Shade = { sat: number; val: number; tint: [number, number, number]; mix: number };
export type Pose = { dy: number; squash: number; bob: number; still: boolean; shake: boolean; girth?: number };   // C-266: girth, its width about its middle (care.ts)
export type Mark = { rows: string[]; rgb: [number, number, number] };
export type Eyes = "closed" | "happy" | "low" | null;
export type Expression = { name: string; shade: Shade; pose: Pose; mark: Mark | null; eyes: Eyes };
// What a host paints over the sprite for the eyes: rectangles in the 64x64 sprite's own pixels (mirrored with it when it
// faces the other way), each one colour, already shaded. A host needs no rule of its own to close an eye.
export type Patch = { x: number; y: number; w: number; h: number; rgb: [number, number, number] };
export type Drawn = Expression & { patch: Patch[]; mouth?: Patch[]; worn?: { shadows: boolean; bloodshot: boolean } };   // C-213: mouth, painted over it while its voice plays; C-266: worn, its eyes as it has slept (care.ts)
// A daemon's eyes, checked by a person (data/faces.json; tools/faces.ts suggests): boxes, and the colours around and of them
export type Face = { eyes: [number, number, number, number][]; fill: number; line: number; fillRgb?: number[]; lineRgb?: number[];
                     mouth?: [number, number, number, number] };   // C-138: where it speaks from, when a person has found it
const FACES = facesJson as unknown as Record<string, Face>;
export const faceOf = (art: string | undefined | null): Face | null => (art ? FACES[art] ?? null : null);

// 8x8 marks: '#' is the mark's colour, 'o' white
const MARKS: Record<string, Mark> = {
  zz:    { rgb: [170, 200, 255], rows: ["....####", "......#.", ".....#..", "....####", "###.....", "..#.....", ".#......", "###....."] },
  z:     { rgb: [170, 200, 255], rows: ["........", "........", "........", "........", "###.....", "..#.....", ".#......", "###....."] },
  heart: { rgb: [235, 70, 110],  rows: [".##..##.", "#oo##oo#", "#o######", "########", ".######.", "..####..", "...##...", "........"] },
  drop:  { rgb: [90, 160, 255],  rows: ["...#....", "...#....", "..###...", "..#o#...", ".##o##..", ".#####..", "..###...", "........"] },
  vein:  { rgb: [225, 50, 50],   rows: ["#..#....", ".##.....", ".##..#..", "#..#.##.", ".....##.", "....#..#", "........", "........"] },
  bang:  { rgb: [255, 220, 60],  rows: ["...##...", "...##...", "...##...", "...##...", "...##...", "........", "...##...", "...##..."] },
  dots:  { rgb: [230, 230, 230], rows: ["........", "........", "........", "........", "........", "........", "#..#..#.", "#..#..#."] },
};

const plain: Shade = { sat: 1, val: 1, tint: [0, 0, 0], mix: 0 };
const still = (dy: number, squash: number): Pose => ({ dy, squash, bob: 0, still: true, shake: false });
const moving = (dy = 0, squash = 1, bob = 1): Pose => ({ dy, squash, bob, still: false, shake: false });

// DRAFT -- the values the user saw on the mock-up sheet (2026-10-12)
export const EXPRESSIONS: Record<string, Expression> = {
  awake:    { name: "awake",    shade: plain,                                                         pose: moving(),          mark: null,         eyes: null },
  drowsy:   { name: "drowsy",   shade: { sat: 0.8, val: 0.85, tint: [60, 80, 150], mix: 0.08 },        pose: moving(1, 0.97, 0.5), mark: MARKS.z,    eyes: "low" },
  asleep:   { name: "asleep",   shade: { sat: 0.55, val: 0.62, tint: [60, 80, 150], mix: 0.18 },       pose: still(3, 0.92),    mark: MARKS.zz,     eyes: "closed" },
  glad:     { name: "glad",     shade: { sat: 1.12, val: 1.08, tint: [255, 220, 170], mix: 0.1 },      pose: moving(-2, 1.03, 1.4), mark: MARKS.heart, eyes: "happy" },
  sad:      { name: "sad",      shade: { sat: 0.45, val: 0.85, tint: [90, 110, 160], mix: 0.15 },     pose: moving(2, 0.95, 0.4), mark: MARKS.drop, eyes: "low" },
  mad:      { name: "mad",      shade: { sat: 1.15, val: 1, tint: [220, 60, 40], mix: 0.16 },          pose: { ...moving(), shake: true }, mark: MARKS.vein, eyes: null },
  afraid:   { name: "afraid",   shade: { sat: 0.5, val: 1.12, tint: [235, 240, 255], mix: 0.22 },     pose: { ...moving(1, 0.94, 0.3), shake: true }, mark: MARKS.bang, eyes: null },
  restless: { name: "restless", shade: { sat: 0.85, val: 0.95, tint: [0, 0, 0], mix: 0 },              pose: moving(0, 1, 1.8), mark: MARKS.dots,  eyes: null },
};

// A feeling shows once it is past its threshold; the one furthest past it wins (ties to the later). On a face's 0..10
// (a mood less half its base, never past 10): glad, mad, sad and afraid show at 2.5, RESTLESS at 4.5 -- the old 25 and
// 45 of 100, so the bridge's reading of the same State (feelings.ts) shows the same expression. The four new moods draw
// no expression of their own until art is asked for (T-831).
const SHOWS: [MoodAxis | "restless", string, number][] = [["glad", "glad", 2.5], ["mad", "mad", 2.5], ["sad", "sad", 2.5], ["afraid", "afraid", 2.5], ["restless", "restless", 4.5]];
const onFace = (x: number) => Math.round(Math.max(0, Math.min(10, x)) * 100) / 100;

function choose(life: Pick<Life, "tired">, s: State | null, care: Pick<Care, "hunger" | "thirst"> | null): Expression {
  if (life.tired === "asleep") return EXPRESSIONS.asleep;
  if (life.tired === "drowsy") return EXPRESSIONS.drowsy;
  if (!s) return EXPRESSIONS.awake;
  const seen = (a: MoodAxis | "restless") => a === "restless" ? onFace(s.restless) : onFace(s.mood[a] - s.base[a] / 2);
  // C-266: hungry and thirsty for days is sad, whatever the mood (care.ts withCare's rule, until care is an event: C-789)
  const hungry = care ? Math.round((care.hunger + care.thirst) / 2) / 10 : 0;
  let best: string | null = null, by = 1;
  for (const [axis, name, at] of SHOWS) {
    const past = (axis === "sad" ? Math.max(seen(axis), hungry) : seen(axis)) / at;   // 1 at the threshold
    if (past >= by) { best = name; by = past; }
  }
  return EXPRESSIONS[best ?? "awake"];
}

// The expression showing, with what to paint over this daemon's eyes (none when its eyes have not been checked)
export function expressionFor(life: Pick<Life, "tired">, s: State | null, face: Face | null = null, care: Pick<Care, "hunger" | "thirst"> | null = null): Drawn {
  const e = choose(life, s, care);
  return { ...e, patch: face ? eyePatch(face, e) : [], mouth: face ? mouthPatch(face, e) : [] };
}

// One expression by name, whatever it feels -- for a check down the cable (firmware/esp32/bench.py), never chosen by a host
export function drawnAs(name: string, face: Face | null = null): Drawn | null {
  const e = EXPRESSIONS[name];
  return e ? { ...e, patch: face ? eyePatch(face, e) : [], mouth: face ? mouthPatch(face, e) : [] } : null;   // C-213: as a host receives it
}

// Closed: the eye filled with what is around it, and one line of the eye's own colour across it (at least two pixels
// wide, so a one-pixel eye closes visibly). Low: its upper half lidded. Happy: an upturned arc.
export function eyePatch(face: Face, e: Expression): Patch[] {
  if (!e.eyes || !face.fillRgb || !face.lineRgb) return [];
  const fill = shade(face.fillRgb, e.shade), line = shade(face.lineRgb, e.shade), out: Patch[] = [];
  for (const [x, y, w, h] of face.eyes) {
    if (e.eyes === "low") { if (h > 1) out.push({ x, y, w, h: Math.floor(h / 2), rgb: fill }); continue; }
    out.push({ x, y, w, h, rgb: fill });
    const lw = Math.max(w, 2), lx = x - Math.floor((lw - w) / 2), mid = y + Math.floor(h / 2);
    if (e.eyes === "closed") out.push({ x: lx, y: mid, w: lw, h: 1, rgb: line });
    else {                                          // happy: ^ -- the ends one row lower than the middle
      const top = Math.max(y, mid - 1);
      out.push({ x: lx, y: top + 1, w: 1, h: 1, rgb: line }, { x: lx + lw - 1, y: top + 1, w: 1, h: 1, rgb: line });
      if (lw > 2) out.push({ x: lx + 1, y: top, w: lw - 2, h: 1, rgb: line });
    }
  }
  return out;
}

// C-213 (the user, 2026-10-28: "the active daemon's mouth to animate when he talks"): the mouth open, where a person has
// found it (faces.json `mouth`) -- its box in the eye's own dark colour, a row deeper, and red inside when there is room.
// Painted over the sprite while its voice plays, every other beat; the boards, the app and the BOX-3 alike (face.ts).
export function mouthPatch(face: Face, e: Expression): Patch[] {
  if (!face.mouth) return [];
  const [x, y, w, h] = face.mouth, line = shade(face.lineRgb ?? [16, 16, 16], e.shade), tall = h + 1;
  const out: Patch[] = [{ x, y, w, h: Math.min(tall, 64 - y), rgb: line }];
  if (w >= 3 && tall >= 3) out.push({ x: x + 1, y: y + 1, w: w - 2, h: tall - 2, rgb: shade([200, 70, 90], e.shade) });
  return out;
}
// C-303: a species' open mouth as patches on its 64px front picture, for a host that draws them over the picture itself
// (the app's speaking overlay, any species of the INDEX -- not only a party slot); null where nobody has found its mouth
// A daemon whose face a person has checked (faces.json) keeps to that -- its mouth, or none if they chose none. For the
// rest, a mouth FOUND by a tool and accepted by eye (data/mouths.found.json, tools/mouths_found.py): for this overlay
// only -- the boards, the BOX-3 and a party slot's picture draw checked faces alone.
const FOUND = (mouthsFoundJson as unknown as { mouths: Record<string, [number, number, number, number]> }).mouths;
export function openMouthOf(frontArt: string | undefined | null): Patch[] | null {
  const stem = frontArt?.split("/").pop()?.replace("_front.png", ""), f = faceOf(stem);
  if (f) return f.mouth ? mouthPatch(f, EXPRESSIONS.awake) : null;
  const found = stem ? FOUND[stem] : undefined;
  return found ? mouthPatch({ eyes: [], fill: 1, line: 5, mouth: found }, EXPRESSIONS.awake) : null;
}

// A colour in an expression's shade: saturation and brightness scaled, then mixed toward the tint. The boards do the
// same sum in their own code; the app and the widget take the picture this shades (paint.ts repaint, indexes 1..10).
export function shade(rgb: number[], s: Shade): [number, number, number] {
  let [r, g, b] = rgb.map((x) => x / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), v = max, d = max - min, sat = max === 0 ? 0 : d / max;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const s2 = Math.min(1, sat * s.sat), v2 = Math.min(1, v * s.val), c = v2 * s2, x = c * (1 - Math.abs(((h % 6) + 6) % 6 % 2 - 1)), m = v2 - c;
  const hh = ((h % 6) + 6) % 6;
  [r, g, b] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m].map((y, i) => Math.round(Math.max(0, Math.min(255, y * 255 * (1 - s.mix) + s.tint[i] * s.mix)))) as [number, number, number];
}

// The body's and the second ramp's colours (1..10) in an expression's shade; the clear colour and the streaks are kept
export const SHADED = { first: 1, count: 10 };
export const shadePalette = (palette: number[][], e: Expression) =>
  palette.slice(SHADED.first, SHADED.first + SHADED.count).map((c) => shade(c, e.shade));
