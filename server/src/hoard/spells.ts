// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-624, C-648 (the user, 2026-11-28 and 2026-11-30): acting on something in THE HOARD is CASTING a SPELL on it, in the
// words of THE SPELL LEFT RUNNING. A spell is one of THE HOARD's MAKINGS (makings.ts) under a name of its own, with what it
// does said in a line (shown when its name is hovered, or after its dash). The original is never changed: what a spell
// makes is a new version of it, swiped to beside it. The names and lines are the keepers' to change in THE ENGINE ROOM
// (and a spell turned off there is not offered); these are the first ones. Every word a person reads is DRAFT.
import type { MakeKind } from "./makings.js";

export type Looks = "image" | "audio" | "video" | "text" | "other" | "creation";
export type Spell = {
  kind: MakeKind;            // the making it casts
  name: string;              // its name, as the gallery says it
  what: string;              // what it does, in a line
  takes: Looks[];            // what it can be cast on
  many: boolean;             // cast on several things at once (WEAVE)
  asks: "nothing" | "words" | "question";   // what the caster is asked for before it is cast
  off?: boolean;
};

export const SPELLS: Spell[] = [
  { kind: "magic", name: "SPEAK", what: "the picture is looked at, given something to say and a voice to say it in, and its mouth moves as it speaks",
    takes: ["image"], many: false, asks: "words" },
  { kind: "spoken", name: "RECITE", what: "the words are read aloud, in a voice of their own or a daemon's",
    takes: ["text"], many: false, asks: "nothing" },
  { kind: "video", name: "WEAVE", what: "the chosen pictures become one film, each speaking in turn, with music under them",
    takes: ["image"], many: true, asks: "nothing" },
  { kind: "answer", name: "ASK", what: "ask it a question: it answers as itself, in its own voice",
    takes: ["image", "audio", "text", "creation"], many: false, asks: "question" },
];

export type SpellChange = { name?: unknown; what?: unknown; off?: unknown };
/** the spells as a keeper has named them: the first ones, each changed by what was kept */
export function spellsOf(kept: Record<string, SpellChange> | null | undefined): Spell[] {
  return SPELLS.map((s) => {
    const k = kept?.[s.kind];
    if (!k) return s;
    const name = typeof k.name === "string" && k.name.trim() ? k.name.trim().toUpperCase().slice(0, 24) : s.name;
    const what = typeof k.what === "string" && k.what.trim() ? k.what.trim().slice(0, 200) : s.what;
    return { ...s, name, what, ...(k.off === true ? { off: true } : {}) };
  });
}
/** the spells that can be cast on a thing that looks like `looks` (a creation is a creation, whatever it looks like) */
export function castable(spells: Spell[], looks: Looks, creation: boolean): Spell[] {
  return spells.filter((s) => !s.off && (s.takes.includes(looks) || (creation && s.takes.includes("creation"))));
}
