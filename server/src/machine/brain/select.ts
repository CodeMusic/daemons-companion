// C-290: this file runs on the phone too (C-111) -- door.ts imports it, and the app may -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: basal_ganglia (select) -- one action chosen from a device's own repertoire; choosing is lent, never acting
// C-695 (docs/BRAIN.md 5.7, docs/OS.md 5; HANDS, C-462): a device sends what was asked and its manifest of named actions,
// and a mind at home names one of them, or none. Nothing it writes goes back but an id and an argument the device itself
// listed, with the gate the device itself gave it; the device checks both again before anything runs. Pure: the model is
// the caller's. A plain answer in JSON rather than a model's own tool calls, so every mind in the house can be asked.

export type Act = { id: string; about: string; gate: "go" | "ask"; rooms?: string[] };
export type Select = { asked: string; actions: Act[] };
export type Chosen = { action: string | null; args?: { room: string }; gate: "go" | "ask" | "nogo" };

export const MOST_ASKED = 400, MOST_ACTIONS = 64, MOST_ABOUT = 160, MOST_ROOMS = 40, MOST_ROOM = 60, SELECT_TOKENS = 80, MOST_SYSTEM = 16_000;
const ID = /^[a-z][a-z0-9._-]{0,39}$/;
const line = (s: string) => s.replace(/\s+/g, " ").trim();

/** what the device sent, checked ({asked, actions: [{id, about, gate, arg?: {room: [...]}}]}, as `daemons-zero --hands` writes it); or why not */
export function readSelect(b: any): Select | string {
  if (typeof b?.asked !== "string" || !b.asked.trim()) return "select needs what was asked, in `asked`";   // DRAFT
  if (b.asked.length > MOST_ASKED) return `at most ${MOST_ASKED} characters asked`;   // DRAFT
  if (!Array.isArray(b.actions) || !b.actions.length || b.actions.length > MOST_ACTIONS) return `actions: 1 to ${MOST_ACTIONS} of them`;   // DRAFT
  const actions: Act[] = [], seen = new Set<string>();
  for (const a of b.actions) {
    if (typeof a?.id !== "string" || !ID.test(a.id) || seen.has(a.id)) return "each action has an id of its own";   // DRAFT
    seen.add(a.id);
    if (typeof a.about !== "string" || a.about.length > MOST_ABOUT) return `${a.id}: one line about it`;   // DRAFT
    if (!["go", "ask", "no-go"].includes(a.gate)) return `${a.id}: its gate is go, ask or no-go`;   // DRAFT
    const rooms = a.arg?.room;
    if (a.arg !== undefined && !(Array.isArray(rooms) && rooms.every((r: unknown) => typeof r === "string")))
      return `${a.id}: its argument is a room, from a list`;   // DRAFT
    if (a.gate !== "no-go") actions.push({ id: a.id, about: line(a.about), gate: a.gate, ...(rooms ? { rooms: rooms.filter((r: string) => r.length <= MOST_ROOM).slice(0, MOST_ROOMS) } : {}) });   // never offered
  }
  const s = { asked: line(b.asked), actions };
  return selectAsk(s).system.length > MOST_SYSTEM ? "its actions are too long to read through" : s;   // DRAFT
}

/** what a mind is asked (DRAFT: the companion's words to a model, never shown) */
export function selectAsk(s: Select): { system: string; user: string } {
  const list = s.actions.map((a) => `${a.id}: ${a.about}${a.rooms ? ` Its room is exactly one of: ${a.rooms.map((r) => JSON.stringify(line(r))).join(", ")}.` : ""}`).join("\n");
  return { system: "You choose what a small device does for the person holding it. These are all the actions it has:\n" + list +
                   '\nAnswer with JSON only: {"action": "<id>"}, or {"action": "<id>", "room": "<room>"} where it takes a room. ' +
                   'If none of them is what was asked for, or it is only talk, answer {"action": null}.',
           user: s.asked };
}

const NONE: Chosen = { action: null, gate: "nogo" };
/** what it answered: one of the device's own actions, or none; null, no choice could be read in it */
export function readChoice(text: string, s: Select): Chosen | null {
  let j: any;                                                 // the last it says, after any thinking: what came before was weighed
  for (const m of text.slice(text.lastIndexOf("</think>") + 1).replace(/<think>[\s\S]*$/, "").matchAll(/\{[^{}]*\}/g))
    try { const x = JSON.parse(m[0]); if ("action" in x) j = x; } catch { /* not one */ }
  if (!j) return null;
  if (j.action === null) return NONE;
  const a = s.actions.find((x) => x.id === j.action);
  if (!a) return NONE;                                        // not in the repertoire: no-go
  if (!a.rooms) return { action: a.id, gate: a.gate };
  const said = typeof j.room === "string" ? line(j.room).toLowerCase() : "";
  const room = said ? a.rooms.find((r) => line(r).toLowerCase() === said) : undefined;
  return room === undefined ? NONE : { action: a.id, args: { room }, gate: a.gate };
}
