// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-702: the patch flow's pure part, out of the app's game/rom.ts so it can be tested: a patch that came down is checked
// against the size and SHA-1 published for it, applied, and the ROM it makes checked against the release's own SHA-1.
// The app's words for what went wrong are passed in; nothing is kept unless both checks hold.
import { applyBps } from "./bps.js";
import { sha1 } from "./hash.js";

/** what a patch must be and what it must make (patches.json's Patch, or the hub's testing build) */
export type Expected = { patch: { size: number; sha1: string }; target: { sha1: string } };
export type Words = { damaged: string; wrong: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function makePatched(rom: Uint8Array, patch: Uint8Array, want: Expected, words: Words): Uint8Array {
  if (patch.length !== want.patch.size || !same(sha1(patch), want.patch.sha1)) throw new Error(words.damaged);
  const out = applyBps(rom, patch);
  if (!same(sha1(out), want.target.sha1)) throw new Error(words.wrong);
  return out;
}
