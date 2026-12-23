// C-222 (docs/LINKS.md): asking to be friends by a touch, the air or a card -- a number from THE COMMONS, used once and
// running out; one home's players asking each other, two homes made to ask as homes, a kid's profile only on the air
// when its guardian has turned players nearby on, and wrong numbers paused.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { makeCommons } from "../src/commons/commons_api.js";
import { Store } from "../src/shared/db.js";
import { KEYS } from "../src/shared/keys.js";
import * as T from "../src/commons/touch.js";
import * as X from "../src/commons/exchange.js";

const servers: Server[] = [];
let commons = "";
beforeAll(async () => {
  const s = makeCommons(new Store(":memory:"), { audiences: { apple: [], google: [] }, rpId: null, origins: [], devSignIn: true });
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", () => r()));
  commons = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
});
afterAll(() => servers.forEach((s) => s.close()));
const call = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(`${commons}${path}`, body === undefined ? { headers } : { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as any };
};
const homeOf = async (name: string) => {
  const r = (await call("/commons/register", { name })).body;
  await call("/commons/approve", { id: r.home.id });
  return { key: r.key as string, id: r.home.id as string };
};
const player = async (home: { key: string }, name: string) => {
  const r = (await call("/commons/player", { name }, { "x-daemons-home": home.key })).body;
  return { home: home.key, token: r.token as string, id: r.player.id as string };
};
const as = (p: { home: string; token: string }) => ({ "x-daemons-home": p.home, "x-daemons-player": p.token });
const x = (p: { home: string; token: string }, name: string, b: unknown = {}) => call(`/commons/x/${name}`, b, as(p));

describe("asking to be friends by a touch (touch.ts)", () => {
  it("one home's players: a touch is read, asked once, and accepted the usual way", async () => {
    const h = await homeOf("Kit House"), kit = await player(h, "KIT"), rover = await player(h, "ROVER");
    expect((await x(kit, "touch", { kind: "wave" })).status).toBe(400);
    const t = (await x(kit, "touch", { kind: "touch" })).body;
    expect(t).toMatchObject({ kind: "touch", number: expect.stringMatching(/^[0-9A-F]{8}$/) });
    expect((await x(kit, "touch/read", { number: t.number })).body.error).toMatch(/your own/);
    expect((await x(rover, "touch/read", { number: t.number })).body).toMatchObject({ kind: "touch", name: "KIT · KIT HOUSE", between: "home", friends: false });
    expect((await x(rover, "touch/yes", { number: t.number.toLowerCase() })).body).toMatchObject({ asked: "home" });
    expect((await x(rover, "touch/yes", { number: t.number })).status).toBe(400);           // one use
    // KIT accepts ROVER's ask as any other: friends both ways
    expect((await x(kit, "befriend", { id: rover.id })).body.friends).toMatchObject([{ id: rover.id }]);
  });

  it("players of two homes: the homes are asked, and only a home accepts", async () => {
    const a = await homeOf("Jun House"), b = await homeOf("Ash House");
    const jun = await player(a, "JUN"), ash = await player(b, "ASH");
    const card = (await x(jun, "touch", { kind: "card" })).body;
    expect(card.number).toMatch(/^[A-Z2-9]{8}$/);
    expect((await x(ash, "touch/read", { number: card.number })).body).toMatchObject({ between: "homes", home: "JUN HOUSE" });
    expect((await x(ash, "touch/yes", { number: card.number })).body).toMatchObject({ asked: "homes", name: "JUN HOUSE" });
    const home = (await call("/commons/home", undefined, { "x-daemons-home": a.key })).body;
    expect(home.asks).toMatchObject([{ name: "ASH HOUSE" }]);
    expect(home.friends).toEqual([]);
  });

  it("the air: a kid's profile only once its guardian turns players nearby on", async () => {
    const g = (await call("/accounts/signin", { provider: "dev", sub: "touch-g" })).body.token as string;
    const auth = { authorization: `Bearer ${g}` };
    const prof = (await call("/accounts/profile", { first: 2, second: 2 }, auth)).body;
    const { code } = (await call("/accounts/device/code", { profile: prof.id }, auth)).body;
    const kid = { "x-daemons-profile": (await call("/accounts/device/join", { code, label: "a watch" })).body.token as string };
    expect((await call("/accounts/x/touch", { kind: "air" }, kid)).body.error).toMatch(/nearby off/);

    const h = await homeOf("Air House"), sky = await player(h, "SKY");
    const air = (await x(sky, "touch", { kind: "air" })).body;
    expect((await call("/accounts/x/touch/read", { number: air.number }, kid)).status).toBe(400);   // off: not even who

    await call("/accounts/profile/controls", { id: prof.id, lobby: "on" }, auth);
    const mine = (await call("/accounts/x/touch", { kind: "air" }, kid)).body;
    expect(mine).toMatchObject({ kind: "air" });
    expect((await x(sky, "touch/read", { number: mine.number })).body).toMatchObject({ between: "profile", name: `${prof.name} #${prof.tag}` });
    expect((await x(sky, "touch/yes", { number: mine.number })).body).toMatchObject({ asked: "profile" });
    // asked, and waiting on the kid's side: its guardian approves friends unless they said otherwise
    const waiting = (await call("/accounts/x/befriend", { id: sky.id }, kid)).body;
    expect(waiting.waiting).toMatchObject([{ name: "SKY · AIR HOUSE" }]);
    expect(waiting.friends).toEqual([]);
  });
});

describe("numbers run out, and wrong ones pause (touch.ts)", () => {
  it("a touch lasts a minute, a fresh one replaces the last, eight wrong numbers wait", () => {
    const store = new Store(":memory:"), t0 = new Date("2026-12-22T12:00:00Z");
    const join = (name: string) => { const r = X.join(store, KEYS, { name }, true, t0); if (X.failed(r)) throw new Error(r.error); return X.playerById(store, r.player.id)!; };
    const a = join("ANNA"), b = join("BEA");
    const at = (ms: number) => new Date(t0.getTime() + ms);
    const one = T.make(store, KEYS, a, "touch", t0) as { number: string };
    expect(T.read(store, KEYS, b, one.number, at(59_000))).toMatchObject({ name: "ANNA" });
    expect(T.read(store, KEYS, b, one.number, at(61_000))).toMatchObject({ error: expect.stringMatching(/run out/) });
    const two = T.make(store, KEYS, a, "touch", at(70_000)) as { number: string }, three = T.make(store, KEYS, a, "touch", at(71_000)) as { number: string };
    expect(T.read(store, KEYS, b, two.number, at(72_000))).toMatchObject({ error: expect.any(String) });
    expect(T.read(store, KEYS, b, three.number, at(72_000))).toMatchObject({ name: "ANNA" });
    for (let i = 0; i < 7; i++) T.read(store, KEYS, b, "00000000", at(80_000));     // with the one above, eight wrong
    expect(T.read(store, KEYS, b, three.number, at(81_000))).toMatchObject({ error: expect.stringMatching(/wait/) });
    const card = T.make(store, KEYS, a, "card", at(0)) as { number: string };
    expect(T.read(store, KEYS, b, card.number, at(WRONG_PAST + 6 * 24 * 3600_000))).toMatchObject({ name: "ANNA" });
  });
});
const WRONG_PAST = T.WRONG_MS + 1;
