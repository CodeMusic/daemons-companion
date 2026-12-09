// C-795: one sound at a time, by name -- a message said aloud, a song sung. Asked for again while it is made or heard, it
// stops; another asked for stops the one before. Plain code, tested in server/test/chatroom.test.ts.
export type Sounding = { key: string; doing: "making" | "sounding"; words?: string };
export type SoundNow = { on: Sounding | null; failed: { key: string; why: string } | null };
/** what makes one is given: whether it is still wanted, to say it has begun (with its words), and what stops it */
export type Hold = { still: () => boolean; begun: (words?: string) => void; onStop: (f: () => void) => void };

export class OneSound {
  private run = 0;
  private stops: (() => void)[] = [];
  private now: SoundNow = { on: null, failed: null };
  private told = new Set<() => void>();
  /** what must be over before a sound is made (a dictation: playing would cut its recording off) */
  readonly before = new Set<() => Promise<void>>();
  subscribe = (f: () => void) => { this.told.add(f); return () => { this.told.delete(f); }; };
  look = () => this.now;
  private set(n: SoundNow) { this.now = n; [...this.told].forEach((f) => f()); }

  stop = () => {
    this.run++;
    const s = this.stops;
    this.stops = [];
    s.forEach((f) => { try { f(); } catch { /* gone */ } });
    if (this.now.on || this.now.failed) this.set({ on: null, failed: null });
  };
  /** `make` is over when the sound is */
  async toggle(key: string, make: (h: Hold) => Promise<void>): Promise<void> {
    const was = this.now.on?.key;
    this.stop();
    if (was === key) return;
    const run = this.run, still = () => run === this.run;
    this.set({ on: { key, doing: "making" }, failed: null });
    let why: string | null = null;
    try {
      if (this.before.size) await Promise.all([...this.before].map((f) => f().catch(() => {})));
      if (!still()) return;
      await make({
        still,
        begun: (words) => { if (still()) this.set({ on: { key, doing: "sounding", words }, failed: null }); },
        onStop: (f) => { if (still()) this.stops.push(f); else f(); },
      });
    } catch (e) { why = (e as Error).message || "That could not be heard."; }   // DRAFT
    if (!still()) return;
    this.stop();
    if (why) this.set({ on: null, failed: { key, why } });
  }
}
