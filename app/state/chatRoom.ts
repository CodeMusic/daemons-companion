// BRAIN: none -- one conversation, as a screen shows it
// C-795: a conversation with one daemon out of the game, held outside the screens: what was typed is never lost by leaving.
// A message is UNSAID from when Send is pressed until it is answered: shown, kept on this device with its turn id, and tried
// again with that id and the same words, so the hub never hears it twice. The box's DRAFT is kept the same way. An answer
// still being thought about lands here whether or not its screen is open. Plain code: the client (platform/chat.ts) and where
// things are kept are given to it, so server/test/chatroom.test.ts runs it.
import { merged, type Turn } from "./chatTurns";
import { whyNot } from "./chatWords";

export type Who = { daemon: number; nickname: string; species: number; level: number; out: boolean };
export type RoomPage = { nickname: string; species: number; out: boolean; turns: Turn[]; more: boolean; oldest: number | null };
/** a message not answered: being thought about, or `why` it was not */
export type Unsaid = { turn: string; said: string; at: string; why?: string };
export type Kept = { draft: string; unsaid: Unsaid[] };

export type Room = {
  who: Who;
  /** what the conversation is: not read yet; never begun; begun; or it could not be read (`why`) */
  is: "reading" | "new" | "talk" | "stuck";
  turns: Turn[];                       // in the order said, the unanswered among them (answer null)
  thinking: string | null;             // the turn being thought about
  draft: string;
  more: boolean; reading: boolean;     // earlier ones to be had; being fetched now
  noEarlier: string | null;            // why they could not be
  gone: boolean;                       // not in the save any more
  why: string | null;
};

export type RoomDeps = {
  page: (daemon: number, before?: number) => Promise<RoomPage>;
  say: (who: Who, text: string, history: Turn[], turn: string) => Promise<{ turn: Turn }>;
  forget: (daemon: number) => Promise<void>;
  id: () => string;
  load: (daemon: number) => Partial<Kept> | null;
  keep: (daemon: number, k: Kept | null) => void;
  onPhone: boolean;
  now?: () => string;
};

export const SAID_MOST = 2000;         // the hub's own; what is past it stays in the box
const join = (a: string, b: string) => [a, b].map((s) => s.trim()).filter(Boolean).join("\n");

export class ChatRoom {
  private above: Turn[] = [];          // earlier pages, read on request
  private newest: Turn[] = [];
  private unsaid: Unsaid[];
  private draft: string;
  private thinking: string | null = null;
  private read = false;
  private begun: boolean;              // the list says something was said
  private more = false; private oldest: number | null = null; private above_ = false; private noEarlier: string | null = null;
  private gone = false;
  private why: string | null = null;
  private answered = new Map<string, number>();   // turns answered here, by when: a page asked for before that does not lose one
  private clock = 0; private epoch = 0; private asked = 0;
  private closed = false;
  private told = new Set<() => void>();
  private seen: Room;
  private turns: Turn[] = [];

  constructor(private who: Who, begun: boolean, private o: RoomDeps) {
    const k = o.load(who.daemon);
    this.draft = typeof k?.draft === "string" ? k.draft : "";
    // one being thought about when the app was closed: whether it was answered is not known, and its id asks
    this.unsaid = (Array.isArray(k?.unsaid) ? k.unsaid : []).map((u) => ({ ...u, why: u.why ?? "This was not answered." }));   // DRAFT
    this.begun = begun;
    this.seen = this.draw();
  }

  // ---- what a screen sees ----
  subscribe = (f: () => void) => { this.told.add(f); return () => { this.told.delete(f); }; };
  look = (): Room => this.seen;
  private draw(typed = false): Room {
    if (!typed) this.turns = merged([...this.above, ...this.newest], this.unsaid.map(({ why, ...u }) => ({ ...u, answer: null, ...(u.turn === this.thinking || !why ? {} : { why }) })));   // one answered after all is its answer
    const turns = this.turns, is = turns.length ? "talk" : this.read || !this.begun ? "new" : this.why ? "stuck" : "reading";
    return { who: this.who, is, turns, thinking: this.thinking, draft: this.draft, more: this.more, reading: this.above_, noEarlier: this.noEarlier, gone: this.gone, why: this.why };
  }
  private tell(typed = false) { this.seen = this.draw(typed); [...this.told].forEach((f) => f()); }
  private save(typed = false) {          // typed: only the box changed, and no message is drawn again
    if (!this.closed) this.o.keep(this.who.daemon, this.draft || this.unsaid.length ? { draft: this.draft, unsaid: this.unsaid } : null);
    this.tell(typed);
  }
  /** the household was left: nothing of it is kept from here on */
  close() { this.closed = true; this.epoch++; }

  // ---- reading it ----
  /** what the list says of it now */
  met(who: Who, begun: boolean) {
    if (begun) this.begun = true;
    if (JSON.stringify(who) === JSON.stringify(this.who)) return;
    this.who = who;
    if (who.out) this.gone = false;
    this.tell();
  }
  /** the newest page, read again */
  async refresh(): Promise<void> {
    const at = this.clock, epoch = this.epoch, n = ++this.asked;
    let p: RoomPage;
    try { p = await this.o.page(this.who.daemon); }
    catch (e) {
      if (epoch !== this.epoch || n !== this.asked) return;
      const no = e as { code?: string; message?: string };
      if (no.code === "gone") { this.gone = true; this.who = { ...this.who, out: false }; }
      this.why = whyNot(no, this.who.nickname, false);
      return this.tell();
    }
    if (epoch !== this.epoch || n !== this.asked) return;
    const has = new Set(p.turns.map((t) => t.turn)), was = this.newest;
    const late = was.filter((t) => !has.has(t.turn) && (this.answered.get(t.turn) ?? -1) > at);
    // earlier pages stay only where this one still reaches them; nothing in common, and it was deleted elsewhere, or long left
    if (this.above.length && p.more && was.some((t) => has.has(t.turn))) {
      this.above = merged(this.above, was.filter((t) => !has.has(t.turn) && !late.includes(t)));
    } else { this.above = []; this.more = p.more; this.oldest = p.oldest; }
    this.newest = merged(p.turns, late);
    this.read = true; this.why = this.noEarlier = null; this.gone = false;
    this.who = { ...this.who, nickname: p.nickname, species: p.species, out: p.out };
    if (!this.owedLess(has)) this.tell();
  }
  /** these the hub has answered after all: they are owed no more */
  private owedLess(has: Set<string>): boolean {
    const left = this.unsaid.filter((u) => !has.has(u.turn)), fewer = left.length !== this.unsaid.length;
    if (fewer) { this.unsaid = left; this.save(); }
    return fewer;
  }
  /** the page above what is shown */
  async earlier(): Promise<void> {
    if (this.above_ || !this.more || this.oldest === null) return;
    const epoch = this.epoch, from = this.oldest;
    this.above_ = true; this.noEarlier = null; this.tell();
    try {
      const p = await this.o.page(this.who.daemon, from);
      if (epoch === this.epoch && this.oldest === from) { this.above = merged(p.turns, this.above); this.more = p.more && p.oldest !== null; this.oldest = p.oldest; this.owedLess(new Set(p.turns.map((t) => t.turn))); }
    } catch (e) {                                          // said, and it can be asked for again
      if (epoch === this.epoch) this.noEarlier = whyNot(e as { code?: string; message?: string }, this.who.nickname, false);
    } finally { this.above_ = false; this.tell(); }
  }

  // ---- saying something ----
  type(words: string) { if (words !== this.draft) { this.draft = words; this.save(true); } }
  /** words put in after what is there (dictated) */
  add(words: string) { if (words.trim()) this.type(this.draft.trim() ? `${this.draft.trimEnd()} ${words.trim()}` : words.trim()); }

  /** what is in the box, said. False if it cannot be just now. */
  send(): boolean {
    const words = this.draft.trim();
    if (!words || this.thinking || !this.who.out) return false;
    const u: Unsaid = { turn: this.o.id(), said: words.slice(0, SAID_MOST).trim(), at: this.o.now?.() ?? new Date().toISOString() };
    this.draft = words.slice(SAID_MOST).trim();
    this.unsaid = [...this.unsaid, u];
    void this.go(u);
    return true;
  }
  /** one that failed, again: the same words, by the same id */
  again(turn: string) {
    const u = this.unsaid.find((x) => x.turn === turn);
    if (u && !this.thinking) void this.go(u);
  }
  /** one that failed, back in the box to be changed */
  edit(turn: string) {
    const u = this.unsaid.find((x) => x.turn === turn);
    if (!u || this.thinking === turn) return;
    this.unsaid = this.unsaid.filter((x) => x !== u);
    this.draft = join(u.said, this.draft);
    this.save();
  }
  private async go(u: Unsaid): Promise<void> {
    const epoch = this.epoch, mine = (x: Unsaid) => x.turn === u.turn;
    this.thinking = u.turn;
    this.unsaid = this.unsaid.map((x) => (mine(x) ? { turn: x.turn, said: x.said, at: x.at } : x));
    this.save();
    try {
      const r = await this.o.say(this.who, u.said, merged([...this.above, ...this.newest], []), u.turn);
      if (epoch !== this.epoch) return;
      this.answered.set(u.turn, ++this.clock);
      this.newest = merged([r.turn], this.newest);
      this.unsaid = this.unsaid.filter((x) => !mine(x));
      this.begun = true;
    } catch (e) {
      if (epoch !== this.epoch) return;
      const no = e as { code?: string; message?: string };
      if (no.code === "home" || no.code === "gone") {                // nobody to say it to: the words go back in the box, for when it is out again
        this.who = { ...this.who, out: false }; this.gone = no.code === "gone";
        if (this.unsaid.some(mine)) this.draft = join(u.said, this.draft);   // unless a page has shown it answered
        this.unsaid = this.unsaid.filter((x) => !mine(x));
      } else this.unsaid = this.unsaid.map((x) => (mine(x) ? { ...x, why: whyNot(no, this.who.nickname, this.o.onPhone) } : x));
    } finally {
      if (this.thinking === u.turn) this.thinking = null;
      if (epoch === this.epoch) this.save(); else this.tell();
    }
  }

  /** deleted, on the hub and here. Throws, having deleted nothing, where the hub says no. */
  async forget(): Promise<void> {
    await this.o.forget(this.who.daemon);
    this.epoch++;
    this.above = []; this.newest = []; this.unsaid = []; this.answered.clear();
    this.more = false; this.oldest = null; this.read = true; this.begun = false; this.why = this.noEarlier = null;
    this.save();
  }
}
