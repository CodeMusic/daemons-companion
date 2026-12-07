// C-702: the patch flow, hash to patch to the ROM checked -- on a made-up ROM, so it runs anywhere (game.test.ts does
// the real ones, where a machine has them).
import { describe, expect, it } from "vitest";
import { applyBps } from "../src/game/bps.js";
import { crc32, sha1 } from "../src/game/hash.js";
import { makePatched } from "../src/game/patched.js";

const varint = (n: number): number[] => { const out: number[] = []; for (;;) { const x = n & 0x7f; n = Math.floor(n / 128); if (!n) return [...out, 0x80 | x]; out.push(x); n--; } };
const le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24];
const rel = (n: number) => varint(Math.abs(n) * 2 + (n < 0 ? 1 : 0));
const act = (kind: number, len: number) => varint(((len - 1) << 2) | kind);
const bytes = (s: string) => new TextEncoder().encode(s);

const rom = bytes("the player's own game, two hundred bytes or so. ".repeat(4));
const made = bytes(new TextDecoder().decode(rom.subarray(0, 10)) + "DAEMONS!" + new TextDecoder().decode(rom.subarray(4, 9)) + "ababababab");
/** every kind of action: the source read, new bytes, the source copied from elsewhere, and the target copied onto itself */
function patchOf(target = made, meta = ""): Uint8Array {
  const head = [...bytes("BPS1"), ...varint(rom.length), ...varint(made.length), ...varint(meta.length), ...bytes(meta),
    ...act(0, 10), ...act(1, 8), ...bytes("DAEMONS!"), ...act(2, 5), ...rel(4), ...act(1, 2), ...bytes("ab"), ...act(3, 8), ...rel(23),
    ...le(crc32(rom)), ...le(crc32(target))];
  return new Uint8Array([...head, ...le(crc32(new Uint8Array(head)))]);
}
const words = { damaged: "DAMAGED", wrong: "WRONG" };
const want = (p: Uint8Array, target = made) => ({ patch: { size: p.length, sha1: sha1(p) }, target: { sha1: sha1(target) } });

describe("the patch flow (C-702)", () => {
  it("makes the release's ROM, and leaves the player's as it was", () => {
    const p = patchOf(made, "a word of metadata, longer than one hundred and twenty-eight bytes so its size takes two: ".padEnd(300, "x")), before = sha1(rom);
    expect(new TextDecoder().decode(makePatched(rom, p, want(p), words))).toBe(new TextDecoder().decode(made));
    expect(sha1(rom)).toBe(before);
  });
  it("takes the published SHA-1s in either case", () => {
    const p = patchOf(), w = want(p);
    expect(makePatched(rom, p, { patch: { ...w.patch, sha1: w.patch.sha1.toUpperCase() }, target: { sha1: w.target.sha1.toUpperCase() } }, words)).toEqual(made);
  });
  it("refuses a patch that came down short, or changed, before applying it", () => {
    const p = patchOf(), bad = p.slice(); bad[20] ^= 1;
    expect(() => makePatched(rom, p.subarray(0, p.length - 1), want(p), words)).toThrow("DAMAGED");
    expect(() => makePatched(rom, bad, want(p), words)).toThrow("DAMAGED");
  });
  it("refuses a ROM that is not the one the patch is for", () => {
    const p = patchOf(), other = rom.slice(); other[0] ^= 1;
    expect(() => makePatched(other, p, want(p), words)).toThrow(/not the ROM/);
  });
  it("refuses a good patch that makes another release's ROM", () => {
    const p = patchOf();
    expect(() => makePatched(rom, p, want(p, rom), words)).toThrow("WRONG");
  });
  it("refuses a patch whose own checks fail, whatever was published for it", () => {
    expect(() => applyBps(rom, patchOf(rom))).toThrow(/does not check out/);
    const cut = patchOf().slice(); cut[cut.length - 1] ^= 1;
    expect(() => applyBps(rom, cut)).toThrow(/damaged/);
  });
});
