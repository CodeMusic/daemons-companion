// C-803: THE DAEMON SPEAKS -- which bubble a slot holds, its notes, and what is kept of it
import { describe, expect, it } from "vitest";
import { bubbleInSlot, bubblesAhead, heardWith, markHeard, readHeard, showingAt, slotOf, SLOT_MIN, SYMBOLS, type BubbleInput } from "../src/damagotchi/bubbles.js";

const at = (h: number, m = 0) => new Date(2026, 11, 12, h, m);
const base = (more: Partial<BubbleInput> = {}): BubbleInput => ({
  personality: 123456, nickname: "LOOP", root: 62,
  life: { fed: { today: 3, due: 3 }, watered: { today: 3, due: 3 }, trained: true, tired: "awake", quietDays: 0, companionship: 80 },
  hoursQuiet: 1, sky: "clear", season: "winter", holiday: null, songReady: false, ...more,
});
const day = (i: BubbleInput, from = 6, to = 22) => {
  const out = [];
  for (let s = at(from); s < at(to); s = new Date(s.getTime() + SLOT_MIN * 60000)) { const b = bubbleInSlot(i, s); if (b) out.push(b); }
  return out;
};

describe("bubbles (C-803)", () => {
  it("is the same bubble for the same slot, every time", () => {
    expect(bubbleInSlot(base(), at(10))).toEqual(bubbleInSlot(base(), at(10)));
  });
  it("speaks now and then through the day, never more than three symbols, each with a note on the day's root", () => {
    const bs = day(base());
    expect(bs.length).toBeGreaterThan(5);
    for (const b of bs) {
      expect(b.emoji.length).toBeGreaterThanOrEqual(1);
      expect(b.emoji.length).toBeLessThanOrEqual(3);
      expect(b.notes).toEqual(b.emoji.map((e) => 62 + (SYMBOLS[e]?.semis ?? 0)));
      expect(Date.parse(b.until)).toBeGreaterThan(Date.parse(b.from));
      expect(b.id.startsWith("123456:")).toBe(true);
    }
    expect(bs.some((b) => b.kind === "wish")).toBe(true);
  });
  it("says what it needs only when it is so", () => {
    expect(day(base()).some((b) => b.kind === "need")).toBe(false);
    const hungry = day(base({ life: { ...base().life, fed: { today: 0, due: 2 } } }));
    expect(hungry.some((b) => b.kind === "need" && b.emoji[0] === "🍎")).toBe(true);
  });
  it("misses you after a quiet day", () => {
    expect(day(base({ life: { ...base().life, quietDays: 2 } })).some((b) => b.kind === "lonely")).toBe(true);
  });
  it("asleep, it only dreams", () => {
    const bs = day(base({ life: { ...base().life, tired: "asleep" } }), 0, 24);
    expect(bs.every((b) => b.kind === "dream")).toBe(true);
  });
  it("announces a holiday once that day, with words to say", () => {
    const bs = day(base({ holiday: "Winter Solstice" }), 0, 24).filter((b) => b.kind === "announce");
    expect(bs).toHaveLength(1);
    expect(bs[0].emoji[0]).toBe("📣");
    expect(bs[0].text).toMatch(/Winter Solstice/);
  });
  it("now and then has something to say aloud", () => {
    const any = [1, 2, 3, 4, 5, 6, 7, 8].some((p) => day(base({ personality: p })).some((b) => b.kind === "speak" && !!b.text));
    expect(any).toBe(true);
  });
  it("lists the one showing now first, then those to come", () => {
    const bs = bubblesAhead(base(), at(12, 5), 3);
    for (let k = 1; k < bs.length; k++) expect(Date.parse(bs[k].from)).toBeGreaterThan(Date.parse(bs[k - 1].from));
    expect(bs.every((b) => Date.parse(b.until) > at(12, 5).getTime())).toBe(true);
    expect(slotOf(at(12, 5)).getTime()).toBe(at(12, 0).getTime());
    const b = bs[0];
    expect(showingAt(b, new Date(Date.parse(b.from) + 1000))).toBe(true);
  });
  it("keeps what it said once, newest first, with what became of it", () => {
    const [a, b] = bubblesAhead(base(), at(9), 8);
    let heard = heardWith([], a, at(9));
    heard = heardWith(heard, a, at(9, 1));
    expect(heard).toHaveLength(1);
    heard = heardWith(heard, b, at(10));
    expect(heard[0].id).toBe(b.id);
    heard = markHeard(heard, a.id, "closed");
    expect(heard.find((x) => x.id === a.id)?.closed).toBe(true);
    expect(readHeard(JSON.stringify(heard))).toEqual(heard);
    expect(readHeard("nonsense")).toEqual([]);
  });
});

import * as core from "../src/core.js";
import { carriedFor } from "../src/damagotchi/carry.js";
import { Store } from "../src/shared/db.js";
import { route } from "../src/routes.js";
import { buildSave } from "./build_save.js";

describe("the bubbles' requests (C-803)", () => {
  const pip = { personality: 0x2468ace0, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 9, exp: 1000, away: true };
  const bytes = buildSave({ player: "ASH", trainerId: 0x00ab1234, slots: [{ counter: 3, party: [pip] }] });
  const h: core.Host = { edition: "CONTENT", save: { read: () => bytes, write: () => null } };
  const ask = (store: Store, method: string, path: string, now: Date, body: object = {}) =>
    route(h, store, { method, path, body, deviceId: "iphone-widget-0a0b0c" }, now);
  it("shows the bubble now, keeps it in the history, and closes it", () => {
    const store = new Store(":memory:");
    carriedFor(store, core.awayNow(h), "iphone-widget-0a0b0c");
    let now: Date | null = null, shown: any = null;
    for (let m = 0; m < 24 * 60 && !shown; m += 5) {
      const t = new Date(2026, 11, 12, 0, m), r = ask(store, "GET", "/api/daemon/bubble", t).body as any;
      if (r.now) { now = t; shown = r.now; }
    }
    expect(shown).not.toBeNull();
    expect(shown.kind).not.toBe("speak");                          // a phone alone has no voice: no speech key
    const heard = (ask(store, "GET", "/api/daemon/bubbles", now!).body as any).heard;
    expect(heard[0].id).toBe(shown.id);
    expect(ask(store, "POST", "/api/daemon/bubble/close", now!, { id: shown.id }).status).toBe(200);
    expect((ask(store, "GET", "/api/daemon/bubble", now!).body as any).now?.id).not.toBe(shown.id);
    expect((ask(store, "GET", "/api/daemon/bubbles", now!).body as any).heard[0].closed).toBe(true);
    expect(ask(store, "POST", "/api/daemon/bubble/close", now!, { id: "nope" }).status).toBe(404);
  });
});

describe("never pestering (C-803)", () => {
  it("says a need about two hours apart at most", () => {
    for (const p of [1, 2, 3, 1507599514]) {
      const i = base({ personality: p, life: { ...base().life, fed: { today: 0, due: 3 } } });
      const needs = day(i).filter((b) => b.kind === "need").map((b) => Date.parse(b.from));
      for (let k = 1; k < needs.length; k++) expect(needs[k] - needs[k - 1]).toBeGreaterThanOrEqual(85 * 60000);
    }
  });
});

import { newsWith, readNews } from "../src/damagotchi/bubbles.js";
describe("news given (C-803)", () => {
  it("is announced in the first slot that leaves ten minutes to voice it", () => {
    const given = at(13, 41), news = newsWith([], "  The new song is out.  ", given);
    expect(readNews(JSON.stringify(news))[0].text).toBe("The new song is out.");
    const b = bubbleInSlot(base({ news }), at(14, 0));
    expect(b?.kind).toBe("announce");
    expect(b?.text).toBe("The new song is out.");
    expect(bubbleInSlot(base({ news }), at(13, 20))?.kind).not.toBe("announce");
    expect(newsWith(news, "   ", given)).toBe(news);
  });
});
