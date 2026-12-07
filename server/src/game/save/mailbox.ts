// C-290: this file runs on the phone too -- keep it free of Node-only APIs (node:*, fs).
// C-569 (DAEMONS T-630, T-628; docs/wire-spike.md 3, "As built"): THE MAILBOX, the two flash sectors no save slot uses.
//   30  THE INBOX   the companion writes it: THE WIRE's nights, which THE TELEPHONE in BLANCHE plays
//   31  THE OUTBOX  the game writes it: the batch that was heard (the ack), and the calls made
// Format 1, little-endian, after a 4-byte sentinel; DAEMONS tools/wire_mailbox.py is the reference. A .sav is the flash
// chip, sector N at N * 0x1000 (an RTC footer after the last is left alone). The game refuses a bad inbox whole, and
// neither sector is part of the save, so nothing written here can harm it.
import P from "../../../data/profile_layout.json" with { type: "json" };
import { blocks, LAYOUT, newer, readSlot, sectionChecksum, sectionSize, type Layout } from "./reader.js";

const SECTOR = 0x1000, INBOX = 30, OUTBOX = 31, SENTINEL = 0xb39d, FORMAT = 1;
const SPACE = 3968 - 4, BODY = SPACE - 16, RING = Math.floor((SPACE - 12) / 8);
const KIND = { line: 1, rumour: 2, page: 3, gift: 4 } as const;
export type MailKind = keyof typeof KIND;
export type Mail = { kind: MailKind; nightsAgo: number; words: Uint8Array };
const CALLED_OUT = 2;                                      // (1 is LISTENED: the ack says as much)
export const WIRE_FLAGS = { on: P.flags.daemons_flags_start + 0x332, calling: P.flags.daemons_flags_start + 0x334 };   // flags.h: FLAG_WIRE_ON, FLAG_WIRE_CALLING

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
/** whether the file is the whole chip, so has the two sectors */
export const hasMailbox = (save: Uint8Array) => save.length >= (OUTBOX + 1) * SECTOR;
const sectorOf = (save: Uint8Array, n: number) => save.subarray(n * SECTOR, (n + 1) * SECTOR);
/** the sum of the little-endian words, the last one zero-padded */
function wsum(b: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < b.length; i++) s = (s + (b[i] << (8 * (i & 3)))) >>> 0;
  return s;
}

/** The inbox sector for these messages, oldest first, as many as fit; how many it holds. A message whose words the
 *  entry's one-byte length cannot say is passed over (`took` names those that went in) */
export function inboxOf(batch: number, day: number, mail: Mail[]): { sector: Uint8Array; took: number[] } {
  const sector = new Uint8Array(SECTOR).fill(0xff), v = view(sector), took: number[] = [];
  let at = 20;
  mail.forEach((m, i) => {
    if (!m.words.length || m.words.length > 255 || at + 6 + m.words.length > 20 + BODY) return;
    sector.set([KIND[m.kind], Math.max(0, Math.min(255, m.nightsAgo)), 0, 0, 0, m.words.length], at);
    sector.set(m.words, at + 6);
    at += 6 + m.words.length; took.push(i);
  });
  v.setUint32(0, SENTINEL, true); v.setUint16(4, FORMAT, true); v.setUint16(6, batch, true); v.setUint32(8, day, true);
  v.setUint16(12, took.length, true); v.setUint16(14, at - 20, true); v.setUint32(16, wsum(sector.subarray(20, at)), true);
  return { sector, took };
}
export function inboxBatch(save: Uint8Array): number | null {
  if (!hasMailbox(save)) return null;
  const v = view(sectorOf(save, INBOX));
  return v.getUint32(0, true) === SENTINEL && v.getUint16(4, true) === FORMAT ? v.getUint16(6, true) : null;
}
/** the save with this inbox, or the same save when it already holds it */
export function putInbox(save: Uint8Array, sector: Uint8Array): Uint8Array {
  if (sectorOf(save, INBOX).every((b, i) => b === sector[i])) return save;
  const out = save.slice(); out.set(sector, INBOX * SECTOR);
  return out;
}

export type Outbox = { batchRead: number; minutes: number; count: number; events: { kind: number; arg: number; map: number; minutes: number; n: number }[] };
/** what the game wrote: null when there is none, or it does not check */
export function readOutbox(save: Uint8Array): Outbox | null {
  if (!hasMailbox(save)) return null;
  const s = sectorOf(save, OUTBOX), v = view(s);
  if (v.getUint32(0, true) !== SENTINEL || v.getUint16(4, true) !== FORMAT) return null;
  const count = v.getUint16(12, true), kept = Math.min(count, RING), sum = wsum(s.subarray(16, 16 + kept * 8));
  if (((sum + (sum >>> 16)) & 0xffff) !== v.getUint16(14, true)) return null;
  const events: Outbox["events"] = [];
  for (let n = count - kept; n < count; n++) {
    const at = 16 + (n % RING) * 8;
    events.push({ kind: s[at], arg: s[at + 1], map: v.getUint16(at + 2, true), minutes: v.getUint32(at + 4, true), n });
  }
  return { batchRead: v.getUint16(6, true), minutes: v.getUint32(8, true), count, events };
}
export const calls = (o: Outbox, since: number) => o.events.filter((e) => e.kind === CALLED_OUT && e.n >= since).length;

/** THE WIRE's two flags in the save */
export function wireFlags(save: Uint8Array): { on: boolean; calling: boolean } {
  const { sb2 } = blocks(save), has = (f: number) => { const n = f - P.flags.daemons_flags_start; return !!(sb2[P.sb2.daemons_flags + (n >> 3)] & (1 << (n & 7))); };
  return { on: has(WIRE_FLAGS.on), calling: has(WIRE_FLAGS.calling) };
}
/** the call answered: CALLING cleared in the newer slot, its section re-signed */
export function clearCalling(save: Uint8Array, l: Layout = LAYOUT): Uint8Array {
  const a = readSlot(save, 0, l), b = readSlot(save, 1, l), slot = a && (!b || newer(a, b)) ? 0 : 1;
  const out = save.slice(), n = WIRE_FLAGS.calling - P.flags.daemons_flags_start;
  for (let s = 0; s < l.sectors_per_slot; s++) {
    const off = (slot * l.sectors_per_slot + s) * l.sector_size, v = new DataView(out.buffer, off);
    if (v.getUint16(0xff4, true) !== 0) continue;
    out[off + P.sb2.daemons_flags + (n >> 3)] &= ~(1 << (n & 7)) & 0xff;
    v.setUint16(0xff6, sectionChecksum(out.subarray(off, off + l.sector_size), sectionSize(0, l)), true);
  }
  return out;
}
