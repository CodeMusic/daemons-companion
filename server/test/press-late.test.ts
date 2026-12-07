import { describe, expect, it } from "vitest";
import * as core from "../src/core.js";
import { carriedFor, hostNone } from "../src/damagotchi/carry.js";
import { Store } from "../src/shared/db.js";
import { route } from "../src/routes.js";
import { buildSave } from "./build_save.js";

const PHONE = "iphone-widget-0a0b0c", IPAD = "iphone-widget-0d0e0f";
const pip = { personality: 0x12345678, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 9, away: true };
const label = { personality: 0x0000002f, otId: 0x00ab1234, species: 4, nickname: "LABEL", level: 9, away: true };
function home() {
  const bytes = buildSave({ player: "ASH", trainerId: 0x00ab1234, slots: [{ counter: 3, party: [pip as any, label as any] }] });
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
                        { press: "a", at: "soon" }, { at: iso("2026-11-30T19:00:00") }])
      expect(home().ask(PHONE, "feed", "2026-12-01T08:00:00", body).fed.today).toBe(1);
  });
  it("does not end a night that began after it", () => {
    const { ask, life } = home();
    ask(PHONE, "sleep", "2026-12-01T21:30:00");
    ask(PHONE, "feed", "2026-12-01T22:00:00", { press: "f", at: iso("2026-12-01T18:30:00") });
    expect(life(PHONE, "2026-12-01T22:05:00").tired).toBe("asleep");
  });
});

// C-683: fed on one person's phone, and another's daemon looked fed too
describe("a care from a device that carries no daemon", () => {
  it("feeds no one else's", () => {
    const { h, store, ask, life } = home();
    carriedFor(store, core.awayNow(h), IPAD);
    hostNone(store, PHONE);
    for (let i = 0; i < 3; i++) ask(PHONE, "feed", "2026-12-01T08:00:00");
    expect(life(IPAD, "2026-12-01T08:05:00").fed.today).toBe(0);
  });
});
