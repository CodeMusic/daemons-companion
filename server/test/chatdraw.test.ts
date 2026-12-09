// C-795: CHAT's drawing, the parts that can be run: room for a message's last line (app/shared/ui/chatSize.ts), and its dictation
// (app/sound/dictation.ts).
import { describe, expect, it, vi } from "vitest";

const app = (f: string) => import(/* @vite-ignore */ new URL(`../../app/${f}`, import.meta.url).pathname) as Promise<any>;
const { GROWS_TO, lastLineRoom } = await app("shared/ui/chatSize.ts");
const { Dictation } = await app("sound/dictation.ts");

// Yoga's rounding of a Text's frame (react-native's yoga/algorithm/PixelGrid.cpp), and what iOS then lays the words out in: the
// frame less its padding (LayoutMetrics.h getContentFrame). Every position and size is a 32-bit float; a ten-thousandth of a
// point short, and the last line is not drawn (tried with UIKit's own NSLayoutManager).
const f = Math.fround, near = (a: number, b: number) => Math.abs(a - b) < 0.0001;
function grid(value: number, scale: number, up: boolean, down: boolean): number {
  let v = value * scale, part = v % 1;
  if (near(part, 0)) v -= part;
  else if (near(part, 1)) v += 1 - part;
  else if (up) v += 1 - part;
  else if (down) v -= part;
  else v += (part > 0.5 || near(part, 0.5) ? 1 : 0) - part;
  return f(v / scale);
}
function room(top: number, words: number, padding: number, scale: number): number {
  const tall = f(f(words) + f(padding)), whole = near(Math.round(tall * scale), tall * scale);
  return f(grid(top + tall, scale, !whole, whole) - grid(top, scale, false, true)) - f(padding);
}

describe("a message's last line", () => {
  // words are as tall as their lines, rounded up to whole pixels (RCTTextLayoutManager.mm)
  const each = (scale: number, padding: number, see: (spare: number) => void) => {
    for (const line of [23, 24]) for (const font of [1, 1.12, 1.35, 1.64, GROWS_TO]) for (const lines of [1, 3, 9, 40]) {
      const words = Math.ceil(line * font * lines * scale - 1e-6) / scale;
      for (let i = 0; i < 700; i++) {
        const top = i % 2 ? i * 37 / scale : i * 23.0371;               // on a pixel, and anywhere, to 16,000 points down
        see(room(top, words, padding, scale) - words);
      }
    }
  };
  it("was lost far down, for want of a hair", () => {
    let least = 1;
    each(3, 0, (x) => { least = Math.min(least, x); });
    expect(least).toBeLessThan(-0.0001);
  });
  it("a whole point under it would not save it", () => {
    let least = 1;
    each(3, 1, (x) => { least = Math.min(least, x); });
    expect(least).toBeLessThan(-0.0001);
  });
  for (const scale of [2, 3])
    it(`has room at ${scale} dots a point, wherever it is and however large`, () => {
      let least = 1;
      each(scale, lastLineRoom("ios", scale), (x) => { least = Math.min(least, x); });
      expect(least).toBeGreaterThan(0.4 / scale);
    });
  it("needs none elsewhere", () => { expect(lastLineRoom("web", 2)).toBe(0); });
});

describe("dictation", () => {
  const gate = <T,>() => { let yes!: (v: T) => void, bad!: (e: unknown) => void; const p = new Promise<T>((a, b) => { yes = a; bad = b; }); return { p, yes, bad }; };
  const tick = () => new Promise((ok) => setTimeout(ok, 2));
  const ear = (o: any = {}) => {
    const did: string[] = [], words: string[] = [];
    const d = new Dictation({ allowed: async () => true, ready: async () => { did.push("ready"); }, record: () => { did.push("record"); },
      quiet: async () => { did.push("quiet"); }, hear: async () => "hello", put: (w: string) => words.push(w), hush: () => {}, ...o });
    d.here(true);
    return { d, did, words, is: () => [d.look().state, d.look().why] };
  };
  it("tapped, it listens; tapped again, what was said is put in the box", async () => {
    const x = ear();
    x.d.press(); expect(x.is()).toEqual(["starting", ""]);
    await tick(); expect(x.is()).toEqual(["listening", ""]);
    x.d.press(); expect(x.is()).toEqual(["hearing", ""]);
    await tick(); expect([x.is(), x.words, x.did]).toEqual([["", ""], ["hello"], ["ready", "record", "quiet"]]);
  });
  it("tapped while it starts, it is over at once, and never listens", async () => {
    for (const at of ["allowed", "ready"]) {
      const g = gate<boolean>(), x = ear({ [at]: () => g.p });
      x.d.press(); await tick(); x.d.press();
      expect(x.is()).toEqual(["", ""]);
      g.yes(at === "ready"); await tick();                              // not allowed, too late to be told of
      expect([x.is(), x.did.includes("record")]).toEqual([["", ""], false]);
    }
  });
  it("and tapped once more before that is over, it starts after all", async () => {
    const g = gate<void>(), q = gate<void>(), x = ear({ ready: () => g.p });
    x.d.press(); await tick(); x.d.press(); x.d.press();
    expect(x.is()).toEqual(["starting", ""]);
    g.yes(); await tick(); expect(x.is()).toEqual(["listening", ""]);
    let first = true;
    const h = gate<void>(), y = ear({ ready: () => (first ? h.p : Promise.resolve()), quiet: () => q.p });
    y.d.press(); await tick(); y.d.press(); h.yes(); await tick();      // being put away
    first = false; y.d.press(); q.yes(); await tick();
    expect(y.is()).toEqual(["listening", ""]);
  });
  it("why it could not goes on typing, and on the next tap", async () => {
    let ok = false;
    const x = ear({ allowed: async () => ok });
    x.d.press(); await tick();
    expect(x.is()).toEqual(["", expect.stringMatching(/microphone is off/)]);
    const told = vi.fn(); x.d.subscribe(told);
    x.d.clear(); x.d.clear(); expect([x.is(), told.mock.calls.length]).toEqual([["", ""], 1]);
    x.d.press(); await tick(); ok = true; x.d.press(); expect(x.is()).toEqual(["starting", ""]);
    const y = ear({ hear: async () => "" });
    y.d.press(); await tick(); y.d.press(); await tick();
    expect(y.is()).toEqual(["", "Nothing was heard."]);
  });
  it("a sound asked for ends it first, keeping what was said; or, starting, calls it off", async () => {
    const x = ear();
    x.d.press(); await tick(); await x.d.before();
    expect(x.did).toEqual(["ready", "record", "quiet"]);
    await tick(); expect(x.words).toEqual(["hello"]);
    const g = gate<void>(), y = ear({ ready: () => g.p });
    y.d.press(); await tick();
    const b = y.d.before(); g.yes(); await b;
    expect([y.is(), y.did]).toEqual([["", ""], ["quiet"]]);
  });
  it("its screen left, it stops, and hears nothing", async () => {
    const x = ear();
    x.d.press(); await tick(); x.d.here(false); await tick();
    expect([x.did, x.words]).toEqual([["ready", "record", "quiet"], []]);
  });
});
