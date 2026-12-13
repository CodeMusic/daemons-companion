// T-849 (ONE MIND part 5): SEND carries the game's mind to the companion, CALL HOME carries it back -- on synthetic saves
// built as the game builds them. Never the user's own save.
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sync } from "../src/api.js";
import { daemonState, natureOfSpecies } from "../src/core.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { gameTick, readSave } from "../src/game/save/reader.js";
import { DEFAULT_CONFIG, mindNew, mindPack, mindUnpack, type Nature } from "../src/psyche/mind/index.js";
import { FROM_THE_GAME, seedFrom, seedOf } from "../src/psyche/mindseed.js";
import { stateOf } from "../src/psyche/mindfeed.js";
import { buildSave, type DaemonSpec } from "./build_save.js";

const T0 = new Date(2026, 11, 13, 10, 0, 0);
const MIN = 60_000;
const NATURE = natureOfSpecies(1) as Nature;
const PIP = { personality: 0x12345678, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 12 };
const LABEL = { personality: 0x0000002f, otId: 0x00ab1234, species: 4, nickname: "LABEL", level: 9 };

/** A glad daemon's record, as the part 4 game stamps it on play time (tick 0), FEEBAS's bit and the filler's bit 0 set. */
function gladRecord(glad = 8) {
  const m = mindNew(NATURE, T0.getTime());
  m.m.glad = { v: glad, at: T0.getTime() };
  m.drift = { ...m.drift, N: 2 };   // and a drift the game gave it
  return { ...mindPack(m, T0.getTime(), 0, DEFAULT_CONFIG, { beautyTop: 1, fillerBit0: 1 }), flags: 1 };   // INIT, play time
}

function saveFile(party: DaemonSpec[]) {
  const save = buildSave({ player: "ROVER", trainerId: 0x00ab1234, slots: [{ counter: 1, party }, { counter: 2, party }] });
  const path = join(mkdtempSync(join(tmpdir(), "mindtravel-")), "copy.sav");
  writeFileSync(path, save);
  return { path, cfg: { ...DEFAULTS, savePath: path } };
}
const pipOf = (path: string) => readSave(new Uint8Array(readFileSync(path))).party.find((d) => d.personality === PIP.personality)!;

describe("the game's clock, as the companion works it (T-849)", () => {
  it("counts ten-minute ticks from 2000-01-01 on the cartridge's clock, mod 65536", () => {
    expect(gameTick(1, new Date(2000, 0, 1, 0, 0), { hours: 0, minutes: 0 })).toBe(0);
    expect(gameTick(1, new Date(2000, 0, 2, 0, 19), { hours: 0, minutes: 0 })).toBe(145);
    expect(gameTick(1, new Date(2026, 11, 13, 10, 35), { hours: 0, minutes: 0 })).toBe(41199);   // worked by hand
  });
  it("counts play time's hours and minutes, which stand still while the save is closed", () => {
    expect(gameTick(0, T0, { hours: 12, minutes: 34 })).toBe(75);
  });
});

describe("the seed (SEND)", () => {
  it("reads as the game read it, then fades on the companion; its strongest feeling is from the game", () => {
    const seed = seedFrom(gladRecord(), NATURE, 0, T0.getTime())!;
    expect(seed.mind.causes[0]?.why).toBe(FROM_THE_GAME);
    const now = stateOf(NATURE, [], T0, DEFAULT_CONFIG, seed), hour = stateOf(NATURE, [], new Date(T0.getTime() + 60 * MIN), DEFAULT_CONFIG, seed);
    expect(now.mood.glad).toBeCloseTo(8, 5);
    expect(hour.mood.glad).toBeCloseTo(now.base.glad + (8 - now.base.glad) * 0.75, 5);
  });
  it("is none for a record that holds no mind (a build from before part 4)", () => {
    expect(seedFrom({ contest: [0, 0, 0, 0, 0, 0], filler: 0, ribbons: 0, flags: 0 }, NATURE, 0, T0.getTime())).toBeNull();
  });
});

describe("SEND and CALL HOME carry the mind (T-849)", () => {
  it("a daemon sent, then called home ten minutes later, comes back feeling what it felt, faded by ten minutes", () => {
    const store = new Store(":memory:");
    const mind = gladRecord();
    const sent = saveFile([{ ...PIP, asked: true, mind }, LABEL]);
    sync(sent.cfg, store, T0);
    expect(seedOf((k) => store.getSetting(k), PIP.personality)).not.toBeNull();
    expect(daemonState(store, T0, PIP.personality, 1).mood.glad).toBeCloseTo(8, 5);

    const later = new Date(T0.getTime() + 10 * MIN);
    const home = saveFile([{ ...PIP, away: true, asked: true, mind }, LABEL]);   // the game's next save: asked home
    sync(home.cfg, store, later);
    const back = pipOf(home.path);
    expect(back.away).toBe(false);
    expect(seedOf((k) => store.getSetting(k), PIP.personality)).toBeNull();           // let go
    expect(back.mindBytes.contest[1] & 0x80).toBe(0x80);                              // FEEBAS's bit kept
    expect(back.mindBytes.filler & 1).toBe(1);                                         // the filler's own bit kept
    expect(back.mindBytes.flags & 3).toBe(1);                                          // INIT, play time's clock
    const read = mindUnpack(back.mindBytes, NATURE, 0, later.getTime(), DEFAULT_CONFIG);
    expect(read.m.glad.v).toBe(8);                                                     // 7.9 and change, to whole points
    expect(read.drift.N).toBe(2);                                                      // drift goes both ways
  });

  it("a save from a build before part 4 is read and written exactly as before: no seed, no mind bytes", () => {
    const store = new Store(":memory:");
    const sent = saveFile([{ ...PIP, asked: true }, LABEL]);
    sync(sent.cfg, store, T0);
    expect(seedOf((k) => store.getSetting(k), PIP.personality)).toBeNull();
    const home = saveFile([{ ...PIP, away: true, asked: true }, LABEL]);
    sync(home.cfg, store, new Date(T0.getTime() + 10 * MIN));
    expect(pipOf(home.path).mindBytes).toEqual({ contest: [0, 0, 0, 0, 0, 0], filler: 0, ribbons: 0, flags: 0 });
  });
});
