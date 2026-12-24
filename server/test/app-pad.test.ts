// C-696: the button focus's plain part: the next control in a direction, the first on a screen, and which one B means.
import { describe, expect, it } from "vitest";

// the app's own files, loaded by path: they are outside this package's types
const at = (f: string) => new URL(`../../app/shared/pad/${f}`, import.meta.url).pathname;
type Box = { x: number; y: number; w: number; h: number };
const { backRank, first, nearest } = await import(at("focus.ts")) as {
  backRank(words: string, sheet: boolean): number | null; first<T>(s: { it: T; box: Box }[]): { it: T; box: Box } | null;
  nearest<T>(from: Box, s: { it: T; box: Box }[], dir: string): { it: T; box: Box } | null };
const { LAYER, newScope, ROOT } = await import(at("layer.ts")) as any;
type Scope = object; type Acts = Record<string, unknown>;

const box = (x: number, y: number, w = 100, h = 40): Box => ({ x, y, w, h });
const spots = (o: Record<string, Box>) => Object.entries(o).map(([it, b]) => ({ it, box: b }));

describe("nearest", () => {
  const grid = spots({ a: box(0, 0), b: box(120, 0), c: box(0, 60), d: box(120, 60), wide: box(0, 120, 220) });
  const from = (k: string) => grid.find((s) => s.it === k)!.box;
  const go = (k: string, dir: "up" | "down" | "left" | "right") => nearest(from(k), grid.filter((s) => s.it !== k), dir)?.it ?? null;
  it("moves along rows and columns", () => {
    expect([go("a", "right"), go("a", "down"), go("d", "left"), go("d", "up")]).toEqual(["b", "c", "c", "b"]);
  });
  it("reaches a wide control under either column, and comes back", () => {
    expect([go("c", "down"), go("d", "down")]).toEqual(["wide", "wide"]);
    expect(go("wide", "up")).not.toBeNull();
  });
  it("never wraps, and left and right stay on their row", () => {
    expect([go("b", "right"), go("a", "up"), go("a", "left")]).toEqual([null, null, null]);
    expect(nearest(box(0, 0), spots({ below: box(200, 300) }), "right")).toBeNull();
  });
  it("takes a near one to the side before a far one straight below", () => {
    expect(nearest(box(0, 0), spots({ near: box(110, 50), far: box(0, 600) }), "down")?.it).toBe("near");
  });
});

it("opens on the top left", () => {
  expect(first(spots({ low: box(0, 90), right: box(200, 11), left: box(10, 12) }))?.it).toBe("left");
  expect(first([])).toBeNull();
});

describe("what B presses", () => {
  it("knows the ways back", () => {
    for (const w of ["‹ SONGS", "‹ TITLE", "back to the title", "Rover. Back to CHAT"]) expect(backRank(w, false), w).toBe(0);
    expect(backRank("close", false)).toBe(1);
  });
  it("on a page, never presses what may take something away or finish it", () => {
    for (const w of ["✕", "DONE", "Cancel", "No", "‹", "remove", "Delete this", "previous month", "‹ previous day"]) expect(backRank(w, false), w).toBeNull();
  });
  it("in a sheet, closes it", () => {
    for (const w of ["✕", "DONE", "Not now", "Cancel"]) expect(backRank(w, true), w).not.toBeNull();
    expect(backRank("Delete", true)).toBeNull();
  });
});

describe("the layer", () => {
  LAYER.window = () => ({ width: 800, height: 400 });
  const pressed: string[] = [];
  const add = (name: string, b: Box, scope: Scope = ROOT, acts: Acts = {}, button = true, scroller: unknown = null, bar = false) => {
    const node = { getBoundingClientRect: () => ({ x: b.x, y: b.y, width: b.w, height: b.h }) };
    const e = { node: () => node, acts: () => ({ press: () => { pressed.push(name); }, ...acts }), words: () => name, button: () => button, typed: false, scope, scroller, bar, ring: () => {} };
    return LAYER.join(e);
  };
  const tap = (k: string) => { LAYER.key(k, true); LAYER.key(k, false); };

  it("moves, presses, and keeps the buttons inside an open sheet", () => {
    const off = [add("one", box(0, 100)), add("two", box(0, 160))];
    tap("down"); tap("a"); tap("down"); tap("a");
    expect(pressed.splice(0)).toEqual(["one", "two"]);
    const sheet = newScope(), shut = LAYER.open(sheet);
    off.push(add("behind it", box(0, 0, 800, 400), sheet, {}, false), add("inside", box(300, 200), sheet));
    tap("down"); tap("a");
    expect(pressed.splice(0)).toEqual(["inside"]);
    tap("b");                                                // no close of its own: what is behind it closes it
    expect(pressed.splice(0)).toEqual(["behind it"]);
    shut(); tap("a");
    expect(pressed.splice(0)).toEqual(["two"]);              // back where it was
    off.forEach((f: () => void) => f());
  });
  it("pressed again while the page still glides, goes on from where the page will stand", () => {
    let real = 0; const sent: number[] = [];
    const scroller = { node: () => ({ scrollTop: real, getBoundingClientRect: () => ({ x: 0, y: 0, width: 800, height: 400 }) }), to: (at: number) => { sent.push(at); }, across: false, whole: 2000, seen: 400, up: null };
    const undo = [LAYER.scrolls(scroller, ROOT)];
    for (let i = 0; i < 6; i++) { const y = 40 + i * 190; undo.push(add(`row ${i}`, { get y() { return y - real; }, x: 0, w: 700, h: 60 } as Box, ROOT, {}, true, scroller)); }
    LAYER.turned(); tap("down");                             // the first
    for (let i = 0; i < 4; i++) tap("down");                 // the page never moves meanwhile
    tap("a");
    expect(pressed.splice(0)).toEqual(["row 4"]);
    real = sent.at(-1)!;                       // arrived: row 4 is on the screen
    expect(40 + 4 * 190 - real).toBeLessThan(400 - 60);
    undo.forEach((f: () => void) => f());
  });
  it("opens a page on the page, never on the header over it, and waits for a page still loading", async () => {
    const undo = [add("what's new", { x: 600, y: 10, w: 90, h: 20 }, ROOT, {}, true, null, true), add("choose your game", { x: 20, y: 120, w: 200, h: 40 })];
    LAYER.turned(); tap("a"); tap("a");                      // a page that is in no scroller (GAME)
    expect(pressed.splice(0)).toEqual(["choose your game"]);
    undo.pop()!();
    LAYER.turned(); tap("a"); tap("a");                      // nothing on it yet: nothing is chosen, and nothing pressed
    expect(pressed.splice(0)).toEqual([]);
    undo.push(add("the first card", { x: 20, y: 150, w: 700, h: 60 }));   // it came in
    await new Promise((r) => setTimeout(r, 130));
    tap("a");
    expect(pressed.splice(0)).toEqual(["the first card"]);
    tap("up"); tap("a");                                     // the header is still reached from the page
    expect(pressed.splice(0)).toEqual(["what's new"]);
    undo.forEach((f) => f());
  });
  it("reaches the header on a page with nothing to press", () => {
    const undo = [add("settings", { x: 700, y: 10, w: 30, h: 30 }, ROOT, {}, true, null, true)];
    LAYER.turned(); tap("up"); tap("a");
    expect(pressed.splice(0)).toEqual(["settings"]);
    undo.forEach((f) => f());
  });
  it("knows where a page stands though it never says it scrolled (Tamagui drops onScroll on Android)", async () => {
    let real = 0; const node = { get scrollTop() { return real; }, getBoundingClientRect: () => ({ x: 0, y: 0, width: 800, height: 400 }) };
    const scroller = { node: () => node, to: (at: number) => { real = at; }, across: false, whole: 2000, seen: 400, up: null, goal: null as { at: number; until: number } | null };
    const undo = [LAYER.scrolls(scroller, ROOT)];
    for (let i = 0; i < 6; i++) { const y = 40 + i * 190; undo.push(add(`row ${i}`, { get y() { return y - real; }, x: 0, w: 700, h: 60 } as Box, ROOT, {}, true, scroller)); }
    LAYER.turned(); tap("down");
    for (let i = 1; i < 6; i++) {
      scroller.goal = null;                                  // long arrived when the next press comes
      tap("down");
      const top = 40 + i * 190 - real;
      expect(top).toBeGreaterThanOrEqual(0); expect(top + 60).toBeLessThanOrEqual(400);   // wholly in view, every time
    }
    undo.forEach((f) => f());
  });
  it("gives a held A its long press, and not the press as well", async () => {
    const said: string[] = [];
    const off = add("hold", box(0, 0), ROOT, { press: () => said.push("press"), long: () => said.push("long"), longMs: 20, up: () => said.push("up") });
    tap("down"); LAYER.key("a", true); await new Promise((r) => setTimeout(r, 50)); LAYER.key("a", false);
    expect(said).toEqual(["long", "up"]);
    off();
  });
  it("leaves the buttons to the game while it plays, but not under a sheet", () => {
    const off = add("one", box(0, 0)); let swaps = 0;
    LAYER.app = { game: () => true, swap: () => { swaps++; } };
    expect(LAYER.gaming()).toBe(true);
    tap("a"); tap("r2");
    expect([pressed.splice(0), swaps]).toEqual([[], 1]);
    const shut = LAYER.open(newScope());
    expect(LAYER.gaming()).toBe(false);
    shut(); off(); LAYER.app = {};
  });
});

it("every screen's controls come from shared/pad, so the buttons reach them", async () => {
  const { readdirSync, readFileSync } = await import("node:fs"), { join } = await import("node:path"), { fileURLToPath } = await import("node:url");
  const APP = fileURLToPath(new URL("../../app", import.meta.url)), found: string[] = [];
  const look = (d: string) => { for (const e of readdirSync(join(APP, d), { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) { if (p !== join("shared", "pad")) look(p); continue; }
    if (!p.endsWith(".tsx")) continue;
    const s = readFileSync(join(APP, p), "utf8");
    if (/import \{[^}]*\b(YStack|XStack|Text|Button|Input|TextArea|ScrollView)\b[^}]*\} from "tamagui"/.test(s) || /import \{[^}]*\b(Pressable|Modal|ScrollView|TextInput)\b[^}]*\} from "react-native"/.test(s)) found.push(p);
  } };
  ["screens", "damagotchi", "lifemanagement", "shared", "shell"].forEach(look);
  expect(found, "import these from shared/pad/controls or shared/pad/native").toEqual([]);
});
