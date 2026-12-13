// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: MEMORY-LIT FEELINGS, the arithmetic of a feeling's shape: how pleasant a push is, and how alike two pushes
// point (the cosine of their mood vectors). Pure. MIND.
import { AXES, type Mood } from "../types.js";

/** How pleasant a push is: the warm moods less the three unpleasant ones. Engagement and excitement are left out. */
export const valenceOf = (p: Partial<Mood>): number =>
  (p.glad ?? 0) + (p.companionship ?? 0) + (p.belonging ?? 0) - (p.sad ?? 0) - (p.mad ?? 0) - (p.afraid ?? 0);

/** How alike two pushes point, -1..1; 0 when either is nothing. */
export function cosine(a: Partial<Mood>, b: Partial<Mood>): number {
  let dot = 0, na = 0, nb = 0;
  for (const x of AXES) {
    const u = a[x] ?? 0, v = b[x] ?? 0;
    dot += u * v; na += u * u; nb += v * v;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Some mood two pushes move opposite ways. */
export const crosses = (a: Partial<Mood>, b: Partial<Mood>): boolean => AXES.some((x) => (a[x] ?? 0) * (b[x] ?? 0) < 0);

/** Some mood two pushes move the same way. */
export const shares = (a: Partial<Mood>, b: Partial<Mood>): boolean => AXES.some((x) => (a[x] ?? 0) * (b[x] ?? 0) > 0);
