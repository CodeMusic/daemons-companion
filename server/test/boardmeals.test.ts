import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

// C-635: a board's FEED or DRINK may carry one of the day's three, as the app's care does
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null });
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
const BOARD = "m5-cardputer-a1b2c3";
const post = (path: string, body: unknown) => fetch(base + path, { method: "POST",
  headers: { "content-type": "application/json", "x-device": BOARD }, body: JSON.stringify(body) });
const get = (path: string) => fetch(base + path, { headers: { "x-device": BOARD } }).then((r) => r.json());

describe("THE MEALS from a board (C-635)", () => {
  it("keeps a meal sent with a board's FEED, and refuses a drink for it", async () => {
    const m = await get("/api/meals");
    const rest = m.measures;
    const food = m.feed.choices.find((f: any) => Object.values(f.gives).some((n: any) => n > 0)) ?? m.feed.choices[0];
    expect((await post("/api/device/interact", { kind: "feed", detail: "device", meal: food.id })).status).toBe(200);
    const fed = (await get("/api/meals")).measures;
    expect([fed.health, fed.energy, fed.mana]).not.toEqual([rest.health, rest.energy, rest.mana]);

    expect((await post("/api/device/interact", { kind: "feed", detail: "device", meal: m.water.choices[0].id })).status).toBe(200);
    expect((await post("/api/device/interact", { kind: "feed", detail: "device", meal: "no-such-food" })).status).toBe(200);
    let after = (await get("/api/meals")).measures;
    expect([after.health, after.energy, after.mana]).toEqual([fed.health, fed.energy, fed.mana]);   // neither was a meal

    // a handheld's way: the meal in the detail, so its outbox, its card and the cable carry it as they are
    expect((await post("/api/device/interact", { kind: "feed", detail: `device meal:${food.id}` })).status).toBe(200);
    after = (await get("/api/meals")).measures;
    expect([after.health, after.energy, after.mana]).not.toEqual([fed.health, fed.energy, fed.mana]);
  });
  it("leaves the rest alone", async () => {
    const before = (await get("/api/meals")).measures;
    await post("/api/device/interact", { kind: "train", detail: "device meal:nothing-here" });
    const after = (await get("/api/meals")).measures;
    expect([after.health, after.energy, after.mana]).toEqual([before.health, before.energy, before.mana]);   // TRAIN takes no meal
  });
});
