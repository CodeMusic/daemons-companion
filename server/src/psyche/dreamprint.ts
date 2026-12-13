// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831 (the dreams plan, Task 5; the design approved by the user, 2026-12-13): what a dream leaves behind. Its SIGNATURE
// -- its image (one of the game's sixteen), how the night went, its tone, its centre, its strongest sign and its title --
// is what every platform can read of it, carried in the daemon's mind record once SEND and CALL HOME carry one. Its
// MOTIF is a sign that comes back in 3 of the last 7 dreams: never explained, only alluded to. MIND: no model, no machine.
import { centreOf, dreamImage, titleOf, writtenTone, type Dream, type Quality, type Tone } from "../damagotchi/dreams.js";

export type Signature = { image: number; quality: Quality; tone: Tone; centre: number; sign?: string; title: string; at: string };

// the strongest sign is the first its reading named (C-484 reads them in the order they matter)
const signOf = (d: Dream): string | undefined => d.signs?.signs?.[0]?.sign?.trim() || undefined;

export function signatureOf(d: Dream): Signature {
  const sign = signOf(d);
  return { image: dreamImage(d), quality: d.quality, tone: d.tone ?? writtenTone(d.quality, null), centre: centreOf(d),
           ...(sign ? { sign } : {}), title: titleOf(d), at: d.to };
}

export const MOTIF_OF = 7, MOTIF_AT = 3;
// a sign in MOTIF_AT or more of the last MOTIF_OF dreams (newest first); of two, the one seen most lately
export function motifOf(dreams: Dream[]): string | null {
  const last = [...dreams].sort((a, b) => b.to.localeCompare(a.to)).slice(0, MOTIF_OF);
  const count = new Map<string, { n: number; first: number }>();
  last.forEach((d, i) => {
    for (const s of new Set((d.signs?.signs ?? []).map((x) => x.sign.trim().toUpperCase()).filter(Boolean))) {
      const c = count.get(s) ?? { n: 0, first: i };
      count.set(s, { n: c.n + 1, first: c.first });
    }
  });
  const motifs = [...count.entries()].filter(([, c]) => c.n >= MOTIF_AT).sort((a, b) => a[1].first - b[1].first || b[1].n - a[1].n);
  return motifs[0]?.[0] ?? null;
}
