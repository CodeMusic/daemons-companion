// BRAIN: thalamus (gate) -- a strong mind's queue: work that needs it waits its turn
// C-689 (the user, 2026-11-30: work that needs a strong model waits in that model's queue when it is busy, rather than
// falling to a weak one): how many write-ups each mind is doing now, and who waits for it, first come first served. Only
// work that needs a strong mind waits; a talk, or a write any mind can do, never does. Kept while the hub runs. No node:
// imports.
// The first in line goes when the work that was going on when it joined has ended: work that begins later (a quick line,
// another write-up) does not hold it back, or a busy house would never reach it.
type Waiter = { before: Set<symbol>; go: () => void };
export class MindQueue {
  private doing = new Map<string, Set<symbol>>();
  private lines = new Map<string, Waiter[]>();

  busy(mind: string): boolean { return !!this.doing.get(mind)?.size || !!this.lines.get(mind)?.length; }

  /** a write-up this mind is doing; call what comes back when it ends (more than once is harmless) */
  hold(mind: string): () => void {
    const me = Symbol(), now = this.doing.get(mind) ?? new Set();
    this.doing.set(mind, now.add(me));
    return () => {
      if (!now.delete(me)) return;
      for (const w of this.lines.get(mind) ?? []) w.before.delete(me);
      this.next(mind);
    };
  }

  private next(mind: string) {
    const line = this.lines.get(mind);
    if (!line?.length || line[0].before.size) return;
    line.shift()!.go();
  }

  /** this mind's turn, held: at once when it is free, else after those before. null: stopped, or not come within `mostMs` */
  turn(mind: string, mostMs: number, signal?: AbortSignal): Promise<(() => void) | null> {
    if (signal?.aborted) return Promise.resolve(null);
    if (!this.busy(mind)) return Promise.resolve(this.hold(mind));
    return new Promise((ok) => {
      const line = this.lines.get(mind) ?? [];
      this.lines.set(mind, line);
      const settle = (r: (() => void) | null) => { clearTimeout(timer); signal?.removeEventListener("abort", leave); ok(r); };
      const me: Waiter = { before: new Set(this.doing.get(mind)), go: () => {
        const others = new Set(this.doing.get(mind)), done = this.hold(mind);
        for (const t of this.doing.get(mind)!) if (!others.has(t)) for (const w of line) w.before.add(t);   // one turn at a time
        settle(done);
      } };
      const leave = () => { const i = line.indexOf(me); if (i >= 0) line.splice(i, 1); settle(null); this.next(mind); };
      const timer = setTimeout(leave, mostMs);
      signal?.addEventListener("abort", leave, { once: true });
      line.push(me);
    });
  }
}
