// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- PERSPECTIVE THINKING's switches and its three-way writer (a region only by a night the user approves)
// C-588 (the user, 2026-11-26; their picks by multiple choice 2026-11-30): PERSPECTIVE THINKING -- a group of the hub's
// background tasks, each told from two perspectives and then the two made whole, as only the night's dream was (C-308):
// in order, built up from exact details, what caused what; then all at once, the whole before its parts, images and what
// rhymes; then once, whole, each correcting the other. TASKS switches the whole group; under it each task has its own.
// A task switched off is still done -- told once, plainly (the user's pick) -- so nothing disappears and the thinker is
// spared two writes. One setting for the household, kept by the hub (the user's pick): the thinking happens there.
// Never "left" or "right brain" to the thinker -- it is only asked how to tell it. Every word DRAFT.

export const PERSPECTIVE_TASKS = {
  dreaming:  { name: "DREAMING", note: "A night's dream, told in order and all at once, then made whole: memory abstracted and consolidated." },
  symbolism: { name: "JOURNAL SYMBOLISM", note: "The symbols and metaphors in a journal entry -- what reaches the conscious mind, after Jung. Reading them applies a frame." },
  signs:     { name: "DREAM SIGNS", note: "The signs and symbols read in a dream, through the four books." },
  memory:    { name: "MEMORY", note: "The daemon remembering its day: what it keeps of yesterday and of the month." },
  meetings:  { name: "MEETINGS", note: "A meeting written up: each side heard, then the whole -- perspective with return." },
  journal:   { name: "JOURNAL CHAPTERS", note: "A journal's chapter written as a page." },
} as const;
export type PerspectiveTask = keyof typeof PERSPECTIVE_TASKS;
export type Perspective = { tasks: boolean } & Record<PerspectiveTask, boolean>;

const KEY = "perspective";
const ALL_ON: Perspective = { tasks: true, dreaming: true, symbolism: true, signs: true, memory: true, meetings: true, journal: true };

type Settings = { getSetting(k: string): string | null; setSetting(k: string, v: string | null): void };

export function perspectiveOf(store: Pick<Settings, "getSetting">): Perspective {
  let kept: Partial<Perspective> = {};
  try { kept = JSON.parse(store.getSetting(KEY) ?? "{}") ?? {}; } catch { /* the defaults */ }
  const out = { ...ALL_ON };
  for (const k of Object.keys(ALL_ON) as (keyof Perspective)[]) if (typeof kept[k] === "boolean") out[k] = kept[k]!;
  return out;
}

/** Change some switches; anything that is not one of them is ignored. */
export function setPerspective(store: Settings, patch: unknown): Perspective {
  const now = perspectiveOf(store);
  if (patch && typeof patch === "object")
    for (const [k, v] of Object.entries(patch)) if (k in ALL_ON && typeof v === "boolean") (now as Record<string, boolean>)[k] = v;
  store.setSetting(KEY, JSON.stringify(now));
  return now;
}

/** Is this task told from both perspectives now? (the group on, and the task) */
export const twoWays = (p: Perspective, task: PerspectiveTask) => p.tasks && p[task];

export type Write = (system: string, user: string, most?: number) => Promise<string | null>;

const IN_ORDER = "\n\nThis time answer through one lens only: in order, as it goes -- one thing at a time, built up from " +
  "small exact details, each leading to the next: what came first, what caused what, how long it took. Keep the form " +
  "you were asked for.";
const AT_ONCE = "\n\nThis time answer through one lens only: all at once -- the whole of it before any part, no clock and " +
  "no order: one image becoming another, what rhymes with what, the feeling first and then what it was like. Keep the " +
  "form you were asked for.";
const WHOLE = (a: string, b: string) => `\n\nYou have answered this twice already.\nIN ORDER:\n${a}\nALL AT ONCE:\n${b}\n` +
  "Now answer once, whole: keep what the in-order answer knows of sequence and cause, and what the all-at-once answer " +
  "knows of images and feeling, and let each correct the other. Answer exactly in the form you were asked for above.";

/**
 * A writer that tells it both ways and then whole, when `on`; plainly when not. `part` names each write in the ledger
 * when the task has parts. Never worse than plain: a telling that does not come falls back to the one that did.
 */
export function perspectiveWrite(write: Write, on: boolean, part?: (title: string) => Write): Write {
  if (!on) return write;
  const as = (title: string) => (part ? part(title) : write);
  return async (system, user, most) => {
    const a = await as("told in order")(system + IN_ORDER, user, most).catch(() => null);
    const b = await as("told all at once")(system + AT_ONCE, user, most).catch(() => null);
    if (!a?.trim() || !b?.trim()) return a?.trim() ? a : b?.trim() ? b : write(system, user, most);
    const whole = await as("the two made whole")(system + WHOLE(a, b), user, most).catch(() => null);
    return whole?.trim() ? whole : a;
  };
}
