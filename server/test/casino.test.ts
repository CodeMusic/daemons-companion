// C-149: THE CASINO's coins are the save's money -- what a board won or lost waits here until SYNC writes it into the
// married save. On synthetic saves built as the game builds them; never the user's own.
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import P from "../data/profile_layout.json" with { type: "json" };
import { deviceState, makeServer, sync } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { blocks } from "../src/game/save/reader.js";
import { readProfile } from "../src/game/save/profile.js";
import { casinoForCable, casinoPending, casinoSeen, houseTake, parseResult } from "../src/game/casino.js";
import { buildSave } from "./build_save.js";

const KEY = 0x5a3c96e1;   // the save's encryption key: the money is kept XOR it, as the game keeps it
const PIP = { personality: 0x12345678, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 12, away: true };
const LABEL = { personality: 0x0000002f, otId: 0x00ab1234, species: 4, nickname: "LABEL", level: 9 };

function saveFile(money: number) {
  const save = buildSave({ player: "ROVER", trainerId: 0x00ab1234, slots: [{ counter: 1, party: [PIP, LABEL] }, { counter: 2, party: [PIP, LABEL] }],
    edit: (sb2, sb1) => {
      new DataView(sb2.buffer, sb2.byteOffset).setUint32(P.sb2.encryption_key, KEY, true);
      new DataView(sb1.buffer, sb1.byteOffset).setUint32(P.sb1.money, (money ^ KEY) >>> 0, true);
    } });
  const path = join(mkdtempSync(join(tmpdir(), "casino-")), "copy.sav");
  writeFileSync(path, save);
  return { path, cfg: { ...DEFAULTS, savePath: path } };
}
const moneyIn = (path: string) => readProfile(new Uint8Array(readFileSync(path))).money;
const played = (store: Store, delta: number, seq: number, boot = "a1b2", device = "m5-core-36f484", spins = 3) =>
  store.logInteraction("casino", `${delta} ${boot}.${seq} ${device} ${spins}`);

describe("the CASINO's coins (C-149)", () => {
  it("reads the money through the save's key", () => {
    const { path } = saveFile(3120);
    expect(moneyIn(path)).toBe(3120);
    const { sb1 } = blocks(new Uint8Array(readFileSync(path)));
    expect(new DataView(sb1.buffer, sb1.byteOffset).getUint32(P.sb1.money, true)).toBe((3120 ^ KEY) >>> 0);   // never plain
  });

  it("writes a win into the money at SYNC, sealed with the key, and settles it", () => {
    const { path, cfg } = saveFile(3000);
    const store = new Store(":memory:");
    played(store, 500, 1); played(store, -120, 2);
    const r = sync(cfg, store);
    expect(r.casino).toEqual({ won: 380, spins: 6, from: 3000, to: 3380 });
    expect(moneyIn(path)).toBe(3380);
    const { sb1 } = blocks(new Uint8Array(readFileSync(path)));
    expect(new DataView(sb1.buffer, sb1.byteOffset).getUint32(P.sb1.money, true)).toBe((3380 ^ KEY) >>> 0);
    expect(casinoPending(store).delta).toBe(0);                     // written once: the next SYNC has nothing to add
    expect(sync(cfg, store).casino).toBeNull();
    expect(moneyIn(path)).toBe(3380);
  });

  it("takes a loss out of the money", () => {
    const { path, cfg } = saveFile(3000);
    const store = new Store(":memory:");
    played(store, -700, 1);
    expect(sync(cfg, store).casino).toMatchObject({ won: -700, from: 3000, to: 2300 });
    expect(moneyIn(path)).toBe(2300);
  });

  it("never takes the money below 0", () => {
    const { path, cfg } = saveFile(200);
    const store = new Store(":memory:");
    played(store, -900, 1);
    expect(sync(cfg, store).casino).toMatchObject({ won: -900, from: 200, to: 0 });
    expect(moneyIn(path)).toBe(0);
    expect(casinoPending(store).delta).toBe(0);                     // the clamp settles it: it is not owed later
  });

  it("never takes the money above 999999", () => {
    const { path, cfg } = saveFile(999000);
    const store = new Store(":memory:");
    played(store, 5000, 1);
    expect(sync(cfg, store).casino).toMatchObject({ from: 999000, to: 999999 });
    expect(moneyIn(path)).toBe(999999);
  });

  it("counts a report sent twice once", () => {
    const { path, cfg } = saveFile(1000);
    const store = new Store(":memory:");
    played(store, 250, 7); played(store, 250, 7);                   // the outbox tried again: the same boot and seq
    played(store, 250, 7, "c3d4");                                   // a new start of the board counts on its own
    expect(casinoPending(store).delta).toBe(500);
    sync(cfg, store);
    expect(moneyIn(path)).toBe(1500);
    played(store, 250, 7);                                           // a copy that arrives after the SYNC wrote it
    expect(casinoPending(store).delta).toBe(0);
  });

  it("refuses a result its pulls could not come to (C-157)", () => {
    expect(parseResult(1, "49000 a1.1 m5-core-1 1")).not.toBeNull();   // the biggest bet's jackpot, less the bet
    expect(parseResult(1, "49001 a1.1 m5-core-1 1")).toBeNull();
    expect(parseResult(1, "-1000 a1.1 m5-core-1 1")).not.toBeNull();   // the biggest bet, lost
    expect(parseResult(1, "-1001 a1.1 m5-core-1 1")).toBeNull();
    expect(parseResult(1, "500 a1.1 m5-core-1 0")).toBeNull();         // no pulls, no coins
    expect(parseResult(1, "500 a1.1 m5-core-1")).toBeNull();           // nor a report that does not say how many
  });

  it("refuses a result that is not one", () => {
    expect(parseResult(1, "lots a1.1 m5-core-1")).toBeNull();
    expect(parseResult(1, "99999999 a1.1 m5-core-1")).toBeNull();   // past what one report can carry
    expect(parseResult(1, "-40 a1.2 m5-core-1 4")).toEqual({ id: 1, delta: -40, boot: "a1", seq: 2, device: "m5-core-1", spins: 4 });
  });

  it("tells a board its balance, what waits, which of its reports are in it, and the party's other daemons", () => {
    const { cfg } = saveFile(3000);
    const store = new Store(":memory:");
    played(store, 100, 1); played(store, 50, 2); played(store, 10, 9, "a1b2", "t-embed-111111");
    const st = deviceState(cfg, store, new Date(), "m5-core-36f484") as any;
    expect(st.casino).toMatchObject({ money: 3000, pending: 160, balance: 3160, seen: "a1b2.2", friends: [1], table: [] });   // PIP is carried
    expect(st.casino.context.rtp).toBeGreaterThanOrEqual(0.9); expect(st.casino.context.rtp).toBeLessThanOrEqual(1);   // C-158
    expect(st.casino.dress.look).toBeTruthy(); expect(st.casino.dress.colours).toHaveLength(2);   // C-158: one rule for every screen
    expect(casinoSeen(store, "nobody")).toBe("");
  });

  it("leaves a different game's save alone", () => {
    const { path, cfg } = saveFile(3000);
    const store = new Store(":memory:");
    store.marry({ name: "OTHER", trainerId: 1, secretId: 2 });
    played(store, 500, 1);
    expect(sync(cfg, store).casino).toBeNull();
    expect(moneyIn(path)).toBe(3000);
    expect(casinoPending(store).delta).toBe(500);                   // kept for the game it belongs to
  });
});

describe("the CASINO's table (C-151)", () => {
  it("lists our other boards at the reels, by the daemon each carries, and forgets one that got up or went quiet", () => {
    const { cfg } = saveFile(3000);
    const store = new Store(":memory:");
    store.setSetting("carry", JSON.stringify({ "t-deck-aaaaaa": PIP.personality }));
    const now = Date.now();
    store.logInteraction("table", "here t-deck-aaaaaa", new Date(now - 30000));
    store.logInteraction("table", "here m5go-bbbbbb", new Date(now - 200000));      // three minutes ago: gone quiet
    store.logInteraction("table", "here t-embed-cccccc", new Date(now - 40000));
    store.logInteraction("table", "gone t-embed-cccccc", new Date(now - 10000));    // got up
    store.logInteraction("table", "here m5-fire-a708a4", new Date(now - 5000));     // the board asking: never itself
    const st = deviceState(cfg, store, new Date(now), "m5-fire-a708a4") as any;
    expect(st.casino.table).toEqual([{ name: "PIP", device: "t-deck-aaaaaa", species: 1 }]);
  });
});

describe("each device's own settings (C-159)", () => {
  it("keeps a device's own over the shared, clears one given null, and refuses a bad one", async () => {
    const { setOwnSettings, deviceSettings, ownSettings } = await import("../src/core.js");
    const store = new Store(":memory:");
    expect(deviceSettings(store, "t-watch-s3-77bef4").wakeSound).toBe("power");      // the jingle at power-up, by default
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { sound: false, wakeSound: "every", band: 868 })).toMatchObject({ sound: false, wakeSound: "every", band: 433 });
    expect(deviceSettings(store, "t-watch-s3-77bef4").sound).toBe(false);
    expect(deviceSettings(store, "t-deck-09ffa8").sound).toBe(true);                   // another's untouched
    expect(ownSettings(store, "t-watch-s3-77bef4")).toEqual({ sound: false, wakeSound: "every" });   // the band is the companion's
    setOwnSettings(store, "t-watch-s3-77bef4", { sound: null });
    expect(deviceSettings(store, "t-watch-s3-77bef4").sound).toBe(true);
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { volume: 400 })).toBe("volume is 0 to 100");
    // C-162: a watch's own face, the daemon by default
    expect(deviceSettings(store, "t-watch-s3-77bef4").face).toBe("daemon");
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { face: "clock" })).toMatchObject({ face: "clock" });
    expect(deviceSettings(store, "m5-dial-3a1b24").face).toBe("daemon");               // another's untouched
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { face: "sundial" })).toBe("face is one of daemon, clock, virtue, together, orbit, suspend");
    // C-163: the season and the weather on its faces, on by default, a watch's own to turn off
    expect(deviceSettings(store, "t-watch-s3-77bef4").faceSky).toBe(true);
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { faceSky: false })).toMatchObject({ faceSky: false, face: "clock" });
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { faceSky: "yes" })).toBe("faceSky is on or off");
    // C-166: 24 hours by default, a watch's own 12
    expect(deviceSettings(store, "t-watch-s3-77bef4").hours).toBe(24);
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { hours: 12 })).toMatchObject({ hours: 12 });
    expect(setOwnSettings(store, "t-watch-s3-77bef4", { hours: 13 })).toBe("hours is 12 or 24");
  });

  it("gives a device its own settings in its state", () => {
    const { cfg } = saveFile(3000);
    const store = new Store(":memory:");
    store.setSetting("device.m5-fire-a708a4", JSON.stringify({ sound: false }));
    expect((deviceState(cfg, store, new Date(), "m5-fire-a708a4") as any).settings.sound).toBe(false);
    expect((deviceState(cfg, store, new Date(), "t-deck-09ffa8") as any).settings.sound).toBe(true);
  });
});

describe("what THE HOUSE keeps (C-167)", () => {
  it("counts the house's take, net -- settled at a SYNC, and waiting for the next -- with each board's share", () => {
    const { cfg } = saveFile(3000);
    const store = new Store(":memory:");
    played(store, -700, 1); played(store, 200, 1, "beef", "t-watch-s3-77bef4", 4);
    sync(cfg, store);
    played(store, -300, 2, "beef", "t-watch-s3-77bef4", 2);
    expect(houseTake(store)).toEqual({ kept: 500, pending: 300, spins: 9, devices: [
      { device: "m5-core-36f484", take: 700, spins: 3 }, { device: "t-watch-s3-77bef4", take: 100, spins: 6 }] });
    sync(cfg, store);
    expect(houseTake(store)).toMatchObject({ kept: 800, pending: 0 });
  });

  it("is negative while the player is ahead", () => {
    const { cfg } = saveFile(3000);
    const store = new Store(":memory:");
    played(store, 1000, 1);
    sync(cfg, store);
    expect(houseTake(store)).toMatchObject({ kept: -1000, pending: 0 });
  });

  it("keeps only what the money really moved when a SYNC clamps it, at 0 or at 999999", () => {
    const low = saveFile(200), store = new Store(":memory:");
    played(store, -900, 1);
    sync(low.cfg, store);
    expect(houseTake(store).kept).toBe(200);                       // the house took the 200 there was, not the 900 bet
    const high = saveFile(999000), rich = new Store(":memory:");
    played(rich, 5000, 1);
    sync(high.cfg, rich);
    expect(houseTake(rich).kept).toBe(-999);                       // and paid only up to the game's 999999
  });

  it("is in THE HOUSE's listing (GET /api/casino)", async () => {
    const { cfg } = saveFile(3000);
    const server = makeServer({ ...cfg, database: ":memory:" });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      await fetch(base + "/api/device/interact", { method: "POST", headers: { "content-type": "application/json", "x-device": "m5-core-36f484" },
                                                   body: JSON.stringify({ kind: "casino", detail: "-250 a1b2.1 m5-core-36f484 5" }) });
      const house = (await fetch(base + "/api/casino").then((r) => r.json())).house;
      expect(house).toMatchObject({ kept: 0, pending: 250, spins: 5 });
    } finally { server.close(); }
  });
});

describe("THE CASINO down the cable (the hardware session, 2026-10-22: a 4 KB line)", () => {
  it("keeps only what a board draws: the biggest reason, the reel by species", () => {
    const c = { money: 10, context: { luck: 0.1, rtp: 0.955, reasons: [
      { source: "time", effect: 0.1, why: "dawn" }, { source: "weather", effect: -0.4, why: "a storm" }, { source: "season", effect: 0, why: "autumn" }] },
      reel: [{ species: 4, name: "LABEL" }, { species: 7, name: "X" }] };
    expect(casinoForCable(c)).toEqual({ money: 10, context: { luck: 0.1, rtp: 0.955, reasons: [{ source: "weather", effect: -0.4, why: "a storm" }] },
                                        reel: [{ species: 4 }, { species: 7 }] });
    expect(c.context.reasons).toHaveLength(3);                       // the whole kept for everyone else
    expect(casinoForCable(null)).toBeNull();
  });

  it("trims a board's state on ?via=usb only", async () => {
    const { cfg } = saveFile(3000);
    const server = makeServer({ ...cfg, database: ":memory:" });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const get = (q: string) => fetch(base + "/api/device/state" + q, { headers: { "x-device": "m5-core-36f484" } }).then((r) => r.json());
      const [wifi, usb] = [await get(""), await get("?via=usb")];
      expect(wifi.casino.context.reasons.length).toBeGreaterThan(1);
      expect(usb.casino.context.reasons).toHaveLength(1);
      expect(usb.casino.dress).toEqual(wifi.casino.dress);
      // what is trimmed is the casino: the cable's whole state also carries `away`, its way home, which on a day of few reasons
      // (2026-12-22) outweighed the trim
      expect(JSON.stringify(usb.casino).length).toBeLessThan(JSON.stringify(wifi.casino).length);
    } finally { server.close(); }
  });
});
