import { describe, expect, it } from "vitest";
import { choicesNow, fits, foodOf, MENUS, measuresOf, menuNow, POINTS, REST } from "../src/damagotchi/meals.js";

// THE MEALS (docs/MEALS.md): C-635 the day's choices, C-636 HEALTH, ENERGY and MANA
describe("THE MEALS", () => {
  it("has seven menus of nine, each food with its emoji, gift and line, every id once", () => {
    expect(Object.keys(MENUS).sort()).toEqual(["breakfast", "day", "dessert", "dinner", "evening", "lunch", "morning"]);
    const all = Object.values(MENUS).flat();
    expect(all).toHaveLength(63);
    expect(new Set(all.map((f) => f.id)).size).toBe(63);
    for (const f of all) { expect(f.emoji.length).toBeGreaterThan(0); expect(f.line.length).toBeGreaterThan(0); }
  });

  it("offers by the clock, three a day the same on every device, and DESSERT beside FEED", () => {
    expect(menuNow("feed", new Date("2026-11-30T07:00:00"))).toBe("breakfast");
    expect(menuNow("feed", new Date("2026-11-30T12:00:00"))).toBe("lunch");
    expect(menuNow("feed", new Date("2026-11-30T23:00:00"))).toBe("dinner");
    expect(menuNow("water", new Date("2026-11-30T03:00:00"))).toBe("evening");
    const a = choicesNow(new Date("2026-11-30T08:00:00")), b = choicesNow(new Date("2026-11-30T09:30:00"));
    expect(a.feed.choices.map((f) => f.id)).toEqual(b.feed.choices.map((f) => f.id));
    expect(new Set(a.feed.choices.map((f) => f.id)).size).toBe(3);
    expect(a.dessert.kind).toBe("food");
    expect(a.water.choices.every((f) => f.kind === "drink")).toBe(true);
    expect(fits("feed", a.water.choices[0])).toBe(false);
  });

  it("rests at the middle, and a coffee lifts ENERGY now and takes it back three hours later", () => {
    const t = new Date("2026-11-30T08:00:00");
    expect(measuresOf([], t)).toMatchObject({ health: REST, energy: REST, mana: REST, owed: [] });
    const coffee = foodOf("mo-coffee")!;
    const at = (h: number) => new Date(t.getTime() + h * 3600000);
    const now = measuresOf([{ id: coffee.id, at: t.toISOString() }], at(0.1));
    expect(now.energy).toBeGreaterThan(REST);
    expect(now.owed).toHaveLength(1);
    const crash = measuresOf([{ id: coffee.id, at: t.toISOString() }], at(3.05));
    expect(crash.owed).toHaveLength(0);
    expect(crash.energy).toBeLessThan(REST);
    expect(Math.round(REST + coffee.gives.health * POINTS)).toBeLessThanOrEqual(measuresOf([{ id: coffee.id, at: t.toISOString() }], t).health);
  });
});

import * as core from "../src/core.js";
import { carriedFor } from "../src/damagotchi/carry.js";
import { Store } from "../src/shared/db.js";
import { route } from "../src/routes.js";
import { buildSave } from "./build_save.js";

describe("THE MEALS through the routes (C-635, C-636)", () => {
  it("keeps a meal given with FEED, refuses a drink for it, and the life carries the measures", () => {
    const PHONE = "iphone-widget-0a0b0c", T0 = new Date("2026-11-30T08:00:00");
    const pip = { personality: 0x12345678, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 9, away: true };
    const bytes = buildSave({ player: "ASH", trainerId: 0x00ab1234, slots: [{ counter: 3, party: [pip as any] }] });
    const h: core.Host = { edition: "CONTENT", save: { read: () => bytes, write: () => null } };
    const store = new Store(":memory:");
    carriedFor(store, core.awayNow(h), PHONE);
    const ask = (method: string, path: string, body: unknown = {}) => route(h, store, { method, path, body, deviceId: PHONE }, T0).body as any;
    const m = ask("GET", "/api/meals");
    expect(m.feed.menu).toBe("breakfast");
    expect(m.measures).toMatchObject({ health: REST, energy: REST, mana: REST });
    const pick = m.feed.choices[0];
    ask("POST", "/api/daemon/feed", { meal: pick.id });
    ask("POST", "/api/daemon/feed", { meal: m.water.choices[0].id });   // a drink is not a meal for FEED
    const after = ask("GET", "/api/meals").measures, life = ask("GET", "/api/daemon/life");
    const moved = (["health", "energy", "mana"] as const).filter((k) => pick.gives[k] !== 0);
    expect(moved.some((k) => after[k] !== REST)).toBe(true);
    expect(life.measures).toEqual(after);
    expect(store.lastInteraction()?.kind ?? store.lastInteraction()).not.toBe("meal");
    expect(store.interactionsSince(new Date(0)).filter((i) => i.kind === "meal")).toHaveLength(1);
  });
});
