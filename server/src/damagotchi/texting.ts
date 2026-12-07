// TEXTING's switchboard (docs/TEXTING.md 4): for every message in, one question -- who is this talking to? -- and, when
// it is a daemon, its answer. Kept on the hub so the agent that carries the messages (Hermes, through iMessage) is only a
// mouth: it forwards every message here and sends back what this says, word for word, or answers itself when told the
// message is DAEMONS'. A chat holds the daemons brought into it: one in a direct chat, up to three in a group, each
// answering when named, the one who spoke last when none is. MIND: handed a thinker, calls none. Every word DRAFT.
import type { SelfFacts } from "./self.js";
import { HOUSE, GUEST_HELLO, NOT_HELD, named, textSelf, whom, type Textable, type TextKind } from "./textself.js";
import type { Texts } from "../shared/texts.js";

export type Thinker = (system: string, history: { said: string; answer: string }[], said: string) => Promise<string>;
export type TextIn = { from: string; chat?: string; text: string; group?: boolean; at?: Date };
export type Answer = { daemon: string; nickname: string; kind: TextKind; answer: string };
export type TextOut =
  | { route: "daemons" }                                                   // DAEMONS answers: the agent's own turn
  | { route: "quiet" }                                                     // a blocked sender: nothing at all
  | { route: "here"; note?: string; answers: Answer[]; guest: boolean };   // send `note` (the house's line), then each answer

export const MOST_IN_A_GROUP = 3;

// The house's lines when a chat changes -- DRAFT
const here = (ds: Textable[]) => `${ds.map((d) => d.nickname).join(" and ")} ${ds.length > 1 ? "are" : "is"} here.`;
const gone = (d: Textable) => `${d.nickname} has gone.`;
const BACK = "DAEMONS is here.";
const FULL = `A chat holds ${MOST_IN_A_GROUP} daemons at most.`;

// What changes a chat, read by its words -- a pattern, not a model (DRAFT)
const BRING = /^\s*(?:talk to|bring in|put|bring|invite)\s+(.+?)(?:\s+on)?\s*[.!]?\s*$/i;
const BACK_TO = /^\s*(?:back to daemons|@daemons|everyone go|all of you go)\s*[.!]?\s*$/i;
const LEAVE = /^\s*(?:@?([a-z0-9][a-z0-9 -]*?),?\s+(?:go|leave|bye)|(?:bye|goodbye),?\s+@?([a-z0-9][a-z0-9 -]*?))\s*[.!]?\s*$/i;
const ONCE = /^\s*@([a-z0-9-]+)\s*:\s*([\s\S]+)$/i;

export type Context = {
  texts: Texts;
  held: Textable[];                         // who can be texted, from the save copy (textables)
  factsOf: (d: Textable, guest: boolean) => SelfFacts;
  think: Thinker;
  instructions?: string;                    // the trainer's own (self.instructions)
};

export async function switchboard(c: Context, m: TextIn): Promise<TextOut> {
  const standing = c.texts.standing(m.from);
  if (standing === "blocked") return { route: "quiet" };
  const guest = standing === "guest", group = !!m.group, chat = m.chat ?? m.from;
  const room = c.texts.room(m.from, chat, group);
  // a daemon traded or released since it was brought in is no longer in the chat
  let inRoom = room.daemons.map((p) => c.held.find((d) => d.personality === p)).filter((d): d is Textable => !!d);
  const out = (note: string | undefined, answers: Answer[] = []): TextOut => ({ route: "here", ...(note ? { note } : {}), answers, guest });
  const save = (ds: Textable[], last: number | null) => c.texts.setRoom(m.from, chat, group, { daemons: ds.map((d) => d.personality), last });

  if (BACK_TO.test(m.text)) { save([], null); return guest ? out(GUEST_HELLO) : out(BACK); }

  const bring = m.text.match(BRING);
  if (bring && !/^(daemons|@daemons)$/i.test(bring[1].trim())) {
    const asked = bring[1].split(/\s*(?:,|\band\b|&)\s*/i).filter(Boolean);
    const found = asked.map((a) => whom(c.held, a)), missing = asked.filter((_, i) => !found[i]);
    const fresh = found.filter((d): d is Textable => !!d && !inRoom.includes(d));
    if (!fresh.length) return out(missing.length ? NOT_HELD : inRoom.length ? here(inRoom) : NOT_HELD);
    const next = group ? [...inRoom, ...fresh] : [fresh[0]];
    if (next.length > MOST_IN_A_GROUP) return out(FULL);
    save(next, room.last);
    return out([here(group ? fresh : [fresh[0]]), missing.length ? NOT_HELD : ""].filter(Boolean).join(" "));
  }

  const leave = m.text.match(LEAVE);
  const leaving = leave ? whom(inRoom, (leave[1] ?? leave[2] ?? "").trim()) : null;
  if (leaving) {
    const rest = inRoom.filter((d) => d !== leaving);
    save(rest, rest.some((d) => d.personality === room.last) ? room.last : null);
    return out(rest.length ? gone(leaving) : guest ? GUEST_HELLO : `${gone(leaving)} ${BACK}`);
  }

  // @name: a message for one daemon, once, without bringing it in
  const once = m.text.match(ONCE);
  if (once && textNameOf(once[1]) !== HOUSE) {
    const d = whom(c.held, once[1]);
    if (!d) return out(NOT_HELD);
    return out(undefined, await answer(c, m, chat, guest, [d], inRoom.filter((x) => x !== d), once[2]));
  }

  if (!inRoom.length) {
    if (room.daemons.length) { save([], null); return out(NOT_HELD); }   // every daemon in it has left the save
    return guest ? out(GUEST_HELLO) : { route: "daemons" };
  }
  // who answers: in a group, every daemon named; none named, the one who spoke last (or the first brought in)
  let to = group ? named(inRoom, m.text) : [inRoom[0]];
  if (!to.length) to = [inRoom.find((d) => d.personality === room.last) ?? inRoom[0]];
  const answers = await answer(c, m, chat, guest, to, inRoom.filter((d) => !to.includes(d)), m.text);
  if (answers.length) save(inRoom, c.held.find((d) => d.name === answers[answers.length - 1].daemon)?.personality ?? room.last);
  return out(undefined, answers);
}

const textNameOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Each daemon asked in turn, never at once -- the one hot model holds one thinker -- and each told who answered before it
async function answer(c: Context, m: TextIn, chat: string, guest: boolean, to: Textable[], others: Textable[], said: string): Promise<Answer[]> {
  const answers: Answer[] = [];
  let failed: unknown;
  for (const d of to) {
    const system = textSelf(c.factsOf(d, guest), d.kind, {
      guest, instructions: c.instructions,
      others: m.group ? [...others, ...to.filter((x) => x !== d)].map((x) => x.nickname) : [],
      spoke: answers.map((a) => a.nickname) });
    const history = c.texts.window(d.personality, m.from, chat).map(({ said, answer }) => ({ said, answer }));
    let a = "";
    try { a = (await c.think(system, history, said)).trim(); } catch (e) { failed = e; }   // one daemon's silence never loses another's answer
    if (!a) continue;
    c.texts.keep(d.personality, m.from, chat, said, a, guest, m.at);
    answers.push({ daemon: d.name, nickname: d.nickname, kind: d.kind, answer: a });
  }
  if (failed && !answers.length) throw failed;
  return answers;
}
