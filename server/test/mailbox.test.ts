// C-569: THE MAILBOX -- THE WIRE's nights into the save at SYNC, and what the telephone played back out. Synthetic saves only.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import P from "../data/profile_layout.json" with { type: "json" };
import { sync } from "../src/api.js";
import { calls, inboxOf, readOutbox, wireFlags, WIRE_FLAGS } from "../src/game/save/mailbox.js";
import { readSlot } from "../src/game/save/reader.js";
import { wireQueue, type Dispatch } from "../src/game/wire.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { buildSave } from "./build_save.js";

const PIP = { personality: 0x12345678, otId: 0x00ab1234, species: 1, nickname: "PIP", level: 12 };
const IN = 30 * 0x1000, OUT = 31 * 0x1000, NOW = new Date(2026, 11, 7, 12);
function game(flags: number[]) {
  const save = buildSave({ player: "ROVER", trainerId: 0x00ab1234, slots: [{ counter: 1, party: [PIP] }, { counter: 2, party: [PIP] }],
    edit: (sb2) => { for (const f of flags) { const n = f - P.flags.daemons_flags_start; sb2[P.sb2.daemons_flags + (n >> 3)] |= 1 << (n & 7); } } });
  const path = join(mkdtempSync(join(tmpdir(), "mailbox-")), "copy.sav");
  writeFileSync(path, save);
  return { path, cfg: { ...DEFAULTS, savePath: path }, store: new Store(":memory:"), read: () => new Uint8Array(readFileSync(path)) };
}
type Game = ReturnType<typeof game>;
const queue = (g: Game, q: Dispatch[]) => g.store.setSetting("wire.queue", JSON.stringify(q));
const left = (g: Game) => wireQueue((k) => g.store.getSetting(k)).map((d) => d.text);
/** the outbox as the game writes it: what was heard, and its events (kind) */
function outbox(g: Game, batchRead: number, kinds: number[]) {
  const s = new Uint8Array(0x1000), v = new DataView(s.buffer);
  v.setUint32(0, 0xb39d, true); v.setUint16(4, 1, true); v.setUint16(6, batchRead, true); v.setUint32(8, 77, true); v.setUint16(12, kinds.length, true);
  let sum = 0;
  kinds.forEach((k, i) => { const at = 16 + (i % 494) * 8; s[at] = k; v.setUint16(at + 2, 0x0400, true); v.setUint32(at + 4, 70 + i, true); });
  for (let i = 0; i < Math.min(kinds.length, 494) * 2; i++) sum = (sum + v.getUint32(16 + 4 * i, true)) >>> 0;
  v.setUint16(14, (sum + (sum >>> 16)) & 0xffff, true);
  const save = g.read(); save.set(s, OUT); writeFileSync(g.path, save);
}
const inbox = (g: Game) => {
  const v = new DataView(g.read().buffer, IN, 0x1000);
  return v.getUint32(0, true) !== 0xb39d ? null : { batch: v.getUint16(6, true), count: v.getUint16(12, true), kind: v.getUint8(20), nights: v.getUint8(21), len: v.getUint8(25) };
};
const go = (g: Game) => (sync(g.cfg, g.store, NOW) as unknown as { wire: { delivered: number; heard: number; calling: boolean } }).wire;
const A: Dispatch = { kind: "line", night: "2026-12-06", text: "It rained here all night." }, B: Dispatch = { kind: "line", night: "2026-12-06", text: "The road was quiet." };

const GOLDEN = { words: "c3e800e6d5dde2d9d800dcd9e6d900d5e0e000e2dddbdce8adff", sector: "9db300000100070000000000010020009b54c55d01010000001ac3e800e6d5dde2d9d800dcd9e6d900d5e0e000e2dddbdce8adff" };

describe("THE MAILBOX at SYNC (C-569)", () => {
  it("is written as the game's reference writer writes it", () => {
    // DAEMONS tools/wire_mailbox.py write COPY --batch 7 --line "1:It rained here all night.", its day 0
    const words = Uint8Array.from(Buffer.from(GOLDEN.words, "hex"));
    const { sector } = inboxOf(7, 0, [{ kind: "line", nightsAgo: 1, words }]);
    expect(Buffer.from(sector.subarray(0, GOLDEN.sector.length / 2)).toString("hex")).toBe(GOLDEN.sector);
    expect(sector.subarray(GOLDEN.sector.length / 2).every((b) => b === 0xff)).toBe(true);
  });
  it("delivers the queue once, keeps it until it is heard, and then lets it go", () => {
    const g = game([WIRE_FLAGS.on]);
    queue(g, [{ ...A, night: "2026-12-03..2026-12-04" }, B]);
    expect(go(g)).toEqual({ delivered: 2, heard: 0, calling: false });
    expect(inbox(g)).toMatchObject({ batch: 1, count: 2, kind: 1, nights: 3 });
    const was = g.read();
    expect(go(g)).toEqual({ delivered: 0, heard: 0, calling: false });       // nothing new: the save is not written again
    expect(g.read()).toEqual(was);
    outbox(g, 1, [1]);
    expect(go(g)).toMatchObject({ delivered: 0, heard: 2 });
    expect(left(g)).toEqual([]);
    expect(inbox(g)!.batch).toBe(1);                                          // heard: the game says there is nothing new
    queue(g, [A]);
    expect(go(g).delivered).toBe(1);
    expect(inbox(g)).toMatchObject({ batch: 2, count: 1 });
    expect(readSlot(g.read(), 0) && readSlot(g.read(), 1)).toBeTruthy();      // the save itself is whole
  });
  it("what comes after a batch was sent is a new batch, with what has not been heard", () => {
    const g = game([WIRE_FLAGS.on]);
    queue(g, [A]); go(g); queue(g, [A, B]);
    expect(go(g).delivered).toBe(2);
    expect(inbox(g)).toMatchObject({ batch: 2, count: 2 });
    outbox(g, 1, [1]);                                                        // an old ack: nothing of batch 2 goes
    expect(go(g).heard).toBe(0);
    expect(left(g)).toEqual([A.text, B.text]);
  });
  it("an older save put back is given the messages again; a batch the game has heard is never reused", () => {
    const g = game([WIRE_FLAGS.on]), old = g.read();
    queue(g, [A]); go(g); writeFileSync(g.path, old); go(g);
    expect(inbox(g)).toMatchObject({ batch: 1, count: 1 });
    const h = game([WIRE_FLAGS.on]);                                          // a companion set up afresh
    outbox(h, 40, [1]); queue(h, [A]); go(h);
    expect(inbox(h)!.batch).toBe(41);
    const w = game([WIRE_FLAGS.on]);
    outbox(w, 65535, [1]); queue(w, [A]); go(w);
    expect(inbox(w)!.batch).toBe(1);
  });
  it("sends nothing to a game with THE WIRE off, and keeps it waiting", () => {
    const g = game([]);
    queue(g, [A]);
    expect(go(g).delivered).toBe(0);
    expect(inbox(g)).toBeNull();
    expect(left(g)).toEqual([A.text]);
  });
  it("a call is said once, whether the outbox or the flag brings it, and the flag is cleared", () => {
    const g = game([WIRE_FLAGS.on, WIRE_FLAGS.calling]);
    outbox(g, 0, [2]);
    expect(go(g).calling).toBe(true);
    expect(wireFlags(g.read())).toEqual({ on: true, calling: false });
    expect(readSlot(g.read(), 0) && readSlot(g.read(), 1)).toBeTruthy();
    expect(go(g).calling).toBe(false);
    outbox(g, 0, [2, 1, 2]);
    expect(go(g).calling).toBe(true);
    expect(go(g).calling).toBe(false);
  });
  it("a broken outbox is not believed, and a full ring is read from its last events", () => {
    const g = game([WIRE_FLAGS.on]);
    queue(g, [A]); go(g); outbox(g, 1, [1]);
    const s = g.read(); s[OUT + 16] ^= 1; writeFileSync(g.path, s);
    expect(go(g).heard).toBe(0);
    outbox(g, 1, Array.from({ length: 500 }, (_, i) => (i === 499 ? 2 : 1)));
    const o = readOutbox(g.read())!;
    expect(o.events.length).toBe(494);
    expect(o.events[493]).toMatchObject({ kind: 2, n: 499 });
    expect(calls(o, 499)).toBe(1);
  });
  it("only as many as fit go, the oldest first; the rest follow", () => {
    const words = new Uint8Array(250).fill(0xbb); words[249] = 0xff;
    const { took } = inboxOf(1, 0, Array.from({ length: 25 }, () => ({ kind: "line" as const, nightsAgo: 1, words })));
    expect(took).toEqual(Array.from({ length: 15 }, (_, i) => i));
    expect(inboxOf(1, 0, [{ kind: "line", nightsAgo: 1, words: new Uint8Array(256) }]).took).toEqual([]);
  });
});
