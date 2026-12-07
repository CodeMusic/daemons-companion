// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- THE ENGINE ROOM's ledger of work
// C-319 (the user, 2026-11-10: "a way of visualizing everything that is happening in this mind mesh network, tasks on
// various devices, for various users, for various functions ... both a visualization, and also a way to manage mind
// tasks"): THE MIND's ledger of work -- every piece of thinking the hub does or hears of, as one kind of thing: what it is
// (its kind and a title), for whom (a user) and from where (a device), which mind took it, and how it stands (waiting,
// thinking, done, failed, stopped), with when. The hub keeps the last MOST on its store, so every phone and the site
// see the same mesh; the talks a phone reports (mindlog.ts's traces) and the hub's live talk queue (talkjobs.ts) are
// read in as tasks too, so nothing that thinks is missing. Only titles, names and times -- never what was said.

// "scheduled" is never kept in the ledger: it is a plan's next time (ai/schedule.ts), shown in LATER
// C-400 (the user, 2026-11-18, the Engine Room's goal loop; C-363): every kind of work THE MIND shows, with its colour and
// its name -- the one table THE ENGINE ROOM (from /api/mind/tasks) and the phone (by import) draw from, so a new kind
// cannot be drawn grey: Tasks.open and the hub's ledgered work take a TaskKind, and the compiler refuses one not here.
// Every colour is off the seven steps' spectrum (the week's chakras, data/week.json): a step's colour only ever means a
// step (test/admin.test.ts holds this). Every name DRAFT.
export const TASK_KINDS = {
  talk: { colour: "#c9d1e0", said: "TALK" }, guide: { colour: "#3fc7d6", said: "THE GUIDE" },
  dream: { colour: "#e07aa8", said: "DREAMS" }, whatsnew: { colour: "#d9a74a", said: "WHAT'S NEW" },
  journal: { colour: "#b08d64", said: "JOURNAL" }, meeting: { colour: "#e8dcb5", said: "MEETINGS" },
  voice: { colour: "#d64fbf", said: "VOICES" }, chatter: { colour: "#7d8aa6", said: "CHATTER" },
  persona: { colour: "#2fa39a", said: "PERSONA" }, painting: { colour: "#f2a7a0", said: "THE EASEL" },
  signs: { colour: "#a1887f", said: "SIGNS" }, memory: { colour: "#b9a99a", said: "MEMORY" },
  processing: { colour: "#8fa3bf", said: "PROCESSING" }, song: { colour: "#5fd3b3", said: "SONGS" },
  dialogue: { colour: "#c7a2c9", said: "DIALOGUE" }, mentions: { colour: "#c2b280", said: "MENTIONS" },
  tutor: { colour: "#6fae7f", said: "THE TUTOR" },   // C-433: LEARNING's syllabus, lessons and cards
  research: { colour: "#9a8fc4", said: "RESEARCH" },   // C-454: a study's expert answering
  work: { colour: "#7a7f8a", said: "WORK" },   // C-455: MENTIONS
  hoard: { colour: "#9fb8a0", said: "THE HOARD" },   // C-605: a making's words -- a picture's, a text's voice, a file's answer
  story: { colour: "#e3b778", said: "STORYBOOK" },   // C-633: a story told and painted a page at a time
  signal: { colour: "#5b8def", said: "SIGNALS" },   // C-533, C-518 night 8: a device's signal through THE BRAIN's door (DRAFT)
} as const satisfies Record<string, { colour: string; said: string }>;
export type TaskKind = keyof typeof TASK_KINDS;
export const kindSaid = (k: string) => (TASK_KINDS as Record<string, { colour: string; said: string }>)[k] ?? { colour: TASK_KINDS.work.colour, said: k.toUpperCase() };

export type TaskState = "waiting" | "thinking" | "done" | "failed" | "stopped" | "scheduled";
// C-319 later: each mind a task was given to, in order -- a hand-off when one failed or was slow
export type Hop = { mind: string; at: string; error?: string };
export type Task = {
  id: string; kind: string; title: string;
  user: string; device: string; mind?: string;
  state: TaskState; at: string; started?: string; ended?: string; ms?: number; error?: string;
  can?: { stop?: boolean; retry?: boolean };          // what the ledger lets a phone do with it
  source?: "ledger" | "trace" | "queue" | "schedule"; // where the view found it
  parent?: string;                                    // C-319 later: the task that asked for this one (a tree)
  hops?: Hop[];                                       // C-319 later: the minds it went through
  due?: string; plan?: string;                        // C-319 later: a plan's next time, and which plan
  // C-319 next: how much it was given and gave back, in characters, and what the mind counted in tokens (when it says)
  size?: { in?: number; out?: number }; tokens?: { in?: number; out?: number };
};
export const LIVE: TaskState[] = ["waiting", "thinking"];
export const MOST_TASKS = 240;   // twice what it was, now that talks are kept too
const KEY = "mind.tasks";
type Get = (k: string) => string | null;
type Set_ = (k: string, v: string | null) => void;
const clip = (s: unknown, n = 80) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : undefined);

export class Tasks {
  private n = 0;
  constructor(private get: Get, private set: Set_, private now = () => new Date()) {
    // what was in flight when the hub stopped did not finish: said so, once, at start
    const was = this.all();
    if (was.some((t) => LIVE.includes(t.state)))
      this.keep(was.map((t) => (LIVE.includes(t.state) ? { ...t, state: "failed" as const, error: "the hub restarted", ended: this.now().toISOString() } : t)));
  }
  all(): Task[] {
    try { const t = JSON.parse(this.get(KEY) ?? "[]"); return Array.isArray(t) ? t : []; } catch { return []; }
  }
  private keep(ts: Task[]) {
    // the live are never dropped for room; the oldest settled go first
    const live = ts.filter((t) => LIVE.includes(t.state)), settled = ts.filter((t) => !LIVE.includes(t.state));
    this.set(KEY, JSON.stringify([...live, ...settled].sort((a, b) => b.at.localeCompare(a.at)).slice(0, Math.max(MOST_TASKS, live.length))));
  }
  open(o: { kind: TaskKind; title: string; user?: string; device?: string; mind?: string; state?: TaskState; can?: Task["can"];
            parent?: string; plan?: string }): Task {
    const at = this.now().toISOString();
    const t: Task = { id: `t${Date.now().toString(36)}${(this.n++).toString(36)}`, kind: clip(o.kind, 20) ?? "work",
                      title: clip(o.title) ?? "thinking", user: clip(o.user, 40) ?? "the house", device: clip(o.device, 40) ?? "the hub",
                      ...(o.mind ? { mind: clip(o.mind, 40) } : {}), state: o.state ?? "waiting", at,
                      ...(o.state === "thinking" ? { started: at } : {}), ...(o.can ? { can: o.can } : {}), source: "ledger",
                      ...(o.parent ? { parent: o.parent } : {}), ...(o.plan ? { plan: clip(o.plan, 40) } : {}) };
    this.keep([t, ...this.all()]);
    return t;
  }
  find(id: string) { return this.all().find((t) => t.id === id) ?? null; }
  update(id: string, patch: Partial<Pick<Task, "state" | "mind" | "error" | "title" | "size" | "tokens">>): Task | null {
    let out: Task | null = null;
    const nowIso = this.now().toISOString();
    this.keep(this.all().map((t) => {
      if (t.id !== id) return t;
      if (!LIVE.includes(t.state) && patch.state) return (out = t);          // settled is settled: a late answer changes nothing
      const n: Task = { ...t, ...patch };
      if (patch.size) n.size = { ...t.size, ...patch.size };
      if (patch.tokens) n.tokens = { in: (t.tokens?.in ?? 0) + (patch.tokens.in ?? 0) || undefined,   // a write asked twice counts both
                                     out: (t.tokens?.out ?? 0) + (patch.tokens.out ?? 0) || undefined };
      if (patch.state === "thinking" && (!t.started || t.state === "waiting")) n.started = nowIso;
      if (patch.state && !LIVE.includes(patch.state)) {
        n.ended = nowIso;
        n.ms = Date.parse(nowIso) - Date.parse(t.started ?? t.at);
        if (n.can) n.can = { retry: n.can.retry && patch.state !== "done" };
      }
      return (out = n);
    }));
    return out;
  }
  // C-319 later: a mind given the task (it becomes the task's mind), and the last one's failure when it passed it on
  hop(id: string, mind: string) {
    const t = this.find(id);
    if (!t || !LIVE.includes(t.state)) return;
    const hops = [...(t.hops ?? []), { mind: clip(mind, 40) ?? "a mind", at: this.now().toISOString() }].slice(-6);
    this.keep(this.all().map((x) => (x.id === id ? { ...x, mind: hops[hops.length - 1].mind, hops } : x)));
  }
  // C-402: the mind just tried is known now by its own name (the house's modules are tried as one, then one of them takes
  // it) -- the same mind, so its hop is renamed, not a hand-off added
  named(id: string, mind: string) {
    const t = this.find(id), name = clip(mind, 40);
    if (!t || !LIVE.includes(t.state) || !name) return;
    const last = t.hops?.[t.hops.length - 1];
    const hops = last && !last.error ? [...t.hops!.slice(0, -1), { ...last, mind: name }] : [...(t.hops ?? []), { mind: name, at: this.now().toISOString() }];
    this.keep(this.all().map((x) => (x.id === id ? { ...x, mind: name, hops } : x)));
  }
  fell(id: string, error: string) {
    const t = this.find(id);
    if (!t?.hops?.length) return;
    const hops = t.hops.map((h, i) => (i === t.hops!.length - 1 ? { ...h, error: clip(error, 80) ?? "failed" } : h));
    this.keep(this.all().map((x) => (x.id === id ? { ...x, hops } : x)));
  }
  forget(id: string): boolean {
    const was = this.all();
    const left = was.filter((t) => t.id !== id || LIVE.includes(t.state));   // the live are stopped, not forgotten
    if (left.length === was.length) return false;
    this.keep(left);
    return true;
  }
  // the settled cleared, for one user or all
  clear(user?: string) { this.keep(this.all().filter((t) => LIVE.includes(t.state) || (user !== undefined && t.user !== user))); }
}

// C-319: a thought nobody else reports -- a watch's command, a talk n8n answered, two daemons' lines, a text's answer --
// kept as a task while it runs and as it ended. Its mind is read from the answer's provider ("tiiny:...", "endpoint:...").
export const mindOfProvider = (p: unknown): string | undefined => {
  const s = typeof p === "string" ? p.trim() : "";
  return !s || s === "command" || s === "command:rules" ? undefined : s.startsWith("command:") ? mindOfProvider(s.slice(8))
    : s.startsWith("tiiny") ? "the Tiiny" : s.startsWith("endpoint:") ? s.slice(9) : s.startsWith("module") || s === "the house" ? "the house's module" : s;
};
export async function seen<T>(tasks: Tasks, o: { kind: TaskKind; title: string; device?: string }, run: () => Promise<T>,
                              how: (r: T) => { by?: unknown; error?: unknown } = () => ({})): Promise<T> {
  const t = tasks.open({ ...o, state: "thinking" });
  try {
    const r = await run(), h = r === null || r === undefined || r === "" ? { error: "no words came" } : how(r), mind = mindOfProvider(h.by);   // DRAFT
    tasks.update(t.id, { ...(mind ? { mind } : {}), ...(h.error ? { state: "failed", error: String(h.error).slice(0, 120) } : { state: "done" }) });
    return r;
  } catch (e) { tasks.update(t.id, { state: "failed", error: ((e as Error)?.message ?? String(e)).slice(0, 120) }); throw e; }
}

// A talk a phone reported (mindlog.ts), as a settled task
type TraceLike = { at: string; kind: string; ring: string; from: string; user?: string; device?: string; thought?: string;
                   ms: { hear?: number; think?: number; voice?: number }; covered?: boolean; failed?: string[] };
export function traceTask(t: TraceLike): Task {
  const ms = (t.ms.hear ?? 0) + (t.ms.think ?? 0) + (t.ms.voice ?? 0);
  const ok = !!t.thought;
  // C-319 later: the phone's hedge made visible -- the minds that failed or were too slow, then the one that answered
  const began = new Date(Date.parse(t.at) - ms).toISOString();
  // C-402: a phone says "this phone" of its own model; on the hub's page that is that phone's own mind, named for it
  const device = t.device ?? t.from;
  const mindOf = (m: string) => (m === "this phone" ? `${device}'s own` : m);   // DRAFT
  const hops: Hop[] = [...(t.failed ?? []).map((m) => ({ mind: mindOf(m), at: began, error: t.covered ? "too slow; covered" : "failed" })),
                       ...(t.thought ? [{ mind: mindOf(t.thought), at: began }] : [])];
  return { ...(hops.length > 1 ? { hops } : {}), id: `trace-${t.at}`, kind: t.kind, title: t.kind === "guide" ? "asked THE GUIDE" : "talked with a daemon",   // DRAFT
           user: t.user ?? "the house", device, ...(t.thought ? { mind: mindOf(t.thought) } : {}),
           state: ok ? "done" : "failed", at: new Date(Date.parse(t.at) - ms).toISOString(), ended: t.at, ms,
           ...(ok ? {} : { error: t.failed?.join(", ") || "no mind answered" }), source: "trace" };
}
// A talk in the hub's queue (talkjobs.ts), live or just settled
export type QueuedJob = { id: string; who: string; status: "waiting" | "thinking" | "done" | "failed"; at: number; ended?: number; error?: string;
                          priority?: number; what?: string };
// what a queued job is, by its priority (talkjobs.ts PRIORITY) when it was not named -- DRAFT
const QUEUED = [["talk", "a talk, someone waiting"], ["voice", "a voice made"], ["chatter", "a daemon's chatter"]] as const;
export const queuedAs = (priority: number) => { const [kind, title] = QUEUED[priority] ?? QUEUED[0]; return { kind, title }; };
export function queuedTask(j: QueuedJob): Task {
  const [kind, title] = QUEUED[j.priority ?? 0] ?? QUEUED[0];
  return { id: `queue-${j.id}`, kind, title: j.what || title, user: "the house", device: j.who || "a device",   // DRAFT
           state: j.status, at: new Date(j.at).toISOString(), ...(j.ended ? { ended: new Date(j.ended).toISOString(), ms: j.ended - j.at } : {}),
           ...(j.error ? { error: j.error } : {}), source: "queue" };
}

// Everything as one list, newest first; `user` keeps only that user's (and "the house"'s shared work stays out of a
// user's own view); `since` keeps only what began after it
export function tasksView(ledger: Task[], traces: TraceLike[], queue: QueuedJob[], o: { user?: string; since?: string } = {}): Task[] {
  const all = [...ledger, ...traces.map(traceTask), ...queue.map(queuedTask)];
  return all.filter((t) => (o.user === undefined || t.user === o.user) && (o.since === undefined || t.at >= o.since))
            .sort((a, b) => Number(LIVE.includes(b.state)) - Number(LIVE.includes(a.state)) || b.at.localeCompare(a.at));
}
export const usersOf = (ts: Task[]) => [...new Set(ts.map((t) => t.user))].sort();
