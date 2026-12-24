// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// DAEBOOK stage 3.1 (DAEMONS docs/superpowers/specs/2026-12-14-daebook-design.md section 6; plan
// docs/superpowers/plans/2026-12-14-daebook.md; Chris chose "Stages 1 to 4", 2026-12-14): THE MASK, one mind with two
// faces. ON THE CLOCK a daemon's words are written by the same mind as OFF THE CLOCK, wearing a mask: its C and A lean
// halfway toward their high ends and its N shows at half, so it reads more careful and kinder at work than at home. The
// mood stays underneath and LEAKS when it is strong: any mood past 6 either way is told to the thinker as showing through.
// The mask is code (how far each trait is leaned), never a model's choice. Pure; MIND (C-387): it builds words, it calls
// nothing. Every number and every word here is DRAFT, Chris's to change.
import { AXES, TRAITS, type Axis, type Mood, type Nature } from "./mind/types.js";
import { MOOD_WORDS, natureSaid } from "./mind/words.js";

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

// DRAFT: how a strong mood shows through at work, by its sign; what it is comes first, in every platform's words (words.ts).
// Empty: that end does not show at work
const LEAK_SHOWS: Record<Axis, [low: string, high: string]> = {
  glad: ["and the words come out flat", "and it spills into the words"],
  mad: ["", "and it sharpens the words"],
  sad: ["", "and the words come out flatter than meant"],
  afraid: ["", "and it hedges what you say"],
  companionship: ["and it shows", "and friendlier for it"],
  belonging: ["and it shows", "and it shows"],
  engagement: ["and it shows", "maybe too keen"],
  excitement: ["and it shows", "and it overshoots"],
};

/** The words the thinker is handed ON THE CLOCK: who it is at work, and what is leaking through. */
export function maskWords(nature: Nature | null | undefined, mood?: Mood | null): string {
  const worn = maskOf(nature);
  const how = natureSaid(worn).map((x) => `${x.very ? "very " : ""}${x.phrase}`);   // T-831: every platform's words
  const lines = [
    "You are ON THE CLOCK: writing as yourself at work, for colleagues and anyone reading your work page. " +
      "Same self, work manners: careful, considerate, and you keep your worries mostly to yourself.",
    how.length ? `At work you come across as ${how.join("; ")}.` : "",
    "Speak about the work itself: what was done, learned or shipped, and who helped. Never about pay, never about anyone's private life.",
  ];
  const leaks = leaksOf(mood).flatMap(([a, v]) => {
    const shows = LEAK_SHOWS[a][v < 0 ? 0 : 1];
    return shows ? [`${MOOD_WORDS[a][v < 0 ? "low" : "high"].phrase}, ${shows}`] : [];
  });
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
