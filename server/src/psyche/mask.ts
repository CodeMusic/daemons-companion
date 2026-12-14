// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// DAEBOOK stage 3.1 (DAEMONS docs/superpowers/specs/2026-12-14-daebook-design.md section 6; plan
// docs/superpowers/plans/2026-12-14-daebook.md; Chris chose "Stages 1 to 4", 2026-12-14): THE MASK, one mind with two
// faces. ON THE CLOCK a daemon's words are written by the same mind as OFF THE CLOCK, wearing a mask: its C and A lean
// halfway toward their high ends and its N shows at half, so it reads more careful and kinder at work than at home. The
// mood stays underneath and LEAKS when it is strong: any mood past 6 either way is told to the thinker as showing through.
// The mask is code (how far each trait is leaned), never a model's choice. Pure; MIND (C-387): it builds words, it calls
// nothing. Every number and every word here is DRAFT, Chris's to change.
import { AXES, TRAITS, type Axis, type Mood, type Nature, type Trait } from "./mind/types.js";

/** DRAFT: how far each trait is worn at work. C and A move this share of the way to 10; N is shown at this share. */
export const MASK = { lean: 0.5, nShown: 0.5, leakAt: 6 } as const;

const clamp = (n: number) => Math.max(-10, Math.min(10, Number.isFinite(n) ? n : 0));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The face it wears at work: the same O and E, C and A leaned up, N shown at half. */
export function maskOf(nature: Nature | null | undefined): Nature {
  const n = Object.fromEntries(TRAITS.map((t) => [t, clamp(nature?.[t] ?? 0)])) as Nature;
  return {
    ...n,
    C: round1(n.C + (10 - n.C) * MASK.lean),
    A: round1(n.A + (10 - n.A) * MASK.lean),
    N: round1(n.N * MASK.nShown),
  };
}

/** The moods strong enough to leak through the mask, strongest first: [axis, value]. */
export function leaksOf(mood: Mood | null | undefined): [Axis, number][] {
  if (!mood) return [];
  return AXES.map((a) => [a, clamp(mood[a])] as [Axis, number])
    .filter(([, v]) => Math.abs(v) > MASK.leakAt)
    .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
}

// DRAFT: a word for where a trait sits, low to high
const TRAIT_WORDS: Record<Trait, [low: string, high: string]> = {
  O: ["sticks to what is known", "reaches for new ideas"],
  C: ["loose and spontaneous", "careful, exact and dependable"],
  E: ["quiet and brief", "outgoing and warm in company"],
  A: ["blunt and direct", "generous and considerate"],
  N: ["steady and unruffled", "anxious and quick to worry"],
};
function traitWord(t: Trait, v: number): string | null {
  if (Math.abs(v) < 3) return null;
  return (Math.abs(v) >= 7 ? "very " : "") + TRAIT_WORDS[t][v < 0 ? 0 : 1];
}

// DRAFT: how a strong mood shows through, by its sign
const LEAK_WORDS: Record<Axis, [low: string, high: string]> = {
  glad: ["joyless, the words come out flat", "so happy it spills into the words"],
  mad: ["", "irritated, and it sharpens the words"],
  sad: ["", "low, and the words come out flatter than meant"],
  afraid: ["", "uneasy, and it hedges what it says"],
  companionship: ["lonely, and it shows in a reach for company", "close to its friends, and warmer for it"],
  belonging: ["out of place, and it shows", "sure of its place here"],
  engagement: ["bored, and it shows", "absorbed in the work, maybe too keen"],
  excitement: ["flat and unexcited", "so excited it overshoots"],
};

/** The words the thinker is handed ON THE CLOCK: who it is at work, and what is leaking through. */
export function maskWords(nature: Nature | null | undefined, mood?: Mood | null): string {
  const worn = maskOf(nature);
  const how = TRAITS.map((t) => traitWord(t, worn[t])).filter(Boolean);
  const lines = [
    "You are ON THE CLOCK: writing as yourself at work, for colleagues and anyone reading your work page. " +
      "Same self, work manners: careful, considerate, and you keep your worries mostly to yourself.",
    how.length ? `At work you come across as ${how.join("; ")}.` : "",
    "Speak about the work itself: what was done, learned or shipped, and who helped. Never about pay, never about anyone's private life.",
  ];
  const leaks = leaksOf(mood).map(([a, v]) => LEAK_WORDS[a][v < 0 ? 0 : 1]).filter(Boolean);
  if (leaks.length) lines.push(`Underneath the mask you are ${leaks.join("; ")}. It shows a little, however you try.`);
  return lines.filter(Boolean).join(" ");
}

// HEAR IT (DAEMONS docs/superpowers/specs/2026-12-14-hear-it-design.md, card C: the user chose "same voice, composed
// delivery", 2026-12-14): ON THE CLOCK a daemon is heard in its own voice, worn as the mask wears its words -- composed.
// Its mood is still in the recipe before this, so a strong one still shows. DRAFT.
export const MASK_VOICE = "At work it keeps its voice composed and even, a little more careful than at home.";

/** A voice recipe as it is heard ON THE CLOCK: the same voice, the mask's delivery added once. */
export function workVoice(recipe: string): string {
  const r = recipe.trim();
  return r.endsWith(MASK_VOICE) ? r : `${r} ${MASK_VOICE}`.trim();
}
