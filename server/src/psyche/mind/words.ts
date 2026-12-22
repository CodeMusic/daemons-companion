// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// T-831: a daemon's nature in words, the same ones on every platform (DAEMONS
// docs/superpowers/specs/2026-12-22-shared-nature-words-design.md). The words are data/nature_words.json's, which the
// site reads too; no other file keeps a table of its own. Pure. MIND.
import wordsJson from "../../../data/nature_words.json" with { type: "json" };
import { TRAITS, type Nature, type Trait } from "./types.js";

/** One end of a trait: `word` for a person to read, `phrase` for a model to be handed. */
export type NatureEnd = { word: string; phrase: string };
export const NATURE_WORDS: Readonly<Record<Trait, { high: NatureEnd; low: NatureEnd }>> = wordsJson.traits;
/** A trait is said from `from` either way, and is "very" from `very`. */
export const NATURE_SAID = { from: wordsJson.from, very: wordsJson.very } as const;

export type NatureSaid = NatureEnd & { trait: Trait; value: number; very: boolean };

/** The traits that stand out, in the order of TRAITS. A value is compared as it is, never rounded first; junk says nothing. */
export function natureSaid(n: Partial<Nature> | null | undefined): NatureSaid[] {
  return TRAITS.flatMap((trait) => {
    const v = n?.[trait];
    if (typeof v !== "number" || Number.isNaN(v) || Math.abs(v) < NATURE_SAID.from) return [];
    return [{ trait, value: v, very: Math.abs(v) >= NATURE_SAID.very, ...NATURE_WORDS[trait][v > 0 ? "high" : "low"] }];
  });
}
