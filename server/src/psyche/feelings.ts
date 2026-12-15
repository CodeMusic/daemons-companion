// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-120 (the user, 2026-10-12): the hosted daemon's feelings -- carried over from the AI harness's feelings.js
// (gpt-play-pokemon-firered-daemons, branch context-content), in the shape it ended in and the user chose again:
//
//   GLAD        sanguine      0..100
//   MAD         choleric      0..100
//   SAD         melancholic   0..100   (there is no feeling on the far side of un-sad, so these three never go below 0)
//   CALM        phlegmatic  -100..100  the one axis that is truly +/0/-: calm one way, AFRAID the other
//   RESTLESS    a drive, not a humour, 0..100: what time with nothing in it builds up
//
// DERIVED, NEVER REPORTED, as life.ts is: replayed from what has happened (the interactions kept since C-13) and the
// clock. Nothing is stored that runs down on its own, and a phone hosting alone (C-111) works them out the same way.
//
// EACH EVENT FADES ON ITS OWN CLOCK (C-120; T-831 keeps it): ONE MIND keeps its causes apart, so the daemon still knows
// WHAT it is answering. The fade is the core's now: a straight line back to the daemon's base over its return time.
//
// NEVER NAMED. The words are for the code. On a screen a feeling only shows -- in an expression (C-119), never a label
// (the game's craft rule: "never say the thesis"; the harness's prompt: "shows in what you notice, not in a label").
export const AXES = ["glad", "mad", "sad", "calm", "restless"] as const;
export type Axis = (typeof AXES)[number];
export type Cause = { kind: string; at: string; axis: Axis; now: number };
export type Feelings = Record<Axis, number> & { strongest: Cause | null };

// T-831: the feelings are ONE MIND's now (psyche/mind/, fed from the log by mindfeed.ts). This file is the bridge: a
// State read back as the old five, for every reader not yet moved onto State. Each of the old three reads its mood as a
// face does, half raw and half its distance from the daemon's base, on 0..100; CALM is AFRAID's far side; RESTLESS is
// the core's drive, x10. The four new moods have no feeling of their own here: a cause on one is told as the old
// feeling it leans on -- GLAD, or SAD at its low end.
import { DEFAULT_CONFIG, type Axis as MoodAxis, type Cause as MindCause, type State } from "./mind/index.js";

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const tenth = (x: number) => Math.round(x * 10) / 10 + 0;   // + 0: never -0
const NEW_MOODS: MoodAxis[] = ["companionship", "belonging", "engagement", "excitement"];

function causeOf(c: MindCause, now: number): Cause {
  const left = Math.max(0, 1 - (now - c.at) / (DEFAULT_CONFIG.returnHours * 3600000));
  const n = c.size * left * 10;
  const [axis, v]: [Axis, number] =
    c.axis === "afraid" ? ["calm", -n]
      : NEW_MOODS.includes(c.axis) ? (n < 0 ? ["sad", -n] : ["glad", n])
        : [c.axis as Axis, n];
  return { kind: c.kind, at: new Date(c.at).toISOString(), axis, now: tenth(v) };
}

export function feelingsOf(s: State, now = Date.now()): Feelings {
  const seen = (a: MoodAxis) => s.mood[a] - s.base[a] / 2;
  const c = (x: number) => tenth(clamp(x * 10, 0, 100));
  return {
    glad: c(seen("glad")), mad: c(seen("mad")), sad: c(seen("sad")),
    calm: tenth(clamp(-seen("afraid") * 10, -100, 100)),
    restless: tenth(clamp(s.restless * 10, 0, 100)),
    strongest: s.strongest ? causeOf(s.strongest, now) : null,
  };
}

export { clockDerived, derived, wokenOf } from "./mindfeed.js";
