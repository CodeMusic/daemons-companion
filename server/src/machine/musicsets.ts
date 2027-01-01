// BRAIN: brainstem (sleep) -- which of the Tiiny's models are loaded by day and by night, and when they change over
// C-843 (the user, 2026-12-26; docs/superpowers/specs/2026-12-26-day-night-models-design.md): THE THREE SONG METHODS.
// SPROUTED BY SUNLIGHT is made by the day set (ACE-Step), GROWN THROUGH TWILIGHT by the night set (SongGeneration in
// ACE-Step's place), SUNG INTO BEING by what both share (the voice). A song with none chosen takes the hour's own. Each
// set has its lane, one song at a time, worked only while that set is loaded; night work waiting in the night window
// brings the night set in, and it goes back when that work is done or the window ends.
import type { TiinyAt } from "./tiiny.js";
import { deviceModels, gateOf, loadModel, type DeviceModel } from "./tiinykeep.js";

export const ACE = "ACE-Step/AceStep-XL-Turbo";
export const SONGGEN = "tencent/SongGeneration-v2-large";

export type Method = "sunlight" | "twilight" | "sung";
export type SetName = "day" | "night";
export const METHODS: Method[] = ["sunlight", "twilight", "sung"];

// minutes after midnight
export type Window = { from: number; until: number };
const minutesOf = (raw: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((raw ?? "").trim());
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
};
export const windowOf = (from: string | null | undefined, until: string | null | undefined): Window =>
  ({ from: minutesOf(from) ?? 60, until: minutesOf(until) ?? 360 });

export function inNight(now: Date, w: Window): boolean {
  const t = now.getHours() * 60 + now.getMinutes();
  return w.from <= w.until ? t >= w.from && t < w.until : t >= w.from || t < w.until;
}

/** when the last night ended, at or before now */
export function lastNightEnd(now: Date, w: Window): number {
  const end = new Date(now); end.setHours(Math.floor(w.until / 60), w.until % 60, 0, 0);
  if (end.getTime() > now.getTime()) end.setDate(end.getDate() - 1);
  return end.getTime();
}

export const methodOf = (asked: unknown, now: Date, w: Window): Method =>
  METHODS.includes(asked as Method) ? (asked as Method) : inNight(now, w) ? "twilight" : "sunlight";

export const laneOf = (m: Exclude<Method, "sung">): SetName => (m === "twilight" ? "night" : "day");

/** the night set: `tiiny.night`, else the day set with SongGeneration in ACE-Step's place */
export const nightSetOf = (raw: string | null | undefined, day: string[]): string[] =>
  raw == null || !raw.trim() ? day.map((m) => (m === ACE ? SONGGEN : m)) : raw.split(",").map((s) => s.trim()).filter(Boolean);

export const loadedSetOf = (models: DeviceModel[]): SetName =>
  models.some((m) => m.id === SONGGEN && m.status === "running") ? "night" : "day";

export type LaneState = { waiting: number; busy: boolean };

export function decideSwap(o: { loaded: SetName; night: boolean; nightLane: LaneState; dayLane: LaneState }): SetName | null {
  if (o.loaded === "day") return o.night && o.nightLane.waiting > 0 && !o.dayLane.busy ? "night" : null;
  if (o.nightLane.busy) return null;
  return !o.night || o.nightLane.waiting === 0 ? "day" : null;
}

export type Turn = (() => void) & { as: SetName };
type Waiter = { asked: number; stays?: boolean; go: (as: SetName) => void };

/** one song at a time in each set's lane; the night lane only while the night set is loaded (the day lane also when
 *  nothing is known of the Tiiny: the music door then makes it on roverbyteseer) */
export class Lanes {
  private loaded: SetName | "swap" | null = null;   // "swap": changing over, no lane starts
  private busy: Record<SetName, boolean> = { day: false, night: false };
  private queue: Record<SetName, Waiter[]> = { day: [], night: [] };
  private night = true;   // the night window is open; outside it no night piece starts, so the night set can go back

  setLoaded(s: SetName | "swap" | null) { this.loaded = s; this.next(); }
  loadedNow() { return this.loaded; }
  setNight(open: boolean) { this.night = open; this.next(); }
  state(l: SetName): LaneState { return { waiting: this.queue[l].length, busy: this.busy[l] }; }

  // stays: a night piece that is never made by day (C-849: ambient, grown for months ahead), only by a later night
  turn(l: SetName, asked = Date.now(), o: { stays?: boolean } = {}): Promise<Turn> {
    return new Promise((ok) => {
      this.queue[l].push({ asked, stays: o.stays, go: (as) => {
        let done = false;
        const t = (() => { if (done) return; done = true; this.busy[as] = false; this.next(); }) as Turn;
        t.as = as;
        ok(t);
      } });
      this.next();
    });
  }

  /** night waiters asked before `endedAt` (the night that has passed) are made by day instead; how many */
  demote(endedAt: number): number {
    const late = this.queue.night.filter((w) => w.asked < endedAt && !w.stays);
    if (!late.length) return 0;
    this.queue.night = this.queue.night.filter((w) => !late.includes(w));
    this.queue.day.push(...late);
    this.next();
    return late.length;
  }

  private open(l: SetName) { return this.loaded !== "swap" && (l === "night" ? this.loaded === "night" && this.night : this.loaded !== "night"); }
  private next() {
    for (const l of ["day", "night"] as SetName[]) {
      if (this.busy[l] || !this.open(l) || !this.queue[l].length) continue;
      const w = this.queue[l].shift()!;
      this.busy[l] = true;
      w.go(l);
    }
  }
}

const auth = (at: TiinyAt) => (at.key ? { Authorization: `Bearer ${at.key}` } : {}) as Record<string, string>;

/** the old set's own models stopped, the new one's started, then waited for until all run; true when they do */
export async function swapSet(at: TiinyAt, to: string[], from: string[], f: typeof fetch = fetch, pollMs = 5000, waitMs = 300_000): Promise<boolean> {
  const gate = gateOf(at);
  if (!gate) return false;
  for (const id of from.filter((m) => !to.includes(m))) {
    try { await f(`${gate}/tiiny/models/${id}/stop`, { method: "POST", headers: auth(at), signal: AbortSignal.timeout(120_000) }); }
    catch { /* the next look says */ }
  }
  for (const id of to.filter((m) => !from.includes(m))) await loadModel(at, id, f);
  const until = Date.now() + waitMs;
  for (;;) {
    const models = await deviceModels(at, f);
    const by = new Map((models ?? []).map((m) => [m.id, m.status]));
    if (models && to.every((id) => !by.has(id) || by.get(id) === "running")) return true;
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

// C-843: for THE HUB card -- which set is loaded, and what is left in the night's lane
export type SetsView = { loaded: SetName | "swap" | null; day: LaneState; night: LaneState };
export function setsLine(v: SetsView): string {
  const left = (l: LaneState) => l.waiting + (l.busy ? 1 : 0);
  const songs = (n: number) => `${n} song${n === 1 ? "" : "s"}`;
  if (v.loaded === "swap") return "The Tiiny is changing over its music models.";   // DRAFT
  if (v.loaded === "night") return `Night models: ${left(v.night) ? `${songs(left(v.night))} left to grow` : "the night's songs are done"}.`;   // DRAFT
  const waits = left(v.night);
  return `Day models${waits ? `; ${songs(waits)} waiting for the night` : ""}.`;   // DRAFT
}
