// C-696: the plain part of the button focus (no React, so a test can run it): which control is next in a direction, which
// one a screen opens on, and which one B means.
export type Box = { x: number; y: number; w: number; h: number };
export type Dir = "up" | "down" | "left" | "right";
export type Spot<T> = { it: T; box: Box };

const right = (b: Box) => b.x + b.w, bottom = (b: Box) => b.y + b.h;
const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);   // 0 where two spans overlap
const EDGE = 2;                                               // a hair of overlap between neighbours is not "inside"

/** The nearest control in a direction. Left and right stay on the same row; up and down may step sideways. */
export function nearest<T>(from: Box, spots: Spot<T>[], dir: Dir): Spot<T> | null {
  const flat = dir === "left" || dir === "right";
  let best: Spot<T> | null = null, least = Infinity;
  for (const s of spots) {
    const b = s.box;
    const ahead = dir === "down" ? b.y - bottom(from) : dir === "up" ? from.y - bottom(b)
      : dir === "right" ? b.x - right(from) : from.x - right(b);
    if (ahead < -EDGE) continue;
    const aside = flat ? gap(from.y, bottom(from), b.y, bottom(b)) : gap(from.x, right(from), b.x, right(b));
    if (flat && aside > 0) continue;
    const off = flat ? Math.abs(b.y + b.h / 2 - from.y - from.h / 2) : Math.abs(b.x + b.w / 2 - from.x - from.w / 2);
    const score = Math.max(0, ahead) + aside * 2 + off * 0.15;
    if (score < least) { least = score; best = s; }
  }
  return best;
}

/** Top to bottom, then left to right: what a screen opens on. */
export function first<T>(spots: Spot<T>[]): Spot<T> | null {
  let best: Spot<T> | null = null;
  for (const s of spots) if (!best || s.box.y < best.box.y - 4 || (Math.abs(s.box.y - best.box.y) <= 4 && s.box.x < best.box.x)) best = s;
  return best;
}

/** How surely a control's words mean "back" (0 is surest), or null. On a page (`sheet` false) only what plainly goes
 *  back counts: a ✕ there may take a thing away, and DONE may finish a goal. */
export function backRank(words: string, sheet: boolean): number | null {
  const w = words.trim();
  if (/\b(delete|remove|forget|clear|previous|prev|earlier|month|week|day)\b/i.test(w)) return null;
  if (/^‹\s*\S/.test(w) || /\bback\b/i.test(w)) return 0;
  if (/^close\b/i.test(w)) return 1;
  if (!sheet) return null;
  if (/^[✕×✖]$/.test(w)) return 1;
  if (/^‹$/.test(w)) return 2;
  if (/^done$/i.test(w)) return 3;
  if (/^(cancel|not now|never mind|no|dismiss|later)$/i.test(w)) return 4;
  return null;
}
