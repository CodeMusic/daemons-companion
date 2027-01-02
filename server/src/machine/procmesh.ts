// BRAIN: thalamus (relay) -- thoughts routed by score to the best node; its ffmpeg half is load balancing
// The hub's only (it runs ffmpeg and keeps files): never imported by core.ts or routes.ts.
// C-360 (the user, 2026-11-14: "a generalized way for any request to get the best routing for that time (e.g. if the
// most powerful machine is busy with tasks, it would be routed to the next most) ... think of it as a mind/processor
// mesh network where we draw from where there is more available potential ... not just cognitive llm tasks, but also
// general processing operations. most reliable with most potential at the time of the request first"; by multiple
// choice: the hub, roverbyteseer and THE HANDS' Mac first, phones next; "Reliable + free, hedged"):
//
// THE MESH for processing. A NODE is anything that can take work: the hub itself, and every worker that dials in
// (mesh_worker_main.ts -- roverbyteseer, the Mac; phones next), each saying what it can do (its CAPS), how much it can do
// (its POWER: cores x a quick measured speed) and how busy it is now (its LOAD and the jobs it holds). A JOB names what it
// needs; the router asks every node fresh enough to trust and gives the job to the one with the most potential free:
//
//     score = power x reliability x free       free = (1 - load) / (1 + jobs it holds now)
//     reliability = (done + 1) / (done + failed + 2), over its last twenty
//
// HEDGED: a worker that has not taken its job in a few seconds, or has not finished by twice the time the job should
// take there, is passed over -- the job is given to the next best too, and the first to finish wins (the other's
// copy is thrown away). The hub is always a node, the last resort: a job never waits on a worker that has gone.
//
// Jobs today: ffmpeg runs (C-334's conversions, C-358's exports). Its arguments name files only as @in:<name> and
// @out:<name>; a worker fetches each input from the hub and sends each output back, and runs only ffmpeg.
// Every job is a task in THE MIND AT WORK (C-319), its node the mind it ran on, each hand-off a hop. Every word DRAFT.
//
// C-541: BUILDS -- one commit of one recipe for one board (today the Pi program, "pizero"), which the hub cannot run
// itself. A build waits for a node whose caps name its recipe ("build:pizero" -- a DAEMONS Server host that lends its
// container runtime) and is taken by the first able node that asks; its outputs come back as any job's do. A node that
// fails it, or goes quiet past BUILD_MOST_MS, hands it back for another able node; with none left, it fails.
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { cpus, loadavg } from "node:os";
import { existsSync, renameSync, rmSync } from "node:fs";
import { FOUND_FFMPEG } from "./voice.js";
import { cleanMedia, type Media } from "../daevo/playtickets.js";   // C-874
// C-596: what a node is, when it is fresh, how reliable and how free -- kept once, with THE HOARD's (shared/nodes.ts)
import { FRESH_MS, HISTORY, Nodes, freeOf, marked, reliability, scoreOf, type NetNode } from "../shared/nodes.js";

export { FRESH_MS, HISTORY, reliability };
export type Caps = string[];
export type MeshNode = NetNode & { cores: number; speed: number; load: number;
                                   media: Media | null;   // C-874: where it serves its films, as it last said
                                   far?: boolean;      // C-795: last heard from out of the house (the relay, the public door)
                                   reads?: number };   // C-543: how long a writing its model can be given, in characters, where it says
export type ProcJob = {
  id: string; kind: "ffmpeg" | "build" | "faces"; title: string; args: string[];      // a build's args: [recipe, commit, board]; a faces job has none
  inputs: Record<string, string>; outputs: Record<string, string>;     // name -> the hub's own path
  expectMs: number;                                                   // how long it should take on a node of power 1
  asked: number; given: { node: string; at: number; taken?: number; ended?: boolean }[]; state: "waiting" | "running" | "done" | "failed";
  winner?: string; error?: string;
  not?: string[];                                                     // C-561: nodes never given it (a check's first builder)
};
export type Ledger = { open(title: string, mind: string): string; hop(task: string, mind: string): void;
                       end(task: string, ok: boolean, error?: string): void };

export const TAKE_MS = 8_000;
export const BUILD_MOST_MS = 45 * 60_000, BUILD_TRIES = 3;
export const RECIPES = ["pizero"];                                     // the recipes a build may name (C-541)
// C-577: FACES -- a picture's faces read by a face model. Like a build it is work the hub cannot do: it waits for a node
// whose caps say "faces" (it found a reader: mesh_worker_main.ts, MESH_FACES_PY), is taken by the first able one that
// asks, and a node that fails it hands it to another. The hub names nothing to run: a node runs its own reader
// (server/tools/faces_read.py) on the job's pictures and sends back one file, what it read (hoard/faces.ts reads it).
export const FACES_PICTURES_MOST = 16, FACES_MOST_MS = 10 * 60_000;
/** what a node of THE MESH (mesh_worker_main.ts) runs: only what its caps say -- an ffmpeg job that names only the job's
 *  own files, or a faces job, which names nothing at all. A build is the standalone server's */
export const nodeRuns = (j: Pick<ProcJob, "kind" | "args">, caps: string[]) =>
  j.kind === "ffmpeg" ? caps.includes("ffmpeg") && safeArgs(j.args) : j.kind === "faces" ? caps.includes("faces") && j.args.length === 0 : false;
/** the cap a node must have to take a job the hub cannot run itself; null for work the router gives out (ffmpeg) */
const capOf = (j: Pick<ProcJob, "kind" | "args">) => (j.kind === "build" ? `build:${j.args[0]}` : j.kind === "faces" ? "faces" : null);
const SAFE_ARG = (a: string) => !/^[/~]/.test(a) && !a.includes("../") && !a.includes("://") && !/^file:/i.test(a);
export const safeArgs = (args: string[]) => args.every((a) => /^@(in|out):[a-z0-9._-]{1,40}$/i.test(a) || SAFE_ARG(a));

// a node's potential free now, and the score the router ranks by
export const power = (n: MeshNode) => Math.max(0.1, n.cores * n.speed);
export const free = (n: MeshNode) => freeOf(n.load, n.holds);
export const score = (n: MeshNode) => scoreOf(power(n), n, free(n));

// how fast this machine is, by a fixed piece of work (a node's speed is this, measured where it runs): ~1 on a
// small ARM board, more on a laptop
export function measureSpeed(): number {
  const t = performance.now();
  let h = Buffer.alloc(64);
  for (let i = 0; i < 40_000; i++) h = createHash("sha256").update(h).digest();
  const ms = performance.now() - t;
  return Math.round((250 / Math.max(1, ms)) * 100) / 100;            // the hub (a CoreMP135) measures about 1
}
// a node's speed is what it can do at best -- how busy it is now is its load, counted apart -- so one reading taken
// while the machine was busy must not stand for the day (THE HANDS' Mac measured 7.4, 2.2 and 0.49 on three starts,
// 2026-11-14): measured again from time to time, and the best of the last few kept
export const SPEED_READINGS = 6, SPEED_EVERY_MS = 10 * 60_000;
export function keepSpeed(readings: number[], fresh: number): { readings: number[]; speed: number } {
  const r = [...readings, fresh].filter((x) => Number.isFinite(x) && x > 0).slice(-SPEED_READINGS);
  return { readings: r, speed: r.length ? Math.max(...r) : 0.1 };
}

// put a job's files where they are on this machine, and run ffmpeg there, gently
export function argvFor(args: string[], files: Record<string, string>): string[] {
  return args.map((a) => { const m = /^@(in|out):(.+)$/.exec(a); return m ? files[`${m[1]}:${m[2]}`] ?? a : a; });
}
export const runFfmpeg = (argv: string[]) => new Promise<void>((done, fail) =>
  execFile("nice", ["-n", "15", FOUND_FFMPEG ?? "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...argv], { timeout: 60 * 60000 },
           (e, _o, err) => (e ? fail(new Error(String(err || e.message).slice(-200))) : done())));

// C-360, thought: a write asked of one phone that lends its on-device model (its node's caps include "think") -- given to
// that node alone; not taken in TAKE_MS, or not answered in THINK_MOST_MS, it fails and the house asks its next mind
export type ThinkJob = { id: string; node: string; title: string; system: string; user: string; most: number; at: number; ms: number; taken?: number;
                         home?: boolean;                                   // C-795: it may not leave the house
                         ok: (text: string) => void; no: (e: Error, handedBack?: boolean) => void };
export const THINK_MOST_MS = 120_000;
// C-543: the night's work -- memory and dreams written by a computer that lends MEMORY (its caps include "night"), given
// longer, for nobody is waiting
export const NIGHT_MOST_MS = 8 * 60_000, READS_MOST = 60_000;

export class ProcMesh {
  nodes: Nodes<MeshNode>;
  jobs = new Map<string, ProcJob>();
  thoughts = new Map<string, ThinkJob>();
  private waiters = new Map<string, { done: () => void; fail: (e: Error) => void; task?: string }>();
  private self: MeshNode;
  private localRunning = 0;
  constructor(private ledger: Ledger | null = null, opts: { speed?: number; name?: string; now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
    this.nodes = new Nodes<MeshNode>({ now: () => this.now() });
    this.self = { id: "hub", name: opts.name ?? "the hub", caps: ["ffmpeg"], cores: cpus().length, speed: opts.speed ?? measureSpeed(),
                  load: 0, seen: this.now(), holds: 0, history: [], here: true, media: null };
    this.nodes.set("hub", this.self);
  }
  private now: () => number;

  // a worker says it is here (each time it asks for work)
  heard(n: { id: string; name?: string; caps?: unknown; cores?: unknown; speed?: unknown; load?: unknown; holds?: unknown; reads?: unknown; media?: unknown }, far = false): MeshNode {
    return this.nodes.hear(n, (was) => ({
      cores: Math.max(1, Math.min(128, Number(n.cores) || was?.cores || 1)), speed: Math.max(0.05, Math.min(100, Number(n.speed) || was?.speed || 1)),
      load: Math.max(0, Math.min(4, Number(n.load) || 0)), media: cleanMedia(n.media), ...(far ? { far } : {}),
      ...(Number(n.reads) > 0 ? { reads: Math.min(READS_MOST, Math.floor(Number(n.reads))) } : {}) }));
  }
  // the nodes as THE MIND AT WORK shows them: fresh or not, their potential and their score now
  view() {
    this.self.load = Math.min(1, loadavg()[0] / this.self.cores); this.self.holds = this.localRunning; this.self.seen = this.now();
    return [...this.nodes.values()].map((n) => ({ id: n.id, name: n.name, caps: n.caps, cores: n.cores, speed: n.speed, load: n.load,
      holds: n.holds, fresh: this.nodes.fresh(n), power: Math.round(power(n) * 10) / 10,
      reliability: Math.round(reliability(n) * 100) / 100, score: Math.round(score(n) * 100) / 100 }));
  }
  // the best node for a job now, other than those it was given to already
  best(cap: string, not: string[] = []): MeshNode {
    this.view();
    return this.nodes.ranked(score, (n) => n.caps.includes(cap) && !not.includes(n.id))[0] ?? this.self;
  }

  // ---- asking: the job is given to the best node; the promise ends when its outputs are on the hub ----
  ffmpeg(args: string[], inputs: Record<string, string>, outputs: Record<string, string>, o: { title: string; expectMs?: number }): Promise<void> {
    if (!safeArgs(args)) return Promise.reject(new Error("the job names a file outside @in/@out"));
    const job: ProcJob = { id: randomBytes(12).toString("hex"), kind: "ffmpeg", title: o.title, args, inputs, outputs,
                           expectMs: o.expectMs ?? 60_000, asked: this.now(), given: [], state: "waiting" };
    this.jobs.set(job.id, job);
    return new Promise<void>((done, fail) => {
      const task = this.ledger?.open(o.title, "");
      this.waiters.set(job.id, { done, fail, task });
      this.give(job);
    });
  }
  private give(job: ProcJob) {
    const n = this.best("ffmpeg", job.given.map((g) => g.node));
    job.given.push({ node: n.id, at: this.now() });
    const w = this.waiters.get(job.id);
    if (w?.task) this.ledger?.hop(w.task, n.name);
    if (n.here) { this.runHere(job); return; }
    n.holds++;
    // hedged: not taken soon, or not done by twice what it should take there -- the next best too
    const id = job.id, node = n.id;
    setTimeout(() => { const j = this.jobs.get(id); const g = j?.given.find((x) => x.node === node);
                       if (j && j.state !== "done" && j.state !== "failed" && g && !g.taken) this.passOver(j, node, "did not take it"); }, TAKE_MS).unref?.();
    const limit = Math.max(30_000, (2 * job.expectMs) / power(n));
    setTimeout(() => { const j = this.jobs.get(id); const g = j?.given.find((x) => x.node === node);
                       if (j && j.state !== "done" && j.state !== "failed" && g && !g.ended) this.passOver(j, node, "too slow"); },
               limit + TAKE_MS).unref?.();
  }
  private passOver(job: ProcJob, node: string, why: string) {
    const n = this.nodes.get(node);
    if (n) { n.history = marked(n.history, false); n.holds = Math.max(0, n.holds - 1); }
    if (job.given.some((g) => this.nodes.get(g.node)?.here)) return;    // the hub has it already: it finishes it
    this.give(job);
    void why;
  }
  private async runHere(job: ProcJob) {
    this.localRunning++;
    job.state = "running";
    const outs = Object.fromEntries(Object.entries(job.outputs).map(([k, p]) => [`out:${k}`, `${p}.hub`]));
    const ins = Object.fromEntries(Object.entries(job.inputs).map(([k, p]) => [`in:${k}`, p]));
    try { await runFfmpeg(argvFor(job.args, { ...ins, ...outs })); this.finish(job, "hub", true); }
    catch (e) { this.finish(job, "hub", false, (e as Error).message); }
    finally { this.localRunning--; for (const p of Object.values(outs)) rmSync(p, { force: true }); }
  }

  // ---- thought: the phones that lend, each one a mind the house can ask ----
  thinkers(): { id: string; name: string; reads?: number; far?: boolean }[] { return this.lending("think"); }
  /** C-543: the computers that lend MEMORY, whether or not they also lend their thinking by day */
  nighters(): { id: string; name: string; reads?: number; far?: boolean }[] { return this.lending("night"); }
  private lending(cap: string) {
    return [...this.nodes.values()].filter((n) => !n.here && this.nodes.fresh(n) && n.caps.includes(cap))
      .map((n) => ({ id: n.id, name: n.name, ...(n.reads ? { reads: n.reads } : {}), ...(n.far ? { far: true } : {}) }));
  }
  thinkOn(nodeId: string, system: string, user: string, most: number, title: string, signal?: AbortSignal, ms = THINK_MOST_MS, home = false): Promise<string> {
    return new Promise<string>((ok, no) => {
      const id = randomBytes(12).toString("hex");
      const n = this.nodes.get(nodeId);
      const end = (f: () => void) => { if (!this.thoughts.has(id)) return; this.thoughts.delete(id); if (n) n.holds = Math.max(0, n.holds - 1); f(); };
      const job: ThinkJob = { id, node: nodeId, title, system, user, most, at: this.now(), ms, home,
                              ok: (t) => end(() => { if (n) n.history = marked(n.history, true); ok(t); }),
                              no: (e, handedBack) => end(() => { if (n && !handedBack) n.history = marked(n.history, false); no(e); }) };
      this.thoughts.set(id, job);
      if (n) n.holds++;
      setTimeout(() => { const j = this.thoughts.get(id); if (j && !j.taken) j.no(new Error(`${n?.name ?? "the phone"} did not take it`)); }, TAKE_MS).unref?.();   // DRAFT
      setTimeout(() => this.thoughts.get(id)?.no(new Error(`${n?.name ?? "the phone"} took too long`)), ms).unref?.();   // DRAFT
      signal?.addEventListener("abort", () => this.thoughts.get(id)?.no(new Error("stopped")), { once: true });
    });
  }
  takeThought(nodeId: string): ThinkJob | null {
    const j = [...this.thoughts.values()].find((x) => x.node === nodeId && !x.taken && !(x.home && this.nodes.get(nodeId)?.far));
    if (j) j.taken = this.now();
    return j ?? null;
  }
  thought(id: string, nodeId: string, ok: boolean, text?: string, error?: string, handedBack = false): boolean {
    const j = this.thoughts.get(id);
    if (!j || j.node !== nodeId) return false;
    if (ok && text?.trim()) j.ok(text); else j.no(new Error(error || "no words came"), handedBack);   // DRAFT
    return true;
  }

  // C-541: a build, asked of whichever able node comes first; resolves with the node that built it
  build(recipe: string, commit: string, board: string, outputs: Record<string, string>, o: { title: string; expectMs?: number; not?: string[] }): Promise<string> {
    if (!RECIPES.includes(recipe) || !/^[0-9a-f]{40}$/.test(commit) || !/^[a-z0-9-]{1,40}$/.test(board))
      return Promise.reject(new Error("not a build this hub asks for"));
    const job: ProcJob = { id: randomBytes(12).toString("hex"), kind: "build", title: o.title, args: [recipe, commit, board], inputs: {}, outputs,
                           expectMs: o.expectMs ?? 15 * 60_000, asked: this.now(), given: [], state: "waiting", not: o.not ?? [] };
    this.jobs.set(job.id, job);
    return new Promise<void>((done, fail) => {
      const task = this.ledger?.open(o.title, "");
      this.waiters.set(job.id, { done, fail, task });
    }).then(() => job.winner ?? "");
  }
  // C-577: the faces in some pictures, asked of whichever node with a face reader comes first; resolves with that node.
  // `pictures` are named plainly (a name the worker makes a file of) and are the hub's own paths; `output` is where what
  // the reader said is written
  faces(pictures: Record<string, string>, output: string, o: { title: string; expectMs?: number }): Promise<string> {
    const names = Object.keys(pictures);
    if (!names.length || names.length > FACES_PICTURES_MOST || names.some((n) => !/^[a-z0-9]{1,40}$/.test(n)))
      return Promise.reject(new Error(`a faces job takes 1 to ${FACES_PICTURES_MOST} pictures, plainly named`));
    const job: ProcJob = { id: randomBytes(12).toString("hex"), kind: "faces", title: o.title, args: [], inputs: pictures, outputs: { faces: output },
                           expectMs: o.expectMs ?? 30_000 + names.length * 10_000, asked: this.now(), given: [], state: "waiting" };
    this.jobs.set(job.id, job);
    return new Promise<void>((done, fail) => {
      const task = this.ledger?.open(o.title, "");
      this.waiters.set(job.id, { done, fail, task });
    }).then(() => job.winner ?? "");
  }
  /** is a node that can do this here now (not the hub itself) */
  able(cap: string): boolean {
    return [...this.nodes.values()].some((n) => !n.here && this.nodes.fresh(n) && n.caps.includes(cap));
  }
  // a build no node has taken by a deadline is given up (a running one is left to finish)
  drop(jobId: string, why: string): boolean {
    const j = this.jobs.get(jobId);
    if (!j || !capOf(j) || j.state !== "waiting") return false;
    j.state = "failed"; j.error = why;
    const w = this.waiters.get(j.id);
    if (w?.task) this.ledger?.end(w.task, false, why);
    w?.fail(new Error(why));
    this.waiters.delete(j.id);
    setTimeout(() => this.jobs.delete(j.id), 60_000).unref?.();
    return true;
  }
  // the able nodes for a build that have not tried it yet
  private ableToBuild(j: ProcJob, not: string[]) {
    return [...this.nodes.values()].filter((n) => !n.here && this.nodes.fresh(n) && n.caps.includes(capOf(j) ?? "") && !not.includes(n.id) &&
                                                   !(j.not ?? []).includes(n.id));
  }
  private takeBuild(nodeId: string): ProcJob | null {
    const n = this.nodes.get(nodeId);
    if (!n || n.here) return null;
    const j = [...this.jobs.values()].filter((x) => x.state === "waiting" && !!capOf(x) && n.caps.includes(capOf(x)!) &&
                                                   !x.given.some((g) => g.node === nodeId) &&
                                                   !(x.not ?? []).includes(nodeId)).sort((a, b) => a.asked - b.asked)[0];
    if (!j) return null;
    const at = this.now();
    j.given.push({ node: nodeId, at, taken: at }); j.state = "running"; n.holds++;
    const w = this.waiters.get(j.id);
    if (w?.task) this.ledger?.hop(w.task, n.name);
    setTimeout(() => { const g = j.given[j.given.length - 1];
                       if (j.state === "running" && g?.node === nodeId && g.at === at) { n.holds = Math.max(0, n.holds - 1); this.finish(j, nodeId, false, "it went quiet"); } },
               j.kind === "faces" ? FACES_MOST_MS : BUILD_MOST_MS).unref?.();
    return j;
  }

  // ---- a worker's side ----
  take(nodeId: string): ProcJob | null {
    const job = [...this.jobs.values()].find((j) => (j.state === "waiting" || j.state === "running") &&
                                                   j.given.some((g) => g.node === nodeId && !g.taken));
    if (!job) return this.takeBuild(nodeId);
    job.given.find((g) => g.node === nodeId)!.taken = this.now();
    job.state = "running";
    return job;
  }
  inputFile(jobId: string, name: string): string | null {
    const p = this.jobs.get(jobId)?.inputs[name];
    return p && existsSync(p) ? p : null;
  }
  // where a worker's output is written while it is sent (the job's own path, marked as that node's)
  outputPart(jobId: string, nodeId: string, name: string): string | null {
    const j = this.jobs.get(jobId);
    const p = j?.outputs[name];
    return p && j.given.some((g) => g.node === nodeId) && j.state !== "done" ? `${p}.${nodeId.replace(/[^A-Za-z0-9_-]/g, "")}` : null;
  }
  // C-627: a node whose owner is busy offers what it holds -- is another node accepting work that could take it over?
  // (a node asks only while it accepts, so a fresh one is accepting). Never the hub alone, and not past half the time the
  // job should take there (DRAFT): it starts again elsewhere, so finishing is then sooner. A thought is its node's own.
  couldMove(jobId: string, nodeId: string): boolean {
    const j = this.jobs.get(jobId), n = this.nodes.get(nodeId), g = j?.given.find((x) => x.node === nodeId && x.taken && !x.ended);
    if (!j || !n || !g || j.state !== "running") return false;
    if (this.now() - g.taken! > j.expectMs / (capOf(j) ? 1 : power(n)) / 2) return false;
    const tried = j.given.map((x) => x.node);
    if (capOf(j)) return tried.length < BUILD_TRIES && this.ableToBuild(j, tried).length > 0;
    return !this.best("ffmpeg", tried).here;
  }
  // handedBack (C-627): the node's owner needed the machine back, so it gave the job up to run elsewhere -- not a
  // failure, so its reliability is kept; the job goes on as a failed one would (another able node, the hub last)
  done(jobId: string, nodeId: string, ok: boolean, error?: string, handedBack = false) {
    const j = this.jobs.get(jobId);
    if (!j || !j.given.some((g) => g.node === nodeId)) return false;
    for (const g of j.given) if (g.node === nodeId) g.ended = true;
    const n = this.nodes.get(nodeId);
    if (n && !n.here) n.holds = Math.max(0, n.holds - 1);
    this.finish(j, nodeId, ok, error, handedBack);
    return true;
  }
  private finish(j: ProcJob, nodeId: string, ok: boolean, error?: string, handedBack = false) {
    const n = this.nodes.get(nodeId);
    const part = (p: string) => `${p}.${nodeId.replace(/[^A-Za-z0-9_-]/g, "")}`;
    if (j.state === "done") { for (const p of Object.values(j.outputs)) rmSync(part(p), { force: true }); return; }   // another won
    if (n && !(handedBack && !ok)) n.history = marked(n.history, ok);
    if (ok && Object.values(j.outputs).every((p) => existsSync(part(p)))) {
      for (const p of Object.values(j.outputs)) renameSync(part(p), p);
      j.state = "done"; j.winner = nodeId;
      const w = this.waiters.get(j.id);
      if (w?.task) this.ledger?.end(w.task, true);
      w?.done();
      this.waiters.delete(j.id);
      setTimeout(() => this.jobs.delete(j.id), 60_000).unref?.();
      return;
    }
    for (const p of Object.values(j.outputs)) rmSync(part(p), { force: true });
    // C-541: a build goes back to wait for another able node; with none, or after BUILD_TRIES, it fails
    if (capOf(j)) {       // C-577: and so does a faces job, for another node with a reader
      if (j.given.length < BUILD_TRIES && this.ableToBuild(j, j.given.map((g) => g.node)).length) { j.state = "waiting"; return; }
      j.state = "failed"; j.error = error ?? (j.kind === "faces" ? "its faces could not be read" : "it could not be built");
      const w = this.waiters.get(j.id);
      if (w?.task) this.ledger?.end(w.task, false, j.error);
      w?.fail(new Error(j.error));
      this.waiters.delete(j.id);
      setTimeout(() => this.jobs.delete(j.id), 60_000).unref?.();
      return;
    }
    // this node failed it: someone else, unless every able node has tried (the hub last of all)
    if (j.given.some((g) => this.nodes.get(g.node)?.here) && nodeId !== "hub" && j.state !== "failed") return;   // the hub is on it
    const tried = j.given.map((g) => g.node), next = this.best("ffmpeg", tried);
    if (!tried.includes(next.id)) { this.give(j); return; }
    j.state = "failed"; j.error = error ?? "it could not be done";
    const w = this.waiters.get(j.id);
    if (w?.task) this.ledger?.end(w.task, false, j.error);
    w?.fail(new Error(j.error));
    this.waiters.delete(j.id);
    setTimeout(() => this.jobs.delete(j.id), 60_000).unref?.();
  }
}
