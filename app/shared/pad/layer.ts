// C-696: the button focus -- every control on screen, which one the buttons are on, and what each button does to it. It
// is one layer under the shared controls (controls.tsx, native.tsx), never one per screen: a control with something to
// press joins it by itself. A sheet, a dialog or an overlay is a scope of its own, and the newest one has the buttons.
import { backRank, first, nearest, type Box, type Dir, type Spot } from "./focus";

export type Key = Dir | "a" | "b" | "x" | "y" | "l" | "r" | "l2" | "r2" | "start" | "select" | "wake";   // wake: Android kept the press for itself, so only the ring is due
export type Node = { getBoundingClientRect?: () => { x: number; y: number; width: number; height: number }; contains?: (n: any) => boolean; focus?: () => void; blur?: () => void; scrollTop?: number; scrollLeft?: number } | null;
export type Acts = { press?: () => void; long?: () => void; longMs?: number; down?: () => void; up?: () => void;
                     adjust?: (by: 1 | -1) => void;        // left and right change it (a slider)
                     keys?: (k: Key, on: boolean) => boolean };   // it takes the buttons itself while it has the focus (an instrument)
export type Scroller = { node: () => Node; to: (at: number, smooth: boolean) => void; across: boolean; whole: number; seen: number; up: Scroller | null;
                         goal?: { at: number; until: number } | null };   // where it is being sent, until it has arrived
export type Scope = { order: number; back?: () => void; cur: Entry | null; last: Box | null; words?: string };
export type Entry = { node: () => Node; acts: () => Acts; words: () => string; button: () => boolean; typed: boolean; scope: Scope; scroller: Scroller | null; bar?: boolean; ring: (on: boolean) => void };

let order = 0;
export const newScope = (back?: () => void): Scope => ({ order: order++, back, cur: null, last: null });
export const ROOT = newScope();

const FIRST_REPEAT = 340, REPEAT = 110, SETTLE = 90, GLIDE = 900;
/** Where a scroller stands, read from the page itself: Tamagui drops onScroll outside a browser, so nothing says it. */
const standing = (s: Scroller) => { try { const n = s.node(); return (s.across ? n?.scrollLeft : n?.scrollTop) ?? 0; } catch { return 0; } };
/** How far a scroller has still to glide: a button pressed meanwhile works from where the page will stand, not where it is. */
const toGo = (s: Scroller) => (s.goal && Date.now() < s.goal.until ? s.goal.at - standing(s) : 0);

class Layer {
  private entries = new Set<Entry>();
  private scopes = new Set<Scope>([ROOT]);
  private scrollers = new Set<{ s: Scroller; scope: Scope }>();
  private repeat: ReturnType<typeof setTimeout> | null = null;
  private settling: ReturnType<typeof setTimeout> | null = null;
  private held: { acts: Acts; long: ReturnType<typeof setTimeout> | null; wasLong: boolean } | null = null;
  private own = new Map<Key, Entry>();                      // a button an instrument took, until it is let go
  moving = false;                                            // the buttons are being used: the ring is drawn
  typing: Entry | null = null;
  window: () => { width: number; height: number } = () => ({ width: 0, height: 0 });
  // what the app gives the buttons: the tabs either side, the menu, the swap, and whether the game has them
  app: { tab?: (by: 1 | -1) => void; menu?: () => void; swap?: () => void; game?: () => boolean } = {};

  join(e: Entry) { this.entries.add(e); this.settle(); return () => { this.leave(e); }; }
  private leave(e: Entry) {
    this.entries.delete(e);
    if (this.typing === e) this.typing = null;
    if (e.scope.cur === e) { e.scope.cur = null; this.settle(); }
  }
  open(s: Scope) { this.top().cur?.ring(false); this.scopes.add(s); this.settle(); return () => { this.scopes.delete(s); this.settle(); }; }
  scrolls(s: Scroller, scope: Scope) { const k = { s, scope }; this.scrollers.add(k); return () => { this.scrollers.delete(k); }; }
  top(): Scope { let t = ROOT; for (const s of this.scopes) if (s.order > t.order) t = s; return t; }
  /** the game has the buttons: it is playing, and nothing is open over it */
  gaming() { return this.top() === ROOT && !!this.app.game?.(); }

  private box(n: Node): Box | null {
    try { const r = n?.getBoundingClientRect?.(); return r && r.width > 1 && r.height > 1 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; } catch { return null; }
  }
  /** Where a thing will stand once every scroller it is in has arrived. */
  private seat(n: Node, sc: Scroller | null): Box | null {
    const b = this.box(n);
    if (b) for (let s = sc; s; s = s.up) { if (s.across) b.x -= toGo(s); else b.y -= toGo(s); }
    return b;
  }
  /** What can be reached: on screen or scrolled off it, never a backdrop or the panel over it, which only hold others. */
  private spots(scope: Scope): Spot<Entry>[] {
    const all: Spot<Entry>[] = [];
    for (const e of this.entries) if (e.scope === scope) { const b = this.seat(e.node(), e.scroller); if (b) all.push({ it: e, box: b }); }
    const w = this.window(), big = (b: Box) => b.w * b.h > w.width * w.height * 0.5;
    const holds = (s: Spot<Entry>) => all.some((o) => o !== s && !!s.it.node()?.contains?.(o.it.node()));
    const under = (s: Spot<Entry>) => all.some((o) => o !== s && o.box.w * o.box.h < s.box.w * s.box.h && inside(o.box, s.box));
    const drops = new Set(all.filter((s) => !s.it.typed && big(s.box) && under(s)));
    const panels = all.filter((s) => !drops.has(s) && !s.it.button() && holds(s) && [...drops].some((d) => d.it.node()?.contains?.(s.it.node())));
    panels.forEach((p) => drops.add(p));
    return all.filter((s) => !drops.has(s));
  }
  private backdrop(scope: Scope): Entry | null {
    const seen = new Set(this.spots(scope).map((s) => s.it));
    let best: Entry | null = null, most = 0;
    for (const e of this.entries) if (e.scope === scope && !seen.has(e)) { const b = this.box(e.node()); if (b && b.w * b.h > most) { most = b.w * b.h; best = e; } }
    return best;
  }

  private put(e: Entry | null, smooth = true) {
    const s = e?.scope ?? this.top();
    if (s.cur !== e) s.cur?.ring(false);
    s.cur = e;
    if (!e) return;
    s.last = this.seat(e.node(), e.scroller); s.words = e.words();
    e.ring(this.moving);
    this.reveal(e, smooth);
  }
  private reveal(e: Entry, smooth: boolean) {
    for (let s = e.scroller; s; s = s.up) {
      const b = this.seat(e.node(), e.scroller), v = this.seat(s.node(), s.up);
      if (!b || !v) continue;
      const [a0, a1, v0, v1] = s.across ? [b.x, b.x + b.w, v.x, v.x + v.w] : [b.y, b.y + b.h, v.y, v.y + v.h];
      const room = Math.min(28, (v1 - v0) / 6);
      const by = a0 < v0 + room || a1 - a0 > v1 - v0 - 2 * room ? a0 - v0 - room : a1 > v1 - room ? a1 - v1 + room : 0;
      if (Math.abs(by) > 1) this.scroll(s, by, smooth);
    }
  }
  private scroll(s: Scroller, by: number, smooth: boolean) {
    const most = s.whole > 0 ? Math.max(0, s.whole - s.seen) : Infinity;
    const was = standing(s) + toGo(s), at = Math.max(0, Math.min(most, was + by));
    if (Math.abs(at - was) < 1) return false;
    s.goal = { at, until: Date.now() + GLIDE }; s.to(at, smooth); return true;
  }
  private more(s: Scroller, dir: Dir) { const at = standing(s) + toGo(s); return dir === "up" ? at > 2 : dir === "down" ? s.whole > 0 && at + s.seen < s.whole - 2 : false; }
  private mainScroller(scope: Scope): Scroller | null {
    let best: Scroller | null = null, most = 0;
    for (const k of this.scrollers) if (k.scope === scope && !k.s.across) { const b = this.box(k.s.node()); if (b && b.w * b.h > most) { most = b.w * b.h; best = k.s; } }
    return best;
  }
  private down(e: Entry): Scroller | null { let s = e.scroller; while (s?.across) s = s.up; return s; }

  /** Where the buttons are after a screen changes: what they were on, the nearest to it, or the page's first control. */
  private settle() {
    if (this.settling) clearTimeout(this.settling);
    this.settling = setTimeout(() => {
      this.settling = null;
      if (!this.moving || this.gaming()) return;
      const s = this.top();
      if (s.cur && this.entries.has(s.cur)) { s.cur.ring(true); return; }
      this.start(s);
    }, SETTLE);
  }
  private start(s: Scope, header = false) {
    const all = this.spots(s), v = this.window();
    const seen = all.filter((x) => x.box.y + x.box.h > 0 && x.box.y < v.height);
    // the same thing drawn afresh (a card whose words came in), wherever it now stands; else whatever is nearest to it
    const same = s.last && s.words ? all.filter((x) => x.it.words() === s.words).sort((a, b) => far(a.box, s.last!) - far(b.box, s.last!))[0] : null;
    if (same) { this.put(same.it); return; }
    const near = s.last && [...seen].sort((a, b) => far(a.box, s.last!) - far(b.box, s.last!))[0];
    if (near && far(near.box, s.last!) < 160) { this.put(near.it); return; }
    const page = seen.filter((x) => this.down(x.it) && backRank(x.it.words(), s !== ROOT) === null);
    // the header is over every page, so a page never opens on it: one still loading waits for what it is to show
    this.put((first(page) ?? first(seen.filter((x) => header || !x.it.bar)))?.it ?? null);
  }
  /** A new page in the same scope: the next focus is its first control, not whatever stands where the last one did. */
  turned() {
    for (const k of this.scrollers) if (k.scope === ROOT) k.s.goal = null;
    if (this.moving) { const m = this.mainScroller(ROOT); if (m) { m.goal = { at: 0, until: Date.now() + GLIDE }; m.to(0, false); } }   // by the buttons, a page opens at its top
    ROOT.last = null; if (ROOT.cur) { ROOT.cur.ring(false); ROOT.cur = null; }
    this.settle();
  }

  private move(dir: Dir, smooth: boolean) {
    const s = this.top(), cur = s.cur && this.entries.has(s.cur) ? s.cur : null, main = this.mainScroller(s);
    if (!cur) {
      this.start(s);
      const still = !s.cur && !(main && (dir === "up" || dir === "down") && this.more(main, dir));
      if (still) { this.start(s, true); return; }              // nothing on the page, and no more of it: the header
      if (!s.cur && main) this.scroll(main, dir === "down" ? main.seen * 0.7 : dir === "up" ? -main.seen * 0.7 : 0, smooth);
      return;
    }
    if ((dir === "left" || dir === "right") && cur.acts().adjust) { cur.acts().adjust!(dir === "right" ? 1 : -1); return; }
    const box = this.seat(cur.node(), cur.scroller);
    if (!box) { this.put(null); this.start(s); return; }
    const sc = this.down(cur), view = sc ? this.seat(sc.node(), sc.up) : null;
    let from = box;
    if (view && (box.y + box.h < view.y || box.y > view.y + view.h)) {   // scrolled out of sight: from the page's edge
      if (dir === "down") from = { ...box, y: view.y - 1, h: 0 };
      else if (dir === "up") from = { ...box, y: view.y + view.h + 1, h: 0 };
    }
    const hit = nearest(from, this.spots(s).filter((x) => x.it !== cur && !cur.node()?.contains?.(x.it.node())), dir)
      ?? nearest(from, this.spots(s).filter((x) => x.it !== cur), dir);
    if (sc && view && (dir === "up" || dir === "down") && this.more(sc, dir)) {
      const beyond = !hit ? Infinity : this.down(hit.it) !== sc ? Infinity
        : dir === "down" ? hit.box.y - (view.y + view.h) : view.y - (hit.box.y + hit.box.h);
      if (beyond > view.h * 0.5) { this.scroll(sc, (dir === "down" ? 1 : -1) * view.h * 0.7, smooth); return; }   // words to read first
    }
    if (hit) this.put(hit.it, smooth);
    else if (main && main !== sc && (dir === "up" || dir === "down") && this.more(main, dir)) this.scroll(main, (dir === "down" ? 1 : -1) * main.seen * 0.7, smooth);   // a book under its bar
  }

  back(): boolean {
    if (this.typing) { this.typing.node()?.blur?.(); this.typing = null; return true; }
    const s = this.top();
    if (s.back) { s.back(); return true; }
    const sheet = s !== ROOT;
    const ranked = this.spots(s).map((x) => ({ x, rank: backRank(x.it.words(), sheet) })).filter((r) => r.rank !== null)
      .sort((a, b) => a.rank! - b.rank! || a.x.box.y - b.x.box.y || a.x.box.x - b.x.box.x);
    if (ranked[0]) { ranked[0].x.it.acts().press?.(); return true; }
    const drop = sheet ? this.backdrop(s) : null;
    if (drop) { drop.acts().press?.(); return true; }
    return false;
  }

  /** A finger on the screen: the ring goes, and what it was on is kept. */
  touched() { if (this.moving) { this.moving = false; this.top().cur?.ring(false); } }

  key(k: Key, on: boolean) {
    if (!on) return this.up(k);
    if (k === "r2") { this.app.swap?.(); return; }
    if (k === "l2") { this.app.menu?.(); return; }
    if (this.gaming()) return;                               // the game hears it instead (Game.tsx)
    if (k === "wake") { if (!this.moving) { this.moving = true; const c = this.top().cur; if (c && this.entries.has(c)) c.ring(true); else this.start(this.top()); } return; }
    const s = this.top(), cur = s.cur && this.entries.has(s.cur) ? s.cur : null;
    if (this.moving && cur?.acts().keys?.(k, true)) { this.own.set(k, cur); return; }
    if (k === "up" || k === "down" || k === "left" || k === "right") {
      const was = this.moving;
      this.moving = true;
      if (!was && cur) { cur.ring(true); this.reveal(cur, true); } else this.move(k, true);
      const again = () => { this.move(k, false); this.repeat = setTimeout(again, REPEAT); };
      if (this.repeat) clearTimeout(this.repeat);
      this.repeat = setTimeout(again, FIRST_REPEAT);
      return;
    }
    if (k === "b") { this.moving = true; this.back(); return; }
    if (k === "start") { this.app.menu?.(); return; }
    if (k === "l" || k === "r") { if (s === ROOT) { this.moving = true; this.app.tab?.(k === "r" ? 1 : -1); } return; }
    if (k !== "a") return;
    if (!cur || !this.moving) { this.moving = true; if (cur) cur.ring(true); else this.start(s); return; }
    if (this.held) this.let();
    const acts = cur.acts(), held = { acts, long: null as ReturnType<typeof setTimeout> | null, wasLong: false };
    acts.down?.();
    if (acts.long) held.long = setTimeout(() => { held.wasLong = true; acts.long!(); }, acts.longMs ?? 450);
    this.held = held;
  }
  private up(k: Key) {
    const mine = this.own.get(k);
    if (mine) { this.own.delete(k); mine.acts().keys?.(k, false); return; }
    if (k === "a") this.let();
    if ((k === "up" || k === "down" || k === "left" || k === "right") && this.repeat) { clearTimeout(this.repeat); this.repeat = null; }
  }
  private let() {                                            // A let go: as a finger lifted
    const h = this.held;
    this.held = null;
    if (!h) return;
    if (h.long) clearTimeout(h.long);
    h.acts.up?.();
    if (!h.wasLong) h.acts.press?.();
  }
  /** The right stick, -1 to 1, some sixty times a second while it is pushed. */
  stick(y: number) {
    if (this.gaming()) return;
    const s = this.top(), sc = (s.cur && this.entries.has(s.cur) && this.down(s.cur)) || this.mainScroller(s);
    if (sc) this.scroll(sc, y * 18, false);
  }
}
const inside = (a: Box, b: Box) => { const x = a.x + a.w / 2, y = a.y + a.h / 2; return x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h; };
const far = (a: Box, b: Box) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);

export const LAYER = new Layer();
