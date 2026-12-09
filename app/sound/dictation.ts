// C-795: a dictation, from a tap to its words in the box. Tapped to begin, and again to end; tapped while it is starting (asking
// to be allowed, or the recorder getting ready), it is called off at once, though what was begun is put away when it can be. Plain code:
// the recorder and the ear are given to it, so server/test/chatdraw.test.ts runs it. Every word DRAFT.
export type DictationNow = { state: "" | "starting" | "listening" | "hearing"; why: string };
export type Recorder = {
  allowed: () => Promise<boolean>;
  ready: () => Promise<void>;
  record: () => void;
  quiet: () => Promise<void>;          // stopped, whatever it was doing; never throws
  hear: () => Promise<string>;         // what was recorded
  put: (words: string) => void;
  hush: () => void;                    // any sound being made
};
const MOST_MS = 60_000;

export class Dictation {
  private step: "idle" | "starting" | "on" | "hearing" = "idle";
  private off = false;                 // called off while it was starting
  private shown = true;                // its screen is there
  private begun: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private now: DictationNow = { state: "", why: "" };
  private told = new Set<() => void>();
  constructor(private o: Recorder) {}

  subscribe = (f: () => void) => { this.told.add(f); return () => { this.told.delete(f); }; };
  look = () => this.now;
  private show(p: Partial<DictationNow>) {
    const next = { ...this.now, ...p };
    if (!this.shown || (next.state === this.now.state && next.why === this.now.why)) return;
    this.now = next;
    [...this.told].forEach((f) => f());
  }

  press = () => {
    if (this.step === "on") void this.end();
    else if (this.step === "starting") { this.off = !this.off; this.show({ state: this.off ? "" : "starting", why: "" }); }
    else if (this.step === "idle") this.begun = this.start();
  };
  /** why it could not, read */
  clear = () => this.show({ why: "" });
  /** its screen is there, or left */
  here = (shown: boolean) => {
    this.shown = shown;
    if (!shown && (this.step === "starting" || this.step === "on")) void this.quiet();
  };
  /** a sound is about to be made, which would cut the recording off: it is ended first */
  before = async () => {
    if (this.step === "starting") { this.off = true; this.show({ state: "" }); await this.begun; }
    await this.end();
  };

  private idle() { this.step = "idle"; this.show({ state: "" }); }
  private async quiet() { clearTimeout(this.timer); await this.o.quiet(); }
  private async start(): Promise<void> {
    this.step = "starting"; this.off = false;
    this.show({ state: "starting", why: "" });
    this.o.hush();
    const over = () => !this.shown || this.off;
    try {
      const ok = await this.o.allowed();
      if (over()) return this.idle();
      if (!ok) { this.idle(); return this.show({ why: "The microphone is off for this app (Settings, then DAEMONS)." }); }
      await this.o.ready();
      if (!over()) {
        this.o.record();
        this.step = "on"; this.show({ state: "listening" });
        this.timer = setTimeout(() => { void this.end(); }, MOST_MS);
        return;
      }
    } catch (e) {
      if (!over()) this.show({ why: (e as Error).message });
      this.off = true;
    }
    await this.quiet();
    if (!over()) return this.start();                        // tapped again while it was put away
    this.idle();
  }
  /** over when the recording is, not yet when it has been heard */
  private async end(): Promise<void> {
    if (this.step !== "on") return;
    this.step = "hearing"; this.show({ state: "hearing" });
    await this.quiet();
    void this.hear();
  }
  private async hear(): Promise<void> {
    try {
      const words = this.shown ? await this.o.hear() : "";
      if (words) this.o.put(words); else this.show({ why: "Nothing was heard." });
    } catch (e) { this.show({ why: (e as Error).message }); }
    this.idle();
  }
}
