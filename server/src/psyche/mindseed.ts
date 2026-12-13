// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-849 (ONE MIND part 5, SEND): a daemon's mind as the game held it when it was sent, kept while it is AWAY -- its
// SEED. The replay (mindfeed.ts) starts from it instead of from its nature, so a daemon arrives feeling what it felt in
// the game, faded to now. The only thing ONE MIND stores (the user, 2026-12-13: replay, store nothing -- but a mind
// that comes from somewhere else cannot be replayed from this log), and only while the daemon is here: CALL HOME lets
// it go. It holds the mind and the moment it was read; nothing personal. Pure: handed a getter and a setter. MIND.
import { mindUnpack, type Packed, type UnpackOptions } from "./mind/pack.js";
import { mindRead } from "./mind/read.js";
import { DEFAULT_CONFIG, type Mind, type MindConfig, type Nature } from "./mind/types.js";

export type Seed = { mind: Mind; at: number };
type Get = (key: string) => string | null;
type Set = (key: string, value: string | null) => void;

export const seedKey = (personality: number) => `mind.seed.${personality >>> 0}`;
export const FROM_THE_GAME = "from the game";   // DRAFT (T-831): the strongest feeling's why, for a seed

/** Whether the record holds a mind the game kept: ONE MIND's format bit, or the old four (INIT). */
export function holdsMind(p: Packed): boolean {
  return !!(((p.filler ?? 0) >>> 1) & 1) || !!((p.flags ?? 0) & 1);
}

/** The mind a sent daemon's record holds, read at `now` (the game's `tick`), its strongest feeling said to be the game's. */
export function seedFrom(p: Packed, nature: Nature, tick: number, now: number, cfg: MindConfig = DEFAULT_CONFIG,
                         opts: UnpackOptions = {}): Seed | null {
  if (!holdsMind(p)) return null;
  const mind = mindUnpack(p, nature, tick, now, cfg, opts);
  const s = mindRead(mind, now, cfg), strongest = (Object.entries(s.mood) as [keyof typeof s.mood, number][])
    .map(([axis, v]) => ({ axis, size: Math.abs(v - s.base[axis]) })).sort((a, b) => b.size - a.size)[0];
  const causes = strongest && strongest.size >= 1
    ? [{ kind: "game", why: FROM_THE_GAME, at: now, axis: strongest.axis, size: strongest.size }] : [];
  return { mind: { ...mind, causes }, at: now };
}

export function seedOf(get: Get, personality: number): Seed | null {
  try {
    const s = JSON.parse(get(seedKey(personality)) ?? "null");
    return s && typeof s.at === "number" && s.mind?.v === 1 ? s : null;
  } catch { return null; }
}
export const keepSeed = (set: Set, personality: number, seed: Seed) => set(seedKey(personality), JSON.stringify(seed));
export const letSeedGo = (set: Set, personality: number) => set(seedKey(personality), null);
