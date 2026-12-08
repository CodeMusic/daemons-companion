// BRAIN: none -- a conversation's turns, as this phone holds them
// C-795: CHAT's turns on this phone. A turn is held here from the moment it is answered until the hub is known to have it:
// one answered off the hub (by this phone, by an endpoint) is owed to it, and sent oldest first, one at a time, until the
// hub says it has it; one the hub answered is held only until a page shows it, so a page kept from before cannot lose it.
// Nothing but a hub that has it, or the player deleting the conversation, lets one go, short of OWED_MOST
// for one daemon. Plain code: the disk and the
// sending are given to it (platform/chat.ts), so server/test/chatturns.test.ts runs it.

/** a turn as a screen shows it: no answer yet, or `why` there is none; `by`, who answered, where this phone knows */
export type Turn = { turn: string; said: string; answer: string | null; at: string; why?: string; by?: string };
/** one held: `sent`, when the hub was known to have it; without it, it is owed */
export type Held = Turn & { answer: string; sent?: string };
export type Disk = { load: () => Record<string, Held[]>; write: (daemon: number, turns: Held[]) => void };

const when = (t: { at: string }) => Date.parse(t.at) || 0;
const inOrder = <T extends { at: string }>(ts: T[]): T[] => [...ts].sort((a, b) => when(a) - when(b));

/** One conversation from two tellings of it: each turn once, the hub's where both have it, in the order they were said */
export function merged(hub: Turn[], mine: Turn[]): Turn[] {
  const all = new Map(mine.map((t) => [t.turn, t]));
  for (const t of hub) {
    const by = t.by ?? (all.get(t.turn)?.answer === t.answer ? all.get(t.turn)?.by : undefined);
    all.set(t.turn, by ? { ...t, by } : t);
  }
  return inOrder([...all.values()]);
}

/** what a model is handed of the talk so far: the last `n` answered, oldest first, each cut to `most`; never the one asked */
export function lately(history: Turn[], asked: string, n: number, most: number): { said: string; answer: string }[] {
  return inOrder(history.filter((t) => t.answer && t.turn !== asked)).slice(-n)
    .map((t) => ({ said: t.said.slice(0, most), answer: t.answer!.slice(0, most) }));
}

/** a turn's id: sixteen random bytes as a UUID (v4) */
export function uuid(random: Uint8Array): string {
  const b = [...random.slice(0, 16)];
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  return b.map((x) => x.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

/** Whose words an answer was, when it was not the hub's: the hub's pages do not say. Never the words, only their sum, since if
 *  the hub's own answer is the one kept it is not this one's. */
export type Label = { turn: string; daemon: number; by: string; sum: number };
export const LABELS_MOST = 300;
/** a number for some words (FNV-1a) */
export function sumOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export const SENT_MOST = 40;   // the hub's own page (damagotchi/chat.ts)
export const OWED_MOST = 200;  // an older hub, with no CHAT, never takes them

/** Two copies of each thing kept, written in turn, so a write cut short leaves the other whole and each thing is written once.
 *  The one with the greater number is the newer. null removes both, and cut short leaves nothing of them: an
 *  empty one, the newest, is written first. */
export function twoCopies(io: { read: (file: string) => string | null; write: (file: string, s: string) => void; remove: (file: string) => void }) {
  const files = (name: string) => [`${name}.json`, `${name}.json.2`];
  const look = (name: string) => files(name).map((file): { file: string; n: number; what: unknown } => {
    try {
      const r = JSON.parse(io.read(file) ?? "null") as { n?: unknown; what?: unknown } | null;
      if (typeof r?.n === "number") return { file, n: r.n, what: r.what };
    } catch { /* cut short */ }
    return { file, n: 0, what: null };
  }).sort((a, b) => a.n - b.n);
  const next = new Map<string, { file: string; n: number }>();       // where this run writes each next
  return {
    read: (name: string): unknown => look(name)[1].what,
    write: (name: string, what: unknown) => {
      if (what === null) {
        next.delete(name);
        const [older, newer] = look(name);
        if (newer.n) try { io.write(older.file, JSON.stringify({ n: newer.n + 1, what: null })); } catch { /* removed, all the same */ }
        io.remove(newer.file); io.remove(older.file);
        return;
      }
      let to = next.get(name);
      if (!to) { const [older, newer] = look(name); to = { file: older.file, n: newer.n + 1 }; }
      io.write(to.file, JSON.stringify({ n: to.n, what }));
      next.set(name, { file: files(name).find((f) => f !== to!.file)!, n: to.n + 1 });
    },
  };
}
const REST_MS = 5 * 60_000, REST_MOST = 60 * 60_000, FAILS = 3;
export class Turns {
  private all: Record<string, Held[]> | null = null;
  private going: Promise<void> | null = null;
  private hushed = 0;
  // what was passed over, a daemon's ("d7") or one turn's: how often it failed, and when it may be tried again
  private rests = new Map<string, { fails: number; until: number }>();
  constructor(private disk: Disk, private now: () => number = Date.now) {}

  private held() { return (this.all ??= this.disk.load()); }
  private put(daemon: number, turns: Held[]) {
    const all = this.held();
    if (turns.length) all[daemon] = turns; else delete all[daemon];
    this.disk.write(daemon, turns);
  }
  of(daemon: number): Held[] { return this.held()[daemon] ?? []; }

  /** a turn answered; `sent`, when the hub is known to have it already */
  hold(daemon: number, t: Turn & { answer: string }, sent?: string) {
    const was = this.of(daemon).find((x) => x.turn === t.turn), at = sent ?? was?.sent;
    const all = inOrder<Held>([...this.of(daemon).filter((x) => x !== was), at ? { ...t, sent: at } : t]);
    // talked with aloud and its CHAT never opened, no page comes to let these go: the hub has them, so only the newest are held
    const old = new Set([...all.filter((x) => x.sent).slice(0, -SENT_MOST), ...all.filter((x) => !x.sent).slice(0, -OWED_MOST)]);
    this.put(daemon, all.filter((x) => !old.has(x)));
  }
  /** A page the hub gave shows these turns: it has them. `asked`, when the conversation's newest page was asked for: one the
   *  hub had before that and does not show there is gone from it (or long past), and is let go too -- never one it is owed. */
  seen(daemon: number, shown: string[], asked?: string) {
    const was = this.of(daemon), left = was.filter((t) => !shown.includes(t.turn) && !(asked && t.sent && t.sent < asked));
    if (left.length !== was.length) this.put(daemon, left);
  }
  drop(daemon: number) { this.put(daemon, []); }
  /** every turn the hub has, let go; what it is owed stays */
  dropSent() {
    for (const [d, ts] of Object.entries(this.held())) if (ts.some((t) => t.sent)) this.put(Number(d), ts.filter((t) => !t.sent));
  }

  /** what the hub does not have yet, every daemon's, oldest first */
  owed(): { daemon: number; held: Held; at: string }[] {
    return inOrder(Object.entries(this.held()).flatMap(([d, ts]) => ts.filter((t) => !t.sent).map((held) => ({ daemon: Number(d), held, at: held.at }))));
  }
  /** all of it let go, unsent: the household was left */
  clear() { this.all = {}; this.rests.clear(); }

  private failed(key: string, patience: number) {            // passed over once it has failed `patience` times; then longer each time
    const fails = (this.rests.get(key)?.fails ?? 0) + 1, past = fails - patience;
    this.rests.set(key, { fails, until: past < 0 ? 0 : this.now() + Math.min(REST_MS * 2 ** past, REST_MOST) });
  }
  private resting(key: string) { return (this.rests.get(key)?.until ?? 0) > this.now(); }

  /** What is owed, sent: one at a time, oldest first, one run at a time. A NO about one daemon (gone) or one turn (a 400, or
   *  the same fault three times) is passed over, and rests; a hub out of reach, or quiet, is waited for. `keep` throws what
   *  was not kept. */
  send(keep: (daemon: number, t: Held) => Promise<unknown>): Promise<void> {
    if (this.hushed) return Promise.resolve();
    return (this.going ??= this.run(keep).finally(() => { this.going = null; }));
  }
  private async run(keep: (daemon: number, t: Held) => Promise<unknown>) {
    while (!this.hushed) {
      const next = this.owed().find((o) => !this.resting(`d${o.daemon}`) && !this.resting(o.held.turn));
      if (!next) return;
      const { turn } = next.held, daemon = `d${next.daemon}`;
      try { await keep(next.daemon, next.held); }
      catch (e) {
        const no = e as { code?: string; status?: number };
        if (no.code === "gone") this.failed(daemon, 1);
        else if (no.status === 400) this.failed(turn, 1);
        else if (no.code === "away" || no.code === "old hub" || [401, 403, 503].includes(no.status ?? 0)) return;
        else this.failed(turn, FAILS);
        if (!this.resting(daemon) && !this.resting(turn)) return;
        continue;
      }
      this.rests.delete(daemon); this.rests.delete(turn);
      this.put(next.daemon, this.of(next.daemon).map((t) => t.turn === next.held.turn ? { ...t, sent: new Date().toISOString() } : t));
    }
  }
  /** done with nothing being sent: what is on its way first, and nothing after it until this is over */
  async quietly<T>(go: () => Promise<T>): Promise<T> {
    this.hushed++;
    try { await this.going; return await go(); } finally { this.hushed--; }
  }
}
