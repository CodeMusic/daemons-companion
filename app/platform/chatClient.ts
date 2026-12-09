// BRAIN: thalamus (relay, gate) -- a written turn routed by ring
// C-795: CHAT from the app -- a written conversation with each daemon out of the game. The hub thinks; when it cannot, the
// minds THE MIND's talk ring allows, in turn, with no hedge (a typed message can wait: ANSWER_MS each):
//   anywhere   the hub, the player's endpoint, this phone
//   home       the hub, the endpoint only if it stays in the house, this phone
//   phone      this phone, and no other mind (its turns are still kept on the hub, the household's one conversation)
// The site has the hub only. NO is an answer: a daemon at home or gone is never answered for by another mind. One turn id
// goes to every mind asked, so if the hub's answer was only late, its is the one kept (chatTurns.ts merged).
// Everything it reaches is given to it (platform/chat.ts), so server/test/chatturns.test.ts runs it.
import { fit, UNFIT, unsaid } from "../../server/src/answersafe";   // C-700
import { LABELS_MOST, lately, merged, sumOf, Turns, type Disk, type Held, type Label, type Turn } from "../state/chatTurns";

export type Chat = { daemon: number; nickname: string; species: number; level: number; out: boolean;
                     last: { said: string; answer: string; at: string } | null };
/** a page of one, oldest first; `oldest`, what chatPage is given as `before` for the page above it */
export type Page = { daemon: number; nickname: string; species: number; out: boolean; turns: Turn[]; more: boolean; oldest: number | null };
/** why there is no answer: home or gone, the daemon; old hub, alone, the hub has no CHAT; refused, it would not; quiet, no
 *  mind answered; away, the hub was not reached and no other mind answered */
export type NoCode = "home" | "gone" | "old hub" | "alone" | "refused" | "quiet" | "away";
export class ChatNo extends Error {
  constructor(readonly code: NoCode, message: string, readonly status?: number) { super(message); }
}
/** something said aloud, from when it was said (mesh.ts meshTalk) */
export type Aloud = {
  turn: string;
  /** the last `n` of the conversation, each cut to `most`, from what is here; null when whose it is is not known */
  lately: (n: number, most: number) => Past | null;
  /** It was answered: true when it is held, or the hub has it. `hub`, the hub's answer; `kept`, the daemon it says it kept it for, null for none */
  keep: (r: { said: string; answer: string; by: string; hub?: boolean; kept?: number | null }) => boolean;
};
export type Self = { daemon: number; short: string; day: string };
type Past = { said: string; answer: string }[];
export type Row = Omit<Turn, "turn"> & { id: number; turn: string | null };
type HubPage = Omit<Page, "turns" | "oldest"> & { turns: Row[] };
type HubSaid = { answer?: string; at?: string; by?: string; id?: string; status?: string; error?: string | null; code?: string };

export type Deps = {
  onPhone: boolean;
  alone: () => boolean;                                              // this phone hosts by itself: no CHAT
  offline: () => boolean;
  read: <T>(path: string) => Promise<T>;                             // a GET, which may be what the phone kept (net.ts api)
  live: <T>(path: string, body?: unknown) => Promise<T>;             // asked now: never queued, never kept (net.ts apiLive)
  keptList?: () => Chat[];
  drop: (which: (path: string) => boolean) => void;                  // what the phone kept of these paths, let go
  ring: () => Promise<"anywhere" | "home" | "phone">;
  lent: () => Promise<string>;
  endpoint: () => Promise<{ name: string; home: boolean } | null>;
  askEndpoint: (self: string, history: Past, said: string) => Promise<string>;
  canThink: () => Promise<{ mind: boolean; why?: string }>;
  askPhone: (self: string, history: Past, said: string) => Promise<string>;
  hubBy: (by: string | undefined) => string;                         // the hub's word for who answered, as a screen says it
  carried: () => Promise<number | null>;                             // the daemon this phone carries, asked now; throws if it cannot be
  carriedKept: () => Promise<number | null | undefined>;             // the same, as last heard; null for none, undefined for not known
  keptPage: (daemon: number) => { turns: Row[] } | null;             // a conversation's newest page, as last read
  selfKept: () => Self | null;
  keepSelf: (s: Self) => void;
  born: (c: Chat) => string;                                         // who it is from its name and species alone
  disk: Disk;
  labels: { load: () => Label[]; write: (l: Label[]) => void };
  forgets?: { load: () => number; write: (n: number) => void };      // deleted() as last heard, kept
  unvoice?: (daemon?: number) => void;                               // the voices kept of its answers let go, or of everyone's
  clear: () => void;                                                 // all of it off this phone: turns, labels and the self
  id: () => string;
  now?: () => Date;
  waitMs?: number; pollMs?: number;
};

export const ANSWER_MS = 45_000;
const SAID_MOST = 2000, LOST_MS = 60_000, SELF_MS = 10 * 60_000;                   // SAID_MOST: the hub's own (damagotchi/chat.ts)
const PHONE_TURNS = 3, PHONE_MOST = 300, ENDPOINT_TURNS = 6, ENDPOINT_MOST = 1000;   // the phone's own model has a small window

/** whatever was thrown, as a screen can read it */
function asNo(e: unknown): ChatNo {
  if (e instanceof ChatNo) return e;
  const x = e as { name?: string; message?: string; code?: string; status?: number };
  if (x.name === "Unreachable") return new ChatNo("away", x.message ?? "");
  const code = (["home", "gone", "old hub"] as const).find((c) => c === x.code);
  if (code) return new ChatNo(code, x.message ?? "", x.status);
  return new ChatNo(x.status === 400 || x.status === 401 || x.status === 403 ? "refused" : "quiet", x.message ?? "", x.status);
}
const DEFINITE: NoCode[] = ["home", "gone", "old hub", "alone", "refused"];
const alone = () => new ChatNo("alone", "CHAT needs the hub: this phone is hosting on its own.");   // DRAFT

type Thought = { answer: string; by: string; at?: string; hub?: boolean };
type Stop = { over: boolean };                                       // its time is up: what it finds is no longer wanted
type Arm = (stop: Stop) => Promise<Thought>;

function within(arm: Arm, ms: number): Promise<Thought> {
  const stop: Stop = { over: false };
  return new Promise((yes, no) => {
    const t = setTimeout(() => { stop.over = true; no(new Error("It took too long to answer.")); }, ms);   // DRAFT
    arm(stop).then(yes, no).finally(() => clearTimeout(t));
  });
}

export function makeChat(o: Deps) {
  const turns = new Turns(o.disk), now = () => (o.now?.() ?? new Date()).toISOString();
  const forgot = new Map<number, number>();                          // how often each was deleted, this run: an answer asked for before is not held after
  const forgets = (d: number) => forgot.get(d) ?? 0;
  // the household this phone is in: what was begun in one it has left asks no more, and is held no more
  let household = 0;
  const askIn = (h: number) => async <T,>(path: string, body?: unknown): Promise<T> => {
    if (h !== household) throw new ChatNo("away", "This phone has left that companion.");   // DRAFT
    return o.live<T>(path, body);
  };
  let labels: Label[] | null = null;
  const labelled = () => (labels ??= o.labels.load());
  const relabel = (l: Label[]) => { labels = l.slice(-LABELS_MOST); o.labels.write(labels); };
  let hubLost = 0;                                                   // when the hub last could not be reached
  let lostHome = false;                                              // not reached at home, and the relay not allowed it (net.ts): the app itself may not be offline
  const lost = (e: unknown) => {
    const no = asNo(e);
    if (no.code === "away") { hubLost = Date.now(); lostHome = !!(e as { homeOnly?: boolean }).homeOnly; }
    return no;
  };

  // ---- what is owed to the hub ----
  const keep = async (daemon: number, t: Held) => {
    try { await o.live("/api/chat/keep", { daemon, turn: t.turn, said: t.said, answer: t.answer, at: t.at }); hubLost = 0; }
    catch (e) { throw lost(e); }
  };
  async function sendTurns(): Promise<void> { if (o.onPhone && !o.alone()) await turns.send(keep); }
  const sendSoon = () => { sendTurns().catch(() => {}); };

  // ---- who it is, for a mind that is not the hub's ----
  const selfOf = (c: Chat, length: "short" | "day") => {
    const k = o.selfKept();
    return k?.daemon === c.daemon ? k[length] : o.born(c);
  };
  // the carried daemon's self, kept for away -- and only if it was the one carried before and after it was read
  let selfRead = 0;
  async function keepSelf() {
    if (Date.now() - selfRead < SELF_MS) return;
    selfRead = Date.now();
    const ask = askIn(household), here = household, d = await o.carried();
    if (d === null) return;
    const read = async (l: string) => (await ask<{ text: string }>(`/api/self?length=${l}`)).text;
    const short = await read("short"), day = await read("day");
    if (short && day && (await o.carried()) === d && here === household) o.keepSelf({ daemon: d, short, day });
  }

  // ---- the list and a page ----
  async function chatsList(): Promise<{ chats: Chat[] } | "old hub" | "alone"> {
    if (o.alone()) return "alone";
    let chats: Chat[];
    try {
      const ask = () => o.read<{ chats: Chat[] } | undefined>("/api/chats");
      chats = ((await ask()) ?? (await ask()))?.chats ?? [];         // none: what was kept was let go as it was read
    } catch (e) {
      const no = asNo(e);
      if (no.code === "old hub") return "old hub";
      throw no;
    }
    if (o.onPhone) { sendSoon(); keepSelf().catch(() => {}); }
    const last = (c: Chat) => {
      const mine = turns.of(c.daemon).at(-1);
      return mine && (!c.last || Date.parse(mine.at) > Date.parse(c.last.at)) ? { said: mine.said, answer: mine.answer, at: mine.at } : c.last;
    };
    return { chats: chats.map((c) => ({ ...c, last: last(c) })).sort((a, b) => (Date.parse(b.last?.at ?? "") || 0) - (Date.parse(a.last?.at ?? "") || 0)) };
  }

  async function chatPage(daemon: number, before?: number): Promise<Page> {
    if (o.alone()) throw alone();
    const path = `/api/chat?daemon=${daemon}${before === undefined ? "" : `&before=${before}`}`, newest = before === undefined;
    const here = household;
    let r: HubPage | undefined;
    try {
      for (let n = 0; n < 2 && !r; n++) {
        const was = forgets(daemon);
        r = await o.read<HubPage | undefined>(path);
        if (here !== household) throw new ChatNo("away", "This phone has left that companion.");   // DRAFT
        if (forgets(daemon) !== was) r = undefined;                  // deleted while it was read: read again
      }
    } catch (e) {
      const no = asNo(e), c = o.keptList?.().find((x) => x.daemon === daemon);
      if (no.code !== "away" || !newest || !c || !turns.of(daemon).length) throw no;
      return { daemon, nickname: c.nickname, species: c.species, out: c.out, turns: merged([], turns.of(daemon).map(shown)), more: false, oldest: null };
    }
    if (!r) throw new ChatNo("quiet", "The conversation could not be read just now.");   // DRAFT
    if (o.onPhone) sendSoon();
    const hub = r.turns.map(({ id, ...t }): Turn => {
      const l = labelled().find((x) => x.turn === t.turn && x.sum === sumOf(t.answer ?? ""));
      return { ...t, turn: t.turn ?? `row:${id}`, ...(l ? { by: l.by } : {}) };
    });
    return { ...r, turns: merged(hub, newest ? turns.of(daemon).map(shown) : []), oldest: r.turns[0]?.id ?? null };
  }
  /** the hub's own answer to a page, whenever it comes (net.ts liveHeard): what it shows, and what it no longer does, let go here */
  function heard(path: string, answer: unknown, asked: string) {
    const m = /^\/api\/chat\?daemon=(\d+)(&before=\d+)?$/.exec(path), rows = (answer as HubPage | null)?.turns;
    if (m || path === "/api/chats") hubLost = 0;
    if (m && Array.isArray(rows)) turns.seen(Number(m[1]), rows.flatMap((t) => t.turn ?? []), m[2] ? undefined : asked);
  }
  const shown = ({ sent: _s, ...t }: Held): Turn => t;

  // ---- the minds ----
  function hubArm(c: Chat, said: string, turn: string): Arm {
    const ask = askIn(household);
    return async (stop) => {
      let r: HubSaid;
      try { r = await ask<HubSaid>("/api/chat/say?async=1", { daemon: c.daemon, text: said, turn }); hubLost = 0; }
      catch (e) { throw lost(e); }
      const job = r.status === "waiting" ? r.id : undefined;
      if (job)
        for (let wait = o.pollMs ?? 400; !r.answer && r.status !== "done"; wait = Math.min(wait + (o.pollMs ?? 200), 1500)) {
          await new Promise((ok) => setTimeout(ok, wait));
          if (stop.over) throw new Error("no longer waited for");
          // a fetch that fails is the answer lost, never a NO to the words (only `say` itself gives those)
          try { r = await ask<HubSaid>(`/api/device/talk/${job}`); } catch (e) {
            const no = asNo(e);
            throw new ChatNo(no.code === "away" ? "away" : "quiet", no.message);
          }
          if (r.status === "failed") throw new ChatNo("quiet", r.error ?? "The hub answered nothing.");   // DRAFT
        }
      if (r.answer) return { answer: r.answer, by: o.hubBy(r.by), at: r.at, hub: true };
      throw asNo({ code: r.code, message: r.error ?? "The hub answered nothing." });                        // DRAFT
    };
  }
  const endpointArm = (c: Chat, name: string, history: Past, said: string): Arm => async () =>
    ({ answer: fit(await o.askEndpoint(selfOf(c, "day"), history, said)), by: name });
  const phoneArm = (c: Chat, history: Past, said: string): Arm => async () => {
    const can = (await o.lent()) === "never" ? { mind: false, why: "THIS PHONE IN THE MESH: NEVER" } : await o.canThink();   // C-360
    if (!can.mind) throw new Error(`This phone cannot think for itself: ${can.why ?? "it needs iOS 26 and Apple Intelligence"}.`);   // DRAFT
    return { answer: fit(await o.askPhone(selfOf(c, "short"), history, said)), by: "this phone" };
  };

  async function armsFor(c: Chat, said: string, history: Turn[], turn: string): Promise<Arm[]> {
    const hub = hubArm(c, said, turn);
    if (!o.onPhone) return [hub];
    const ring = await o.ring(), phone = phoneArm(c, lately(history, turn, PHONE_TURNS, PHONE_MOST), said);
    if (ring === "phone") {
      if (!c.out) throw new ChatNo("home", "It is home, in the game.");   // DRAFT
      return [phone];
    }
    if (!c.out) return [hub];                                        // home when last heard of: only the hub can say it is out again
    const e = await o.endpoint(), others: Arm[] = [];
    if (e && (ring === "anywhere" || e.home)) others.push(endpointArm(c, e.name, lately(history, turn, ENDPOINT_TURNS, ENDPOINT_MOST), said));
    others.push(phone);
    // the hub lost a moment ago and nothing heard of it since: the others first, so each message does not wait out its silence
    return (o.offline() || (lostHome && ring !== "anywhere")) && Date.now() - hubLost < LOST_MS ? [...others, hub] : [hub, ...others];
  }

  async function answered(arms: Arm[], said: string): Promise<Thought> {
    let why: ChatNo | null = null, unfit = false;
    for (const arm of arms) {
      try { return await within(arm, o.waitMs ?? ANSWER_MS); }
      catch (e) {
        if ((e as Error).message === UNFIT) { unfit = true; continue; }
        const no = asNo(e);
        if (e instanceof ChatNo && DEFINITE.includes(no.code)) throw no;
        why ??= no.code === "away" || no.code === "quiet" ? no : new ChatNo("quiet", no.message);
      }
    }
    if (unfit) return { answer: unsaid(said), by: "a written line" };   // DRAFT
    throw why ?? new ChatNo("quiet", "No mind answered.");           // DRAFT
  }

  /** Say it, and the turn as it was answered. `turn`, to try again what failed: the same id, with the same words. Throws ChatNo,
   *  and the words are the caller's to keep. */
  async function sayTo(c: Chat, text: string, history: Turn[], turn: string = o.id()): Promise<{ turn: Turn; by: string }> {
    if (o.alone()) throw alone();
    const said = text.trim().slice(0, SAID_MOST), at = now(), was = forgets(c.daemon), here = household;
    if (!said) throw new ChatNo("refused", "There was nothing to say.");   // DRAFT
    const had = turns.of(c.daemon).find((t) => t.turn === turn);
    if (had) return { turn: shown(had), by: had.by ?? "" };          // answered already
    const r = await answered(await armsFor(c, said, history, turn), said);
    const t = { turn, said, answer: r.answer, at: r.at ?? at, by: r.by };
    if (o.onPhone && forgets(c.daemon) === was && here === household) {
      if (!r.hub) relabel([...labelled(), { turn, daemon: c.daemon, by: r.by, sum: sumOf(r.answer) }]);
      turns.hold(c.daemon, t, r.hub ? now() : undefined);
      if (!r.hub) sendSoon();
    }
    return { turn: t, by: r.by };
  }

  /** Something said aloud to the daemon this phone carries: a turn of its conversation, whichever mind answers. Whose it is is
   *  settled as it is said, never when it is sent; only if it is not known then is the hub asked, and its word taken if it comes in time. */
  async function aloud(): Promise<Aloud> {
    const turn = o.id(), at = now(), here = household, was = new Map(forgot), can = o.onPhone && !o.alone();
    const known = can ? await o.carriedKept().catch(() => undefined) : null;
    let daemon = known ?? null, answered = false;
    if (known === undefined && !o.offline()) o.carried().then((d) => { if (!answered) daemon = d; }, () => {});
    return {
      turn,
      lately: (n, most) => {
        if (daemon === null || here !== household) return null;
        const page = (o.keptPage(daemon)?.turns ?? []).map(({ id, ...t }): Turn => ({ ...t, turn: t.turn ?? `row:${id}` }));
        return lately(merged(page, turns.of(daemon)), turn, n, most);
      },
      keep: (r) => {
        answered = true;
        const said = r.said.trim().slice(0, SAID_MOST), d = r.kept ?? daemon;
        if (!can || o.alone() || here !== household || r.kept === null || d === null || !said || !r.answer.trim() || forgets(d) !== (was.get(d) ?? 0)) return false;
        if (!r.hub) relabel([...labelled(), { turn, daemon: d, by: r.by, sum: sumOf(r.answer) }]);
        turns.hold(d, { turn, said, answer: r.answer, at, by: r.by }, r.kept === undefined ? undefined : now());
        if (r.kept === undefined) sendSoon();
        return true;
      },
    };
  }

  // How many conversations the household ever deleted, as the hub last said. Another number, and one was deleted elsewhere: what
  // this phone has of any the hub has too is let go, and read again. What the hub is owed stays, said for all it knew after.
  let known: number | null = null;
  const deleted = () => (known ??= o.forgets?.load() ?? 0);
  const know = (n: number) => { known = n; o.forgets?.write(n); };
  /** the hub's number; true when it is news */
  function hear(n: unknown): boolean {
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n === deleted()) return false;
    turns.dropSent();
    o.unvoice?.();
    o.drop((p) => /^\/api\/chats?(\?|$)/.test(p));
    know(n);
    return true;
  }

  /** the conversation deleted, on the hub and here; throws ChatNo, having deleted nothing, if the hub cannot be reached */
  async function forget(daemon: number): Promise<void> {
    if (o.alone()) throw alone();
    const ask = askIn(household);
    await turns.quietly(async () => {
      let n: unknown;
      try { n = (await ask<{ forgets?: number } | undefined>("/api/chat/forget", { daemon }))?.forgets; } catch (e) { throw asNo(e); }
      if (n === deleted() + 1) know(n as number); else hear(n);      // this one is no news; another with it is
      forgot.set(daemon, forgets(daemon) + 1);
      turns.drop(daemon);
      o.unvoice?.(daemon);
      relabel(labelled().filter((l) => l.daemon !== daemon));
      o.drop((p) => p === "/api/chats" || p === `/api/chat?daemon=${daemon}` || p.startsWith(`/api/chat?daemon=${daemon}&`));
    });
    sendSoon();                                                      // the others', held back meanwhile
  }

  /** the household left (net.ts pairAgain): nothing of its conversations stays on this phone */
  function leave() {
    household++;
    turns.clear(); labels = []; known = 0; hubLost = 0; selfRead = 0;
    o.clear();
    o.unvoice?.();
    o.drop((p) => /^\/api\/(chats?|devices)(\?|$)/.test(p));       // devices: whom this phone carries there
  }

  return { heard, leave, chatsList, chatPage, sayTo, aloud, forget, hear, deleted, owed: () => turns.owed().map((x) => x.held.turn), sendTurns, newTurn: o.id };
}
