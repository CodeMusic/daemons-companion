// C-762 (the user, 2026-12-06): `speak {who are you}` -- what is in braces is not read out: the daemon answers it, as the
// common persona has it (psyche/personaof.ts, C-329), and the answer is spoken in its place. Words outside the braces are
// said as written. MIND: no model is called here; the caller hands `think`. Every word to the model is DRAFT.
import regionsJson from "../../data/regions.json" with { type: "json" };
import layout from "../../data/profile_layout.json" with { type: "json" };
import type { Met } from "../psyche/personaof.js";
import { readBoxes, readSave } from "../game/save/reader.js";
import { ROVERBYTE } from "./hermesbook.js";

export const SAY_MOST = 450;        // what is spoken, once the braces are answered
const ASKS_MOST = 2;                // one model, asked in turn: a text of twenty braces waits for no one

/** who is asking: the person in `personaOf`'s words, when they are not the trainer, so nothing of the trainer's is given */
export const SAY_HOW = "You are answering out loud, in a voice message. Say one to three short sentences, under 55 words, in the first person, " +
  "as yourself: only the words you speak, with no name before them, no emoji, no stage directions, no lists. Never call yourself a program, a model or an AI. " +
  "If you are asked who you are, say your name, what you say of yourself, who found you and where, and that you were brought out of there into this world -- only what you were told.";

export type Piece = { say: string } | { ask: string };
/** the words and the asks, in order; a brace never closed runs to the end, and one past the most is dropped */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let asks = 0;
  for (const m of text.matchAll(/\{([^{}]*)(?:\}|$)|([^{}]+)/g)) {
    const words = (m[1] ?? m[2] ?? "").trim();
    if (!words) continue;
    if (m[1] === undefined) out.push({ say: words });
    else if (asks++ < ASKS_MOST) out.push({ ask: words });
  }
  return out;
}

/** an answer as it is spoken: no braces, marks or quotes around it, and cut at a sentence's end */
export function spoken(raw: string, most = SAY_MOST): string {
  const t = raw.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/[*_#`{}]/g, "").replace(/\p{Extended_Pictographic}|️/gu, "")
    .replace(/\s+/g, " ").trim().replace(/^["“]([^"“”]*)["”]$/, "$1").trim();
  if (t.length <= most) return t;
  const cut = t.slice(0, most), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 0 ? cut.slice(0, end + 1) : cut.slice(0, Math.max(1, cut.lastIndexOf(" "))).trim();
}

/** the line to speak; null when an ask was not answered, or nothing is left to say */
export async function sayLine(text: string, think: (ask: string) => Promise<string | null>): Promise<string | null> {
  const out: string[] = [];
  for (const p of pieces(text)) {
    const words = "say" in p ? p.say : spoken((await think(p.ask)) ?? "");
    if (!words) return null;
    out.push(words);
  }
  return spoken(out.join(" ")) || null;
}

const PLACES = (layout as unknown as { sb1: { first_met_places: Record<string, string> } }).sb1.first_met_places;
const NAMES = (key: string) => new Set(Object.values(
  (regionsJson as unknown as { regions: { key: string; sections: Record<string, { name: string }> }[] }).regions.find((r) => r.key === key)?.sections ?? {}).map((s) => s.name));
const LAST_PLACE = 252;             // 253 to 255 are the game's own marks (a gift, a trade, the companion), no place
const firstIsland = Math.min(...Object.keys(PLACES).map(Number).filter((n) => n <= LAST_PLACE && NAMES("islands").has(PLACES[String(n)]) && !NAMES("mainland").has(PLACES[String(n)])));

/** a map section as it is said aloud, and the region it is in: the islands' sections all follow the mainland's */
export function placeOf(section: number): { place: string; region: string } | null {
  const name = section <= LAST_PLACE ? PLACES[String(section)] : undefined;
  if (!name) return null;
  const place = name.toLowerCase().replace(/(^|[\s.])[a-z]/g, (c) => c.toUpperCase()).replace(/ Is\.$/, " Island");
  return { place, region: section >= firstIsland ? "the islands" : "the mainland" };
}

/** who found a daemon of this species and where, from the save: the one sent to the companion first. RoverByte with none
 *  of its own in the save was found as what it grew from. null: none held, or another trainer's first. */
export function metOf(save: Uint8Array | null | undefined, species: number): Met | null {
  if (!save) return null;
  try {
    const s = readSave(save);
    let boxed: ReturnType<typeof readBoxes> = [];
    try { boxed = readBoxes(save); } catch { /* no boxes read */ }
    const held = [...s.party, ...boxed].filter((d) => !d.egg && d.otId >>> 0 === s.trainerId >>> 0);
    for (const n of species === ROVERBYTE ? [3, 2, 1] : [species]) {
      const of = held.filter((d) => d.species === n), d = of.find((x) => x.away) ?? of[0];
      const at = d ? placeOf(d.metPlace) : null;
      if (d) return { by: s.playerName, ...(at ?? {}) };
    }
  } catch { /* a save that cannot be read says nothing */ }
  return null;
}
