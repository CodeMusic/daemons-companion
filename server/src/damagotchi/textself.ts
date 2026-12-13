// TEXTING (the user, 2026-11-29 and 2026-12-01; docs/TEXTING.md): a daemon you can text. Who can be texted -- the
// party and the PC's boxes, as the save copy has them -- by what name, and the self each is given for a text: the FULL
// self for a daemon AWAY (it has lived the companion's days), a smaller one for a daemon in the party or a box (it has
// none of the companion's days, and none are invented), and the SHORT self for a guest, never with the trainer's name,
// a memory, a dream or a goal (MIND.md, "What leaves your house"). MIND: no model is called here. Every word DRAFT.
import { selfOf, SELF_INSTRUCTIONS, type SelfFacts } from "./self.js";

export type TextKind = "away" | "party" | "boxed";
/** a daemon held in the game, as the texting door sees it */
export type Textable = { name: string; personality: number; nickname: string; species: number; level: number; kind: TextKind; box?: number };
/** the save's daemons, as the reader gives them: the party (each `away` or not) and the boxes (with their box) */
export type Held = { personality: number; nickname: string; name?: string; species: number; level: number; away: boolean; egg?: boolean; box?: number };

/** a daemon's texted name: its nickname, lower case, letters and digits (as the Ollama door names its models) */
export const textName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "daemon";

/** DAEMONS, the house's own voice: a name no daemon may take, so "@daemons" is always the way back */
export const HOUSE = "daemons";

/** Who can be texted: the party first, then the boxes, an egg never; each daemon once (by personality), two of one name
 *  told apart as `rovercub`, `rovercub-2` */
export function textables(party: Held[], boxed: Held[] = []): Textable[] {
  const seen = new Set<number>(), used = new Set<string>([HOUSE]), out: Textable[] = [];
  const add = (d: Held, inBox: boolean) => {
    if (d.egg || seen.has(d.personality >>> 0)) return;
    seen.add(d.personality >>> 0);
    const base = textName(d.nickname || d.name || "daemon");
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}-${n}`;
    used.add(name);
    out.push({ name, personality: d.personality >>> 0, nickname: d.nickname || d.name || "DAEMON", species: d.species, level: d.level,
               kind: d.away ? "away" : inBox ? "boxed" : "party", ...(inBox && d.box !== undefined ? { box: d.box } : {}) });
  };
  for (const d of party) add(d, false);
  for (const d of boxed) add(d, true);
  return out;
}

/** the daemon a name means -- its texted name or its nickname, any case, an "@" before it allowed; null for none */
export function whom(list: Textable[], asked: string): Textable | null {
  const a = textName(asked.replace(/^@/, ""));
  return list.find((d) => d.name === a) ?? list.find((d) => textName(d.nickname) === a) ?? null;
}

/** the daemons a message names, in the order it names them (a word of their name, or @name) */
export function named(list: Textable[], text: string): Textable[] {
  const words = ` ${text.toLowerCase().replace(/[^a-z0-9@-]+/g, " ")} `;
  return list.map((d) => {
    const forms = [...new Set([d.name, textName(d.nickname)])];
    const at = Math.min(...forms.map((f) => { const i = words.search(new RegExp(`[ @]${f.replace(/-/g, "[- ]")}(?= )`)); return i < 0 ? Infinity : i; }));
    return { d, at };
  }).filter((x) => x.at !== Infinity).sort((a, b) => a.at - b.at).map((x) => x.d);
}

// What a text is told that a spoken talk is not: it is read, not heard -- DRAFT
export const TEXT_LINE = "You are being written to in a text message, not spoken to. Answer in a text or two, as yourself; never use emoji you would not make with your own face.";
// Where a daemon not AWAY is, said plainly so it never speaks as if it had lived the companion's days -- DRAFT
export const WHERE_LINE: Record<Exclude<TextKind, "away">, string> = {
  party: "You are in the game with your trainer, in their party, not carried by the companion; you have no days of the companion's to tell, so speak of the game, and of yourself.",
  boxed: "You are resting in a box in the game, not travelling with your trainer; you have no days of the companion's to tell, so speak of the box, the game and yourself.",
};
// A guest: someone who is not the trainer -- DRAFT
export const GUEST_LINE = "Someone who is not your trainer is writing to you. Be friendly and curious; say nothing of your trainer, their days or where they live.";
// A name no daemon held has, answered in the world, never as an error -- DRAFT
export const NOT_HELD = "No daemon by that name is with you.";
// A guest who names no daemon -- DRAFT
export const GUEST_HELLO = "Hello. The daemons here talk to friends of the house: write one's name to talk with it.";

/** the facts a daemon not AWAY has: who it is from the save and the INDEX, the day, and its own memory (made at night
 *  from its texts alone, per-daemon memory) -- none of the cares, feelings or dreams the companion keeps for the away */
export function heldFacts(f: SelfFacts): SelfFacts {
  return { nickname: f.nickname, name: f.name, types: f.types, category: f.category, entry: f.entry, level: f.level, gender: f.gender,
           said: f.said, trainer: f.trainer, box: f.box, friendship: f.friendship, day: f.day, season: f.season,
           yesterday: f.yesterday, month: f.month, kept: f.kept };
}

/** a guest's facts: the short self's own, with nothing of the trainer's -- no name, goal, memory, dream or day of theirs */
export function guestFacts(f: SelfFacts): SelfFacts {
  return { nickname: f.nickname, name: f.name, types: f.types, level: f.level, gender: f.gender, entry: f.entry, said: f.said,
           feelings: f.feelings ?? null, state: f.state ?? null, day: f.day, season: f.season };
}

/** who else is in a group chat, and the rule that each speaks only for itself -- DRAFT */
export function othersLine(others: string[], spoke: string[] = []): string {
  if (!others.length) return "";
  const said = spoke.length ? ` ${spoke.join(" and ")} ${spoke.length > 1 ? "have" : "has"} already answered this message.` : "";
  return `This is a group chat. Also here: ${others.join(", ")}. Speak only for yourself, never for them.${said}`;
}

/** the system text a daemon is given for one text */
export function textSelf(f: SelfFacts, kind: TextKind, o: { guest?: boolean; instructions?: string; others?: string[]; spoke?: string[] } = {}): string {
  const group = othersLine(o.others ?? [], o.spoke ?? []);
  if (o.guest) return [selfOf(guestFacts(f), "short"), GUEST_LINE, TEXT_LINE, group].filter(Boolean).join(" ");
  const how = o.instructions || SELF_INSTRUCTIONS;
  if (kind === "away") return selfOf(f, "full", [how, TEXT_LINE, group].filter(Boolean).join(" "));
  return selfOf(heldFacts(f), "day", [WHERE_LINE[kind], how, TEXT_LINE, group].filter(Boolean).join(" "));
}
