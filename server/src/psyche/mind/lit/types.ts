// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: MEMORY-LIT FEELINGS, its types and config (DAEMONS docs/superpowers/specs/2026-12-12-memory-lit-feelings-design.md;
// plan docs/superpowers/plans/2026-12-13-memory-lit-feelings.md). A memory kept beside a mind, never inside it, never
// packed for the cartridge and never synced: it stays on the machine that made it. Every value a plain number. MIND.
// The folder imports only the core (../) and itself: the Tiiny copies it whole (tools/copy_daemons.py).
import type { Axis, Mood } from "../types.js";

/** One event as it was felt: its push before nature bent it, so lighting it again bends it once. */
export type Trace = { kind: string; at: number; push: Partial<Mood>; tags: string[]; kept?: true };

/** What a kind usually is: its mean push, the six four-hour bands it comes in, its mean gap (minutes), its last time. */
export type GistRow = { n: number; mean: Mood; hours: number[]; every: number; last: number };

/** A PARALLAX crossing, waiting at the night to see whether it recurs. */
export type Crossing = { a: string; b: string; shape: Mood; at: number };

/** A crossing that recurred: two kinds the daemon has learned are alike. `a` sorts before `b`. */
export type Likeness = { a: string; b: string; shape: Mood; seen: number; at: number };

/** Where AT ONCE's colour and IN ORDER's change pulled one mood opposite ways: kept, not averaged away. */
export type Split = { axis: Axis; atOnce: number; inOrder: number; at: number };

export type Memory = {
  v: 1;
  traces: Trace[];
  gist: Record<string, GistRow>;
  likenesses: Likeness[];
  pending: Crossing[];
  noise: { at: number; v: number }[];
  folded: number;
  split: Split | null;
  lit: string[];
};

/**
 * Who is feeling: its seed (the only source of chance), its species' two types' sides (lean.ts's, handed in by the
 * caller), its tilt toward REASON (0: the user, 2026-12-13, Q5 "species only for now", a hook for later) and its
 * local time's offset east of UTC in minutes (for the hour bands).
 */
export type LitWho = { seed: number; sides: ("REASON" | "INSTINCT")[]; tilt?: number; offsetMin?: number };

/** What litRead adds to State out. */
export type LitState = { split: Omit<Split, "at"> | null; noise: number; lit: string[] };

export type LitConfig = {
  tracesMost: number; keptMost: number; gistMost: number; foldDays: number; keptAt: number; fadeDays: number; keptFadeDays: number;
  litMost: number; share: number; colourMost: number; tagsMost: number; tagLength: number;
  parallaxBase: number; parallaxPerInstinct: number; parallaxShape: number; excitedWiden: number;
  likenessAfter: number; likenessDays: number; likenessesMost: number; pendingMost: number;
  factorLeast: number; factorMost: number; streakUp: number; streakWear: number; streakMost: number; habitAfter: number;
  habitShare: number; habitFelt: number; surpriseFelt: number; contrastFelt: number;
  splitAt: number; gateArousal: number; gateReason: number; senseHalf: number; noiseAt: number; noiseDrag: number;
};

/** DRAFT, T-831: every number is the spec's [call], and the user's to change. */
export const LIT_CONFIG: LitConfig = {
  tracesMost: 64, keptMost: 24, gistMost: 64, foldDays: 7, keptAt: 2, fadeDays: 7, keptFadeDays: 30,
  litMost: 7, share: 0.2, colourMost: 1, tagsMost: 8, tagLength: 24,
  parallaxBase: 0.1, parallaxPerInstinct: 0.03, parallaxShape: 0.8, excitedWiden: 1.5,
  likenessAfter: 3, likenessDays: 30, likenessesMost: 7, pendingMost: 50,
  factorLeast: 0.5, factorMost: 1.5, streakUp: 0.15, streakWear: 0.1, streakMost: 1.5, habitAfter: 5,
  habitShare: 0.25, habitFelt: 0.8, surpriseFelt: 1.2, contrastFelt: 1.1,
  splitAt: 0.5, gateArousal: 0.6, gateReason: 0.2, senseHalf: 0.5, noiseAt: 1, noiseDrag: 0.5,
};

/** The senses an adapter may tag an event with; a key is tagged `key:<pitch>` (synesthesia.ts's, read by the caller). */
export const SENSES: readonly string[] = ["music", "picture", "colour"];
