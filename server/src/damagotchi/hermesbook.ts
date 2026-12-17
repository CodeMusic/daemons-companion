// C-744 (daemons-hermes docs/HERMES.md 2, 5): the hub's HERMES book -- who may text the Hermes agent (iMessage) and at what level.
// Kept in the hub's settings as JSON; every handle is a HASH (Texts.hash, the hub's own salt), never a number or an
// address. The Hermes plugin reads it over HTTP (Task 2). MIND: it never imports the machine.
import cardsJson from "../../data/index_cards.json" with { type: "json" };
import type { Store } from "../shared/store.js";
import type { Texts } from "../shared/texts.js";

export type Tools = "owner" | "creative" | "chat";
export type Memory = "owner" | "household" | "personal" | "none";
export interface HType { id: string; name: string; tools: Tools; memory: Memory; notifyNewDaemon: boolean;
                         canSwitchDaemon: boolean; dailyLimit: number | null; web: boolean; unknownReply: "silent" | "line" }
export interface Person { id: string; name: string; type: string; handles: string[]; shown: string[]; notifyNewDaemon: boolean | null }
export interface HRequest { hash: string; shown: string; first: string; at: string; count: number; blocked?: true; known?: true }
export interface Who { known: boolean; level: HType | null; person: { id: string; name: string } | null;
                       pool: "owner" | "household" | `person-${string}` | null; form: number }
export type CommandId = "speak" | "look" | "sing" | "which" | "become" | "back" | "stopNew";
export interface HCommand { id: CommandId; match: "starts" | "fuzzy"; phrases: string[]; on: boolean }
export type Handle = { raw?: string; hash?: string };

/** RoverByte's species id: the key of its card in index_cards.json */
export const ROVERBYTE: number = (() => {
  const cards = (cardsJson as unknown as { cards: Record<string, { name: string; national?: number }> }).cards;
  const hit = Object.entries(cards).find(([, c]) => c.name === "ROVERBYTE");
  if (!hit) throw new Error("index_cards.json has no ROVERBYTE card");
  return hit[1].national ?? Number(hit[0]);
})();

const day = 86_400_000, MAX_REQUESTS = 20, KEEP_DAYS = 30, FIRST_LEN = 280;
const base = { canSwitchDaemon: true, dailyLimit: null, web: false, unknownReply: "silent" as const };
const DEFAULT_TYPES: HType[] = [
  { id: "owner", name: "Owner", tools: "owner", memory: "owner", notifyNewDaemon: false, ...base, web: true },
  { id: "family", name: "Family", tools: "creative", memory: "household", notifyNewDaemon: true, ...base },
  { id: "friend", name: "Friend", tools: "creative", memory: "personal", notifyNewDaemon: false, ...base },
  { id: "acquaintance", name: "Acquaintance", tools: "creative", memory: "none", notifyNewDaemon: false, ...base },
];

// spec 7: what a text can say to the agent, answered without the model (phrases lower-case, matched after normalising)
const DEFAULT_COMMANDS: HCommand[] = [
  { id: "speak", match: "starts", phrases: ["speak"], on: true },
  { id: "look", match: "fuzzy", phrases: ["show me what you look like", "what do you look like", "send a picture of yourself"], on: true },
  { id: "sing", match: "fuzzy", phrases: ["sing your song", "your song", "sing for me"], on: true },
  { id: "which", match: "fuzzy", phrases: ["which daemons", "who can i talk to", "list daemons"], on: true },
  { id: "become", match: "starts", phrases: ["become", "switch to", "channel", "let me talk to"], on: true },
  { id: "back", match: "fuzzy", phrases: ["back to roverbyte", "be yourself"], on: true },
  { id: "stopNew", match: "fuzzy", phrases: ["stop new daemons"], on: true },
];

const TOOLS_RANK: Record<Tools, number> = { owner: 0, creative: 1, chat: 2 };
const MEMORY_RANK: Record<Memory, number> = { owner: 0, household: 1, personal: 2, none: 3 };
// lower is more trusted. The built-in ids keep their order; a custom type sits by its tools, then its memory
const BUILTIN_RANK: Record<string, number> = { owner: 0, family: 5, friend: 6, acquaintance: 7 };
const rank = (t: HType) => BUILTIN_RANK[t.id] ?? TOOLS_RANK[t.tools] * 4 + MEMORY_RANK[t.memory];

/** what a handle looks like in a list: a phone as …last four, an email as first letter…@domain */
const shownOf = (raw: string): string => {
  const s = raw.trim().toLowerCase();
  if (s.includes("@")) { const [u, d] = s.split("@"); return `${u.slice(0, 1)}…@${d}`; }
  return `…${s.replace(/\D/g, "").slice(-4)}`;
};

export class HermesBook {
  constructor(private store: Store, private texts: Texts) {}

  private read<T>(key: string, fallback: T): T {
    try { const v = this.store.getSetting(key); return v ? (JSON.parse(v) as T) : structuredClone(fallback); } catch { return structuredClone(fallback); }
  }
  private write(key: string, v: unknown) {
    this.store.setSetting(key, JSON.stringify(v));
    this.store.setSetting("hermes.version", String(this.version() + 1));
  }
  version(): number { return Number(this.store.getSetting("hermes.version") ?? 0) || 0; }

  // ---- types
  types(): HType[] { return this.read<HType[]>("hermes.types", DEFAULT_TYPES); }
  saveType(t: HType) {
    if (t.id === "owner") throw new Error("the Owner type cannot be edited");
    // Object.hasOwn, not `in`: "constructor" is in every object, and would make rank() NaN
    if (!Object.hasOwn(TOOLS_RANK, t.tools) || !Object.hasOwn(MEMORY_RANK, t.memory)) throw new Error("a type needs valid tools and memory");
    const all = this.types(), i = all.findIndex((x) => x.id === t.id);
    if (i < 0) all.push(t); else all[i] = t;
    this.write("hermes.types", all);
  }
  deleteType(id: string) {
    if (id === "owner") throw new Error("the Owner type cannot be deleted");
    if (this.people().some((p) => p.type === id)) throw new Error(`type ${id} is held by a person`);
    this.write("hermes.types", this.types().filter((x) => x.id !== id));
  }

  // ---- commands (editing is plan 3)
  commands(): HCommand[] { return this.read<HCommand[]>("hermes.commands", DEFAULT_COMMANDS); }

  // ---- people
  people(): Person[] { return this.read<Person[]>("hermes.people", []); }
  /** the Owner is TEXTING's trainer list, exactly one person: no one is made an Owner here */
  private personType(type: string) {
    if (type === "owner") throw new Error("the Owner is TEXTING's trainer, never a person added here");
    if (!this.types().some((t) => t.id === type)) throw new Error(`no type ${type}`);
  }
  addPerson(name: string, type: string, handle: Handle | Handle[]): Person {
    this.personType(type);
    const reqs = this.requests(), all = this.people(), handles: string[] = [], shown: string[] = [];
    for (const h of Array.isArray(handle) ? handle : [handle]) {
      const hash = h.raw !== undefined ? this.texts.hash(h.raw) : h.hash;
      if (!hash) throw new Error("a handle needs a raw or a hash");
      if (handles.includes(hash)) continue;
      if (all.some((p) => p.handles.includes(hash))) throw new Error("that handle already belongs to a person");
      handles.push(hash);
      shown.push(h.raw !== undefined ? shownOf(h.raw) : reqs.find((r) => r.hash === hash)?.shown ?? "…");
    }
    if (!handles.length) throw new Error("a person needs a handle");
    const p: Person = { id: Math.random().toString(36).slice(2, 10), name, type, handles, shown, notifyNewDaemon: null };
    this.write("hermes.people", [...all, p]);
    this.write("hermes.requests", reqs.filter((r) => !handles.includes(r.hash)));
    return p;
  }
  setType(personId: string, type: string) {
    this.personType(type);
    const all = this.people(), p = all.find((x) => x.id === personId);
    if (!p) throw new Error("no such person");
    p.type = type;
    this.write("hermes.people", all);
  }
  /** C-761: one person kept twice (a number and an email) made one: `from`'s handles go to `personId`, and `from` goes.
   *  Only within a type -- a join never changes what a handle may do. `from`'s own memory, if it had one, stays behind. */
  joinPerson(personId: string, from: string, name?: string): Person {
    const all = this.people(), p = all.find((x) => x.id === personId), q = all.find((x) => x.id === from);
    if (!p || !q || p === q) throw new Error("a join needs two people");
    if (p.type !== q.type) throw new Error("only two people of one type can be joined");
    p.handles.push(...q.handles); p.shown.push(...q.shown);
    p.notifyNewDaemon = p.notifyNewDaemon === false || q.notifyNewDaemon === false ? false : p.notifyNewDaemon ?? q.notifyNewDaemon;
    if (name) p.name = name;
    this.write("hermes.people", all.filter((x) => x !== q));
    return p;
  }
  /** C-792: one handle taken from a person, as when it leaves their contact card; with their last one they go too */
  dropHandle(personId: string, hash: string) {
    const all = this.people(), p = all.find((x) => x.id === personId), i = p ? p.handles.indexOf(hash) : -1;
    if (!p || i < 0) throw new Error("no person holds that handle");
    p.handles.splice(i, 1); p.shown.splice(i, 1);
    this.write("hermes.people", all.filter((x) => x.handles.length > 0));
  }
  removePerson(personId: string) { this.write("hermes.people", this.people().filter((p) => p.id !== personId)); }

  /** who hears of a new daemon: each person's own choice, else their type's */
  notifyList(): { hashes: string[]; on: boolean }[] {
    const types = this.types();
    return this.people().map((p) => ({ hashes: p.handles, on: p.notifyNewDaemon ?? types.find((t) => t.id === p.type)?.notifyNewDaemon ?? false }));
  }
  setNotify(handle: Handle, on: boolean): boolean {
    const hash = handle.raw !== undefined ? this.texts.hash(handle.raw) : handle.hash;
    const all = this.people(), p = hash ? all.find((x) => x.handles.includes(hash)) : undefined;
    if (!p) return false;
    p.notifyNewDaemon = on;
    this.write("hermes.people", all);
    return true;
  }

  // ---- requests: a stranger's first text, held for the Owner to answer
  requests(): HRequest[] { return this.read<HRequest[]>("hermes.requests", []); }
  hold(raw: string, text: string, now = new Date()): HRequest {
    const hash = this.texts.hash(raw), cut = now.getTime() - KEEP_DAYS * day;
    // C-745: a declined (blocked) handle is never held again -- else its next text would undo the decline
    if (this.texts.standing(raw) === "blocked") return { hash, shown: shownOf(raw), first: "", at: now.toISOString(), count: 0, blocked: true };
    // final review I4: a trainer, or a handle a person already holds (added a moment ago, before the plugin's cached
    // answer ran out), is never a request -- it says so, and the plugin drops what it cached for the sender
    if (this.texts.standing(raw) === "trainer" || this.people().some((p) => p.handles.includes(hash))) {
      return { hash, shown: shownOf(raw), first: "", at: now.toISOString(), count: 0, known: true };
    }
    const all = this.requests().filter((r) => Date.parse(r.at) >= cut);
    let r = all.find((x) => x.hash === hash);
    if (r) { r.count++; r.at = now.toISOString(); }
    else { r = { hash, shown: shownOf(raw), first: text.slice(0, FIRST_LEN), at: now.toISOString(), count: 1 }; all.push(r); }
    this.write("hermes.requests", all.slice(-MAX_REQUESTS));
    return r;
  }
  /** decline a request: forget it and block the handle (TEXTING's blocked list holds hashes, so it is written directly) */
  decline(hash: string) {
    let blocked: string[] = [];
    try { blocked = JSON.parse(this.store.getSetting("text.blocked") ?? "[]"); } catch { /* start a fresh list */ }
    if (!blocked.includes(hash)) this.store.setSetting("text.blocked", JSON.stringify([...blocked, hash]));
    this.write("hermes.requests", this.requests().filter((r) => r.hash !== hash));
  }

  // ---- who a text is from, and what they get
  private one(raw: string): { level: HType; person: Person | null } | null {
    if (this.texts.standing(raw) === "blocked") return null;
    const types = this.types();
    if (this.texts.standing(raw) === "trainer") {
      const level = types.find((t) => t.id === "owner");
      return level ? { level, person: null } : null;
    }
    const hash = this.texts.hash(raw), person = this.people().find((p) => p.handles.includes(hash));
    const level = person && types.find((t) => t.id === person.type);
    return person && level ? { level, person } : null;
  }

  who(handle: string, chat: string, members?: string[]): Who {
    const form = this.form(chat), unknown: Who = { known: false, level: null, person: null, pool: null, form };
    const sender = this.one(handle);
    if (!sender) return unknown;
    const group = members && members.length > 0;
    const all = group ? [sender, ...members.filter((m) => this.texts.hash(m) !== this.texts.hash(handle)).map((m) => this.one(m))] : [sender];
    if (all.some((x) => !x)) return unknown;
    const known = all as { level: HType; person: Person | null }[];
    const lowest = known.reduce((a, b) => (rank(b.level) > rank(a.level) ? b : a)).level;
    let pool: Who["pool"];
    if (known.every((x) => x.level.memory === "owner" || x.level.memory === "household")) {
      pool = known.every((x) => x.level.memory === "owner") ? "owner" : "household";
    } else if (!group && sender.level.memory === "personal" && sender.person) pool = `person-${sender.person.id}`;
    else pool = null;
    return { known: true, level: lowest, person: sender.person && { id: sender.person.id, name: sender.person.name }, pool, form };
  }

  // ---- each chat's form: which daemon it is talking to (RoverByte until changed)
  private forms(): Record<string, number> { return this.read<Record<string, number>>("hermes.forms", {}); }
  form(chat: string): number { return this.forms()[this.texts.hash(chat)] ?? ROVERBYTE; }
  setForm(chat: string, species: number | null) {
    const f = this.forms(), h = this.texts.hash(chat);
    if (species === null) delete f[h]; else f[h] = species;
    this.write("hermes.forms", f);
  }
}
