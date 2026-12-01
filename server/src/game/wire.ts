// C-569: THE WIRE on the hub (DAEMONS docs/wire-spike.md 3, T-621's spike) -- a person in the town says a line a mind
// wrote, and every host (the playground in a browser, a Pi, mGBA on a Mac) asks the hub for it, so all of them share one
// persona table and one checker. The checker is tools/wire_bridge.py's, moved here: a word the game never says, a
// character the font has not got, or a line wider than the message box is refused, asked for once more, then given up
// (the game says its written line instead). The line comes back already wrapped and encoded in the game's own bytes.
//
// Also the settings (which of the companion's kinds may be gamified at night: each opt-in, all off until chosen) and the
// queue (the dispatches waiting for the next SYNC). The nightly job and the save's mailbox (sectors 30 and 31) wait on
// the game's half and on the user's choice between the telephone and the recap on Continue. No node: imports.
import charmapJson from "../../data/charmap.json" with { type: "json" };

const CM = charmapJson as { bytes: Record<string, string>; widths?: Record<string, number> };
const BYTE = new Map(Object.entries(CM.bytes).map(([hex, ch]) => [ch, parseInt(hex, 16)]));
const WIDTH = CM.widths ?? {};

export const BOX_PX = 208, LINES = 2, BOXES = 2, LINE_CHARS = 90;
const NEWLINE = 0xfe, PROMPT_CLEAR = 0xfb, EOS = 0xff;

// Who is wired, and in what voice: "<map folder>:<local id>" -> a sketch of the person. DRAFT, like every word the game says.
export const PERSONAS: Record<string, string> = {
  "PalletTown:2": "a heavy, kindly man who stands by the town's road. He keeps his things in the PORT, the machine that "
                + "holds daemons without running them, and wonders what that is like from the inside. He is curious and slow-spoken.",
};
export const DEFAULT_PERSONA = "a person who lives here and is glad of a passer-by.";

// words the game never says, in any line (the creatures are DAY-mons, never the word they are taken for)
export const BANNED = /pok[eé]mon|\bdemons?\b|\bAI\b|\bgames?\b|\bplayers?\b|\bNintendo\b|\bmodel\b/i;

export function whenOf(hour: number): string {
  return hour < 5 || hour >= 21 ? "night" : hour < 9 ? "early morning" : hour < 17 ? "the middle of the day" : "evening";
}

export function setupFor(a: { map: string; localId: number; town?: string; name?: string; hour: number }): string {
  const persona = PERSONAS[`${a.map}:${a.localId}`] ?? DEFAULT_PERSONA;
  const town = (a.town || a.map.replace(/([a-z])([A-Z0-9])/g, "$1 $2")).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  return `You are ${persona} You live in ${town}. It is ${whenOf(a.hour)}. Someone called ${a.name || "a traveller"} has `
       + `stopped to talk to you. Say ONE thing to them, at most ${LINE_CHARS} characters, in plain spoken words, as `
       + "yourself. No emoji, no quotation marks, no stage directions. The creatures here are called daemons; never call "
       + "them anything else. Do not mention computers, AI, games or players.";
}
export const WIRE_QUESTION = "They say hello. What do you say?";

// the model's words made into the game's: its first line, straight quotes and dashes, the apostrophe the font draws
export function clean(raw: string): string {
  return (raw.split("\n").find((l) => l.trim()) ?? "").trim().replace(/^["“”]+|["“”]+$/g, "")
    .replace(/['‘]/g, "’").replace(/[—–]/g, "-").replace(/[“”]/g, "").replace(/…/g, "...").replace(/\s+/g, " ").trim();
}

const widthOf = (word: string) => [...word].reduce((w, c) => w + (WIDTH[c] ?? 0), 0);

// [[line, line], [line, line]], or null when a character has no glyph, a word is wider than the box, or it is too long
export function wrap(text: string): string[][] | null {
  if (!text || [...text].some((c) => c !== " " && (!BYTE.has(c) || WIDTH[c] === undefined))) return null;
  const space = WIDTH[" "] ?? 0, lines: string[] = [];
  let cur: string[] = [], w = 0;
  for (const word of text.split(" ")) {
    const ww = widthOf(word);
    if (ww > BOX_PX) return null;
    if (cur.length && w + space + ww > BOX_PX) { lines.push(cur.join(" ")); cur = []; w = 0; }
    w = cur.length ? w + space + ww : ww;
    cur.push(word);
  }
  if (cur.length) lines.push(cur.join(" "));
  if (lines.length > LINES * BOXES) return null;
  const boxes: string[][] = [];
  for (let i = 0; i < lines.length; i += LINES) boxes.push(lines.slice(i, i + LINES));
  return boxes;
}

// the boxes in the game's bytes: \n between a box's lines, \p between boxes, EOS at the end
export function encode(boxes: string[][]): Uint8Array {
  const out: number[] = [];
  boxes.forEach((box, b) => {
    if (b) out.push(PROMPT_CLEAR);
    box.forEach((line, l) => { if (l) out.push(NEWLINE); for (const c of line) out.push(BYTE.get(c)!); });
  });
  out.push(EOS);
  return Uint8Array.from(out);
}

export type Check = { text: string; ok: boolean; why?: "banned" | "fit" };
// deny: the household's own patterns (names, and the game's secrets), kept in the hub's settings as `wire.deny`, one
// regular expression a line -- never in this repository, which is public
export function denyOf(get: (k: string) => string | null): RegExp[] {
  return (get("wire.deny") ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .flatMap((l) => { try { return [new RegExp(l, "i")]; } catch { return []; } });
}
export function check(raw: string, deny: RegExp[] = []): Check & { boxes?: string[][] } {
  const text = clean(raw);
  if (BANNED.test(text) || deny.some((d) => d.test(text))) return { text, ok: false, why: "banned" };
  const boxes = wrap(text);
  return boxes ? { text, ok: true, boxes } : { text, ok: false, why: "fit" };
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

export type LineAsk = { map: string; localId: number; town?: string; name?: string; edition?: string };
export type LineAnswer = { text: string; bytes: string; by: string; tries: (Check & { s: number })[] }
                       | { fail: true; tries: (Check & { s: number; error?: string })[] };

// one line: asked, checked, asked once more on a miss, then given up
export async function lineFor(a: LineAsk, think: (system: string, user: string, most: number) => Promise<{ text: string | null; by: string }>,
                              now = new Date(), deny: RegExp[] = []): Promise<LineAnswer> {
  const system = setupFor({ ...a, hour: now.getHours() });
  const tries: (Check & { s: number; error?: string })[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const t = Date.now();
    let said: { text: string | null; by: string };
    try { said = await think(system, WIRE_QUESTION, 60); }
    catch (e) { tries.push({ text: "", ok: false, s: (Date.now() - t) / 1000, error: String((e as Error)?.message ?? e).slice(0, 120) }); break; }
    const c = check(said.text ?? "", deny);
    tries.push({ text: c.text, ok: c.ok, ...(c.why ? { why: c.why } : {}), s: Math.round((Date.now() - t) / 10) / 100 });
    if (c.ok && c.boxes) return { text: c.text, bytes: hex(encode(c.boxes)), by: said.by, tries };
  }
  return { fail: true, tries };
}

// the request's body, checked: a map folder (letters and digits, as data/maps names them) and a local id
export function lineAsk(b: unknown): LineAsk | string {
  const o = (b ?? {}) as Record<string, unknown>;
  if (typeof o.map !== "string" || !/^[A-Za-z0-9_]{1,40}$/.test(o.map)) return "map is a map's folder name, as PalletTown";
  const id = Number(o.localId);
  if (!Number.isInteger(id) || id < 0 || id > 255) return "localId is the person's local id, 0 to 255";
  const str = (v: unknown, most: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, most) : undefined);
  return { map: o.map, localId: id, town: str(o.town, 30), name: str(o.name, 12),
           edition: o.edition === "CONTEXT" ? "CONTEXT" : "CONTENT" };
}

// the kinds that may be gamified at night -- each the player's own choice, all off until chosen
export const WIRE_KINDS = ["dreams", "goals", "steps", "places", "chats"] as const;
export type WireKind = typeof WIRE_KINDS[number];
export function wireSettings(get: (k: string) => string | null): Record<WireKind, boolean> {
  let held: unknown = null;
  try { held = JSON.parse(get("wire.kinds") ?? "null"); } catch { /* none chosen */ }
  const on = Array.isArray(held) ? held : [];
  return Object.fromEntries(WIRE_KINDS.map((k) => [k, on.includes(k)])) as Record<WireKind, boolean>;
}
export function keepWireSettings(get: (k: string) => string | null, set: (k: string, v: string | null) => void, b: unknown) {
  const now = wireSettings(get), o = (b ?? {}) as Record<string, unknown>;
  for (const k of WIRE_KINDS) if (typeof o[k] === "boolean") now[k] = o[k] as boolean;
  const on = WIRE_KINDS.filter((k) => now[k]);
  set("wire.kinds", on.length ? JSON.stringify(on) : null);
  return now;
}

// the dispatches waiting for the next SYNC (the nightly job fills it, once the game's half is built); the app's preview
export type Dispatch = { kind: "line" | "rumour" | "page" | "gift"; night: string; text: string; bytes?: string };
export function wireQueue(get: (k: string) => string | null): Dispatch[] {
  try { const q = JSON.parse(get("wire.queue") ?? "[]"); return Array.isArray(q) ? q : []; } catch { return []; }
}

// ---- the night -------------------------------------------------------------------------------------------------------
// The nightly job (wire-spike.md 3): what the player's day was, in SHAPES, never their words (section 4: "a broken
// night; three goals done; a long walk"), only for the kinds the player turned on; a mind makes a few small things a
// person in the town might say of it, as fable; each is checked as a line is; the good ones wait in the queue for the
// next SYNC. Idempotent per night. Nothing runs while every kind is off.
export type DayShapes = { dream?: { quality: string; hours: number; stirs: number } | null; goals?: number; steps?: { steps: number; goal: number };
                          walkedMetres?: number; chats?: number };
export function shapesSaid(s: DayShapes): string[] {
  const out: string[] = [];
  if (s.dream) out.push(`a ${s.dream.quality} night of about ${Math.round(s.dream.hours)} hours${s.dream.stirs > 2 ? ", restless" : ""}`);
  if (s.goals !== undefined) out.push(s.goals ? `${s.goals} thing${s.goals === 1 ? "" : "s"} they set out to do, done` : "nothing they set out to do got done");
  if (s.steps) out.push(s.steps.steps >= s.steps.goal ? "a long day on their feet" : s.steps.steps > s.steps.goal / 2 ? "a fair bit of walking" : "a day mostly sitting still");
  if (s.walkedMetres !== undefined) out.push(s.walkedMetres > 5000 ? "a long way travelled" : s.walkedMetres > 500 ? "a short trip out" : "a day close to home");
  if (s.chats !== undefined) out.push(s.chats ? "some talk with friends" : "a quiet day with no talk");
  return out;
}
export const NIGHT_SETUP = "You write what the people of a small quiet town say to a traveller about the day just past, "
  + "as if they had noticed it in the weather, the road and the animals, never as if they had watched the traveller. "
  + "Fable only: no names, no numbers, no times. The creatures here are called daemons; never call them anything else. "
  + `Do not mention computers, AI, games or players. Each thing said is one sentence of at most ${LINE_CHARS} characters, plain spoken words.`;
export const nightQuestion = (said: string[], most: number) =>
  `The day was: ${said.join("; ")}. Write ${most} different things a person might say about it, one a line, nothing else.`;

export const QUEUE_MOST = 25, NIGHT_LINES = 3;
// Unseen nights accumulate (wire-spike.md 3): past QUEUE_MOST the oldest are merged into one rumour, never dropped
// silently -- the rumour names the span of nights it stands for, and grows to cover more as the queue overflows again.
export const MERGED = "While you were away, the town had plenty to say about you.";   // DRAFT
export function keepQueue(q: Dispatch[]): Dispatch[] {
  if (q.length <= QUEUE_MOST) return q;
  const over = q.slice(0, q.length - QUEUE_MOST + 1), rest = q.slice(q.length - QUEUE_MOST + 1);
  const first = over[0].night.split("..")[0], last = over[over.length - 1].night.split("..").pop()!;
  const c = check(MERGED);
  return [{ kind: "rumour", night: first === last ? first : `${first}..${last}`, text: c.text, ...(c.boxes ? { bytes: hex(encode(c.boxes)) } : {}) }, ...rest];
}
export async function runNight(get: (k: string) => string | null, set: (k: string, v: string | null) => void, shapes: DayShapes,
                               think: (system: string, user: string, most: number) => Promise<{ text: string | null; by: string }>,
                               night: string): Promise<{ night: string; ran: boolean; added: number; why?: string; by?: string }> {
  if (get("wire.night.last") === night) return { night, ran: false, added: 0, why: "already ran tonight" };
  const said = shapesSaid(shapes);
  if (!said.length) return { night, ran: false, added: 0, why: "no kind is turned on, or none had anything" };
  const answer = await think(NIGHT_SETUP, nightQuestion(said, NIGHT_LINES), 200);
  const deny = denyOf(get), seen = new Set<string>(), add: Dispatch[] = [];
  for (const raw of (answer.text ?? "").split("\n").map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "")).filter((l) => l.trim())) {
    const c = check(raw, deny);
    if (c.ok && c.boxes && !seen.has(c.text) && add.length < NIGHT_LINES) { seen.add(c.text); add.push({ kind: "line", night, text: c.text, bytes: hex(encode(c.boxes)) }); }
  }
  set("wire.queue", JSON.stringify(keepQueue([...wireQueue(get), ...add])));
  set("wire.night.last", night);
  return { night, ran: true, added: add.length, by: answer.by };
}
