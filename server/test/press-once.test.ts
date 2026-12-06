import { describe, expect, it } from "vitest";
import * as core from "../src/core.js";
import { carriedFor } from "../src/damagotchi/carry.js";
import { Store } from "../src/shared/db.js";
import { route } from "../src/routes.js";
import { buildSave } from "./build_save.js";

// C-738: a widget press sent twice -- its first answer lost -- is counted once
describe("a kept press, counted once", () => {
  it("counts a press id once, and a press without one every time", () => {
    const PHONE = "iphone-widget-0a0b0c", T0 = new Date("2026-11-30T08:00:00");
    const pip = { personality: 0x12345678, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 9, away: true };
    const bytes = buildSave({ player: "ASH", trainerId: 0x00ab1234, slots: [{ counter: 3, party: [pip as any] }] });
    const h: core.Host = { edition: "CONTENT", save: { read: () => bytes, write: () => null } };
    const store = new Store(":memory:");
    carriedFor(store, core.awayNow(h), PHONE);
    const feed = (body: unknown) => route(h, store, { method: "POST", path: "/api/daemon/feed", body, deviceId: PHONE }, T0);
    const fed = (r: { body: unknown }) => (r.body as any).fed.today as number;
    expect(fed(feed({ press: "a1" }))).toBe(1);
    const again = feed({ press: "a1" });
    expect(again.status).toBe(200);
    expect(fed(again)).toBe(1);
    expect(fed(feed({ press: "b2" }))).toBe(2);
    expect(fed(feed({}))).toBe(3);
  });
});
