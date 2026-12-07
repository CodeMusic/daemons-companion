// BRAIN: thalamus (gate) -- a strong mind's queue: work that needs it waits its turn
// C-689 (the user, 2026-11-30: work that needs a strong model waits in that model's queue when it is busy, rather than
// falling to a weak one): how many write-ups each mind is doing now, and who waits for it, first come first served. Only
// work that needs a strong mind waits; a talk, or a write any mind can do, never does. Kept while the hub runs. No node:
// imports.
export class MindQueue {
  private doing = new Map<string, number>();
  private lines = new Map<string, (() => void)[]>();

  busy(mind: string): boolean { return (this.doing.get(mind) ?? 0) > 0 || (this.lines.get(mind)?.length ?? 0) > 0; }

  /** a write-up this mind is doing; call what comes back when it ends (more than once is harmless) */
  hold(mind: string): () => void {
    this.doing.set(mind, (this.doing.get(mind) ?? 0) + 1);
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.doing.set(mind, (this.doing.get(mind) ?? 1) - 1);
      if (!this.doing.get(mind)) this.lines.get(mind)?.shift()?.();
    };
  }

  /** this mind's turn, held: at once when it is free, else after those before. null: stopped, or not come within `mostMs` */
  turn(mind: string, mostMs: number, signal?: AbortSignal): Promise<(() => void) | null> {
    if (signal?.aborted) return Promise.resolve(null);
    if (!this.busy(mind)) return Promise.resolve(this.hold(mind));
    return new Promise((ok) => {
      const line = this.lines.get(mind) ?? [];
      this.lines.set(mind, line);
      const settle = (r: (() => void) | null) => { clearTimeout(timer); signal?.removeEventListener("abort", leave); ok(r); };
      const mine = () => settle(this.hold(mind));
      const leave = () => { const i = line.indexOf(mine); if (i >= 0) line.splice(i, 1); settle(null); };
      const timer = setTimeout(leave, mostMs);
      signal?.addEventListener("abort", leave, { once: true });
      line.push(mine);
    });
  }
}
