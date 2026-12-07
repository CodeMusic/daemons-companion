import { describe, expect, it } from "vitest";
import * as core from "../src/core.js";
import { carriedFor, hostNone } from "../src/damagotchi/carry.js";
import { Store } from "../src/shared/db.js";
import { route } from "../src/routes.js";
import { buildSave } from "./build_save.js";

const PHONE = "iphone-widget-0a0b0c", IPAD = "iphone-widget-0d0e0f";
const pip = { personality: 0x12345678, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 9, away: true };
const label = { personality: 0x0000002f, otId: 0x00ab1234, species: 4, nickname: "LABEL", level: 9, away: true };
function home(out = 2) {
  const bytes = buildSave({ player: "ASH", trainerId: 0x00ab1234, slots: [{ counter: 3, party: [pip, label].slice(0, out) as any }] });
  const h: core.Host = { edition: "CONTENT", save: { read: () => bytes, write: () => null } };
  const store = new Store(":memory:");
  const ask = (device: string, kind: string, now: string, body: unknown = {}) =>
    route(h, store, { method: "POST", path: `/api/daemon/${kind}`, body, deviceId: device } as any, new Date(now)).body as any;
  const life = (device: string, now: string) =>
    route(h, store, { method: "GET", path: "/api/daemon/life", deviceId: device } as any, new Date(now)).body as any;
  carriedFor(store, core.awayNow(h), PHONE);
  return { h, store, ask, life };
}
const iso = (local: string) => new Date(local).toISOString();

// C-584: a press kept while the companion was out of reach, sent hours later
describe("a kept press sent late", () => {
  it("is last night's sleep, not a nap that begins at breakfast", () => {
    const { ask } = home();
    ask(PHONE, "sleep", "2026-12-01T07:30:00", { press: "s", at: iso("2026-11-30T22:00:00") });
    const l = ask(PHONE, "wake", "2026-12-01T07:30:01", { press: "w", at: iso("2026-12-01T07:00:00") });
    expect(l.tired).toBe("awake");
    expect(l.rested).toBe(true);
  });
  it("does not put it back to bed when it was woken since on another press", () => {
    const { ask } = home();
    ask(PHONE, "feed", "2026-12-01T07:10:00");
    expect(ask(PHONE, "sleep", "2026-12-01T07:30:00", { press: "s", at: iso("2026-11-30T22:00:00") }).tired).toBe("awake");
  });
  it("is yesterday's meal, not today's", () => {
    const { ask } = home();
    expect(ask(PHONE, "feed", "2026-12-01T07:30:00", { press: "f", at: iso("2026-11-30T19:00:00") }).fed.today).toBe(0);
  });
  it("is now's when it says no time, one to come, one too old, or has no id", () => {
    for (const body of [{ press: "a" }, { press: "a", at: iso("2026-12-02T08:00:00") }, { press: "a", at: iso("2026-11-20T08:00:00") },
                        { press: "a", at: "soon" }, { at: iso("2026-11-30T19:00:00") }, { press: "a", at: iso("2026-12-01T07:59:00") }])
      expect(home().ask(PHONE, "feed", "2026-12-01T08:00:00", body).fed.today).toBe(1);
  });
  it("does not end a night that began after it", () => {
    const { ask, life } = home();
    ask(PHONE, "sleep", "2026-12-01T21:30:00");
    ask(PHONE, "feed", "2026-12-01T22:00:00", { press: "f", at: iso("2026-12-01T18:30:00") });
    expect(life(PHONE, "2026-12-01T22:05:00").tired).toBe("asleep");
  });
  it("sent after the night began, does not take the night's dream", () => {
    const { ask } = home();
    ask(PHONE, "sleep", "2026-12-01T21:00:00");
    ask(PHONE, "sleep", "2026-12-01T21:30:00", { press: "n", at: iso("2026-12-01T14:00:00") });
    expect(ask(PHONE, "wake", "2026-12-02T07:00:00").dream).toBeTruthy();
  });
  it("a moment old, from a phone whose clock is behind, still wakes what another press just put to bed", () => {
    const { ask } = home();
    ask(PHONE, "sleep", "2026-12-01T21:00:00");
    expect(ask(PHONE, "wake", "2026-12-01T21:00:30", { press: "w", at: iso("2026-12-01T20:59:30") }).tired).not.toBe("asleep");
  });
  it("yesterday's TRAINs leave today's its lesson", () => {
    const { ask } = home();
    for (const n of [1, 2, 3]) ask(PHONE, "train", "2026-12-01T08:00:00", { press: `t${n}`, at: iso(`2026-11-30T1${n}:00:00`) });
    expect(ask(PHONE, "train", "2026-12-01T09:00:00").lesson.counted).toBe(true);
  });
});

// C-683: fed on one person's phone, and another's daemon looked fed too
describe("a device that carries no daemon", () => {
  it("feeds the first out, which the app shows there, and no one else's", () => {
    const { h, store, ask, life } = home();
    carriedFor(store, core.awayNow(h), IPAD);               // LABEL
    hostNone(store, PHONE);
    for (let i = 0; i < 3; i++) ask(PHONE, "feed", "2026-12-01T08:00:00");
    expect(life(IPAD, "2026-12-01T08:05:00").fed.today).toBe(0);
    expect(life(PHONE, "2026-12-01T08:05:00").fed.today).toBe(3);
  });
  it("does not show another daemon's cares as its own", () => {
    const { h, store, ask, life } = home();
    carriedFor(store, core.awayNow(h), IPAD);
    hostNone(store, PHONE);
    ask(IPAD, "feed", "2026-12-01T08:00:00");
    expect(life(PHONE, "2026-12-01T08:05:00").fed.today).toBe(0);
  });
  it("tends the only daemon out, carried on another device", () => {
    const { ask, life } = home(1);
    ask(IPAD, "feed", "2026-12-01T08:00:00");
    expect(life(PHONE, "2026-12-01T08:05:00").fed.today).toBe(1);
  });
});

const { hold } = (await import(/* @vite-ignore */ new URL("../../app/platform/press.ts", import.meta.url).pathname)) as
  { hold: (queue: { path: string; body: unknown }[], path: string, body: unknown, now?: Date) => { path: string; body: unknown }[] };
describe("the app's own kept queue", () => {
  it("holds a widget's press once, with its own id and time, however often it is tried out of reach", () => {
    const k = { press: "w-1", at: "2026-12-06T22:00:00Z" };
    let q = hold([], "/api/daemon/feed", k);
    q = hold(q, "/api/daemon/feed", k);
    expect(q).toEqual([{ path: "/api/daemon/feed", body: k }]);
  });
  it("gives the app's own press an id and a time, and two presses two ids", () => {
    const now = new Date("2026-12-06T22:00:00Z");
    const q = hold(hold([], "/api/daemon/feed", {}, now), "/api/daemon/feed", {}, now) as { body: { press: string; at: string } }[];
    expect(q).toHaveLength(2);
    expect(q[0].body.at).toBe(now.toISOString());
    expect(q[0].body.press).not.toBe(q[1].body.press);
  });
  it("leaves what is not a care as it was", () => {
    expect(hold([], "/api/goal", { a: 1 })).toEqual([{ path: "/api/goal", body: { a: 1 } }]);
  });
});
