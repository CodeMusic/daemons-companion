// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-02: reading a DAEMONS save. Read only -- writing (AWAY, C-10) is save/writer.ts, behind a backup.
//
// A Gen 3 save holds two slots of 14 sectors; each sector is 4 KiB: 3968 bytes of data and a footer (its section id,
// its checksum, a signature, and the save counter). The game writes the two slots in turn, so the newer slot whose
// every section checks out is the save. Everything about the layout comes from data/save_layout.json, which DAEMONS
// exports from the built game -- nothing here is guessed.
import layoutJson from "../../../data/save_layout.json" with { type: "json" };
import speciesJson from "../../../data/species.json" with { type: "json" };
import charmapJson from "../../../data/charmap.json" with { type: "json" };
import itemsJson from "../../../data/items.json" with { type: "json" };
import { levelFromExp } from "./growth.js";

export type Layout = typeof layoutJson;
export const LAYOUT: Layout = layoutJson;

type SpeciesRow = { constant: string; national: number | null; name: string; types: string[]; category: string | null; growth?: number };
const SPECIES = speciesJson as unknown as Record<string, SpeciesRow>;
const CHARS = (charmapJson as { bytes: Record<string, string> }).bytes;
const ITEMS = itemsJson as unknown as Record<string, { name: string; description: string }>;

// C-195: SOUNDINGS (DAEMONS 4.37) -- how a carried daemon is doing, two bits of its flags byte at the exported layout's
// `sounding_shift` (bits 6-7 until the export carries it): 3 doing well, 2 doing fine, 1 quiet today, 0 no signal yet
export type Sounding = 0 | 1 | 2 | 3;
export const soundingShift = (l: Layout) => { const s = (l as Record<string, unknown>).sounding_shift; return typeof s === "number" ? s : 6; };
// C-219 / DAEMONS T-473: a trade's bits, as the exported layout names them (the game lane's calls until it carries them):
// TRADING, the lock while a daemon is in a trade, in the flags byte beside AWAY (bit 3); LOAN and TRADED_IN in the u16 at
// 0x1E, outside the encrypted substructs and the checksum (bit 0 a borrowed daemon, bit 1 one just arrived by trade, which
// the game clears when it finishes it)
const num = (l: Layout, k: string, d: number) => { const v = (l as Record<string, unknown>)[k]; return typeof v === "number" ? v : d; };
// DAEMONS T-474: and bits 2-10 of that u16, the ENGINE species id of the daemon given for this one in the trade (0: none),
// for a pair evolution -- written with TRADED_IN, cleared by the game when it finishes the trade
export const tradeBits = (l: Layout) => ({ trading: 1 << num(l, "trading_bit", 3), at: num(l, "trade_flags_offset", 0x1e),
                                           loan: num(l, "loan_mask", 1), tradedIn: num(l, "traded_in_mask", 2),
                                           partnerShift: num(l, "trade_partner_shift", 2), partnerMask: num(l, "trade_partner_mask", 0x7fc),
                                          gifted: num(l, "gifted_mask", 1 << 11) });   // C-223 / DAEMONS T-492: arrived as a gift

// DAEMONS T-519 (vision 4.40, engine src/daemons_spirits.c): SPIRITS, in the last four free bits of that u16 -- the class in
// bits 12-13 (0 as it is, 1 in good spirits, 2 in low spirits, 3 never written and read as 0) and its lean in 14-15, read
// by class. Together one ladder of twelve rungs, LOW 0 1 2 3 | -2 -1 [0] +1 | GOOD 3 2 1 0 (rung 0 the deepest, 11 settled
// in good spirits). The companion only ever READS these bits (the game lane: never write them); the layout's own names
// once exported, the game's positions until then. The words are the game's summary's, and only these two. DRAFT.
export type SpiritsClass = "as it is" | "good" | "low";
export interface Spirits { class: SpiritsClass; lean: 0 | 1 | 2 | 3; rung: number; words: string | null }
export const spiritsBits = (l: Layout) => ({ shift: num(l, "spirits_shift", 12), mask: num(l, "spirits_mask", 0x3000),
                                             leanShift: num(l, "lean_shift", 14), leanMask: num(l, "lean_mask", 0xc000) });
const MIDDLE_AT = [0, 1, -1, -2];                            // the middle's lean: the middle, a step up, a step down, two down
export function spiritsOf(word: number, l: Layout = LAYOUT): Spirits {
  const b = spiritsBits(l), c = (word & b.mask) >> b.shift, lean = ((word & b.leanMask) >> b.leanShift) as Spirits["lean"];
  if (c === 1) return { class: "good", lean, rung: 11 - lean, words: "In good spirits." };
  if (c === 2) return { class: "low", lean, rung: lean, words: "In low spirits." };
  return { class: "as it is", lean: c === 3 ? 0 : lean, rung: 6 + (c === 3 ? 0 : MIDDLE_AT[lean]), words: null };
}

export interface PartyDaemon {
  slot: number;            // 0-5 in the party
  personality: number;     // with otId, the daemon's identity -- never the slot
  otId: number;
  species: number;         // the game's internal species id
  name: string;            // our name for the species
  nickname: string;
  level: number;
  friendship: number;
  moves: number[];         // its four routines' move ids, 0 for an empty slot (C-18: the streaks)
  heldItem: number;        // C-31: the item it holds, 0 for none -- it goes with it to the device
  exp: number;             // C-24: its experience, from which a boxed daemon's level is read
  metLevel: number;        // C-24: the level it was met at (OPUS's margins: what it has gained since)
  metPlace: number;        // C-762: the map section it was met in (the misc substruct's metLocation)
  metGame: number;         // C-306: the game it was met in (originsInfo bits 7-10: 4 FireRed, CONTENT; 5 LeafGreen, CONTEXT)
  egg: boolean;            // C-306: still an egg (the misc substruct's isEgg)
  holding: string | null;  // that item's name, as the game names it
  away: boolean;           // on the companion's device (T-358)
  asked: boolean;          // the game's half of a send or return, waiting for the app
  sounding: Sounding;      // C-195: how it was doing at the last SYNC that found it away
  spirits: Spirits;        // DAEMONS T-519: in good spirits, as it is, or in low spirits -- read, never written
  // T-849 (ONE MIND part 5): its compact mind as the game keeps it -- the six condition bytes, Substruct0's filler, the
  // five contest ranks (the ribbons word's low 15 bits) and unusedRibbons (INIT, CLOCK); psyche/mind/pack.ts reads them
  mindBytes: { contest: number[]; filler: number; ribbons: number; flags: number };
}

export interface SaveRead {
  slot: "A" | "B";
  counter: number;
  playerName: string;
  trainerId: number;
  party: PartyDaemon[];
}

const FOOTER_ID = 0xff4, FOOTER_CHECKSUM = 0xff6, FOOTER_SIGNATURE = 0xff8, FOOTER_COUNTER = 0xffc;

// How many bytes of each section's data the game checksums (and stores).
export function sectionSize(id: number, l: Layout = LAYOUT): number {
  const d = l.sector_data_size;
  if (id === 0) return l.saveblock2_size;
  if (id >= 1 && id <= 4) return Math.min(d, l.saveblock1_size - (id - 1) * d);
  if (id >= 5 && id <= 13) return Math.min(d, l.storage_size - (id - 5) * d);
  throw new Error(`no section ${id}`);
}

// The game's checksum: the u32 sum of the data, folded into 16 bits.
export function sectionChecksum(data: Uint8Array, size: number): number {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let sum = 0;
  for (let i = 0; i + 4 <= size; i += 4) sum = (sum + v.getUint32(i, true)) >>> 0;
  return ((sum >>> 16) + sum) & 0xffff;
}

export interface Slot { counter: number; sections: Map<number, Uint8Array> }

export function readSlot(save: Uint8Array, index: 0 | 1, l: Layout = LAYOUT): Slot | null {
  const sections = new Map<number, Uint8Array>();
  let counter = -1;
  for (let s = 0; s < l.sectors_per_slot; s++) {
    const off = (index * l.sectors_per_slot + s) * l.sector_size;
    if (off + l.sector_size > save.length) return null;
    const sector = save.subarray(off, off + l.sector_size);
    const v = new DataView(sector.buffer, sector.byteOffset, sector.byteLength);
    if (v.getUint32(FOOTER_SIGNATURE, true) !== l.signature) return null;
    const id = v.getUint16(FOOTER_ID, true);
    if (id >= l.sectors_per_slot || sections.has(id)) return null;
    const size = sectionSize(id, l);
    if (sectionChecksum(sector, size) !== v.getUint16(FOOTER_CHECKSUM, true)) return null;
    sections.set(id, sector.subarray(0, l.sector_data_size));
    counter = v.getUint32(FOOTER_COUNTER, true);
  }
  return sections.size === l.sectors_per_slot ? { counter, sections } : null;
}

// The newer of two valid slots; a counter that wrapped (0xFFFFFFFF then 0) still reads as newer.
export function newer(a: Slot, b: Slot): boolean {
  if (a.counter === 0xffffffff && b.counter === 0) return false;
  if (b.counter === 0xffffffff && a.counter === 0) return true;
  return a.counter >= b.counter;
}

// C-184: the other way -- a name in the game's own characters, padded with 0xFF to its field (a letter it lacks: "?")
const BYTES = new Map(Object.entries(CHARS).map(([hex, ch]) => [ch, parseInt(hex, 16)]));
export function encodeText(s: string, size: number): Uint8Array {
  const out = new Uint8Array(size).fill(0xff);
  [...s].slice(0, size).forEach((ch, i) => { out[i] = BYTES.get(ch) ?? BYTES.get("?") ?? 0xac; });
  return out;
}

export function decodeText(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) {
    if (b === 0xff) break;
    s += CHARS[b.toString(16).toUpperCase().padStart(2, "0")] ?? "?";
  }
  return s;
}

// The four 12-byte substructs come in one of 24 orders, chosen by personality % 24 (G growth, A attacks, E EVs, M misc).
export const ORDERS = ["GAEM", "GAME", "GEAM", "GEMA", "GMAE", "GMEA", "AGEM", "AGME", "AEGM", "AEMG", "AMGE", "AMEG",
                "EGAM", "EGMA", "EAGM", "EAMG", "EMGA", "EMAG", "MGAE", "MGEA", "MAGE", "MAEG", "MEGA", "MEAG"];

// C-482 (DAEMONS T-602): a SHINY, as the game tells one (pokemon.c IsShinyOtIdPersonality: SHINY_ODDS 8 of 65536)
export const shinyOf = (personality: number, otId: number): boolean =>
  (((otId >>> 16) ^ (otId & 0xffff) ^ (personality >>> 16) ^ (personality & 0xffff)) >>> 0) < 8;

// One daemon's record: null for an empty slot, an error for a record whose own checksum fails (a bad egg).
export function readDaemon(rec: Uint8Array, slot: number, l: Layout = LAYOUT): PartyDaemon | null {
  const v = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
  const personality = v.getUint32(0, true), otId = v.getUint32(4, true);
  const flags = rec[l.flags_byte];
  if (!(flags & 0b10)) return null;                         // hasSpecies clear: an empty slot
  const key = (personality ^ otId) >>> 0;
  const secure = new Uint8Array(48);
  const sv = new DataView(secure.buffer);
  for (let i = 0; i < 48; i += 4) sv.setUint32(i, (v.getUint32(32 + i, true) ^ key) >>> 0, true);
  let sum = 0;
  for (let i = 0; i < 48; i += 2) sum = (sum + sv.getUint16(i, true)) & 0xffff;
  if (sum !== v.getUint16(28, true)) throw new Error(`party slot ${slot}: the record's checksum fails`);
  const growth = ORDERS[personality % 24].indexOf("G") * 12;
  const species = sv.getUint16(growth, true);
  const heldItem = sv.getUint16(growth + 2, true);
  const attacks = ORDERS[personality % 24].indexOf("A") * 12;
  const misc = ORDERS[personality % 24].indexOf("M") * 12;
  const moves = [0, 1, 2, 3].map((k) => sv.getUint16(attacks + 2 * k, true));
  const evs = ORDERS[personality % 24].indexOf("E") * 12, ribbons = sv.getUint32(misc + 8, true);
  return {
    slot, personality, otId, species,
    name: SPECIES[String(species)]?.name ?? `#${species}`,
    nickname: decodeText(rec.subarray(8, 18)),
    level: rec.length > l.level_offset ? rec[l.level_offset] : 0,
    friendship: sv.getUint8(growth + 9),
    moves,
    heldItem,
    exp: sv.getUint32(growth + 4, true),                    // C-24: a boxed daemon's level is read from this
    metLevel: sv.getUint16(misc + 2, true) & 0x7f,          // originsInfo's low 7 bits: the level it was met at
    metPlace: sv.getUint8(misc + 1),                        // C-762
    metGame: (sv.getUint16(misc + 2, true) >> 7) & 0xf,     // C-306: its bits 7-10, the game it was met in
    egg: ((sv.getUint32(misc + 4, true) >>> 30) & 1) === 1,  // C-306: the IVs word's bit 30
    holding: heldItem ? ITEMS[String(heldItem)]?.name ?? `item #${heldItem}` : null,
    away: !!(flags & (1 << l.away_bit)),
    asked: !!(flags & (1 << l.asked_bit)),
    sounding: ((flags >> soundingShift(l)) & 3) as Sounding,
    spirits: spiritsOf(v.getUint16(tradeBits(l).at, true), l),
    mindBytes: { contest: [0, 1, 2, 3, 4, 5].map((k) => sv.getUint8(evs + 6 + k)), filler: sv.getUint16(growth + 10, true),
                 ribbons: ribbons & 0x7fff, flags: (ribbons >>> 27) & 0xf },
  };
}

// T-849: the game's clock as DaemonsFeelingsNow (the engine's src/daemons_time.c) reads it, in ten-minute ticks mod
// 65536 -- the cartridge's clock (`clock` 1: days since 2000-01-01, the local date and time) or play time (0: the save's
// hours and minutes, which stand still while the save is closed). A compact mind's stamp is this mod 2048.
export function gameTick(clock: 0 | 1, at: Date, play: { hours: number; minutes: number }): number {
  if (!clock) return Math.floor(((play.hours | 0) * 60 + (play.minutes | 0)) / 10) & 0xffff;
  const y = (at.getFullYear() - 2000) & 0xffff, m = at.getMonth();
  const before = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][m];
  let days = (y * 365 + Math.floor((y + 3) / 4) + before + at.getDate() - 1) & 0xffff;
  if (m > 1 && y % 4 === 0) days = (days + 1) & 0xffff;
  return Math.floor((days * 1440 + at.getHours() * 60 + at.getMinutes()) / 10) & 0xffff;
}

// The save as the game would load it: the newer valid slot, SaveBlock2 (section 0) and SaveBlock1 (sections 1-4, end
// to end). The party reader and the PROFILE (save/profile.ts) both read from here.
export function blocks(save: Uint8Array, l: Layout = LAYOUT) {
  const a = readSlot(save, 0, l), b = readSlot(save, 1, l);
  if (!a && !b) throw new Error("neither save slot is valid -- not a DAEMONS save, or a damaged one");
  const useA = !!a && (!b || newer(a, b));
  const slot = (useA ? a : b)!;
  const sb2 = slot.sections.get(0)!;
  const sb1 = new Uint8Array(l.saveblock1_size);
  for (let id = 1; id <= 4; id++) sb1.set(slot.sections.get(id)!.subarray(0, sectionSize(id, l)), (id - 1) * l.sector_data_size);
  return { useA, slot, sb1, sb2 };
}

export function readSave(save: Uint8Array, l: Layout = LAYOUT): SaveRead {
  const { useA, slot, sb1, sb2 } = blocks(save, l);
  const count = Math.min(sb1[l.party_count_offset], 6);
  const party: PartyDaemon[] = [];
  for (let i = 0; i < count; i++) {
    const off = l.party_offset + i * l.pokemon_size;
    const d = readDaemon(sb1.subarray(off, off + l.pokemon_size), i, l);
    if (d) party.push(d);
  }
  return {
    slot: useA ? "A" : "B",
    counter: slot.counter,
    playerName: decodeText(sb2.subarray(0, 7)),
    trainerId: new DataView(sb2.buffer, sb2.byteOffset).getUint32(0x0a, true),
    party,
  };
}

// C-24: the PC's boxes -- fourteen of thirty, after PokemonStorage's currentBox (one byte, padded to four). A record
// that will not decrypt is skipped rather than failing the whole read: the boxes are for OPUS's margins, not for writing.
export function readBoxes(save: Uint8Array, l: Layout = LAYOUT): (PartyDaemon & { box: number; pos: number })[] {
  const { slot } = blocks(save, l);
  const storage = new Uint8Array(l.storage_size);
  for (let id = 5; id <= 13; id++) {
    const sec = slot.sections.get(id);
    if (sec) storage.set(sec.subarray(0, sectionSize(id, l)), (id - 5) * l.sector_data_size);
  }
  const out: (PartyDaemon & { box: number; pos: number })[] = [];
  for (let i = 0; i < 14 * 30; i++) {
    const off = 4 + i * l.box_pokemon_size;
    try {
      const d = readDaemon(storage.subarray(off, off + l.box_pokemon_size), i, l);
      if (d) out.push({ ...d, box: Math.floor(i / 30), pos: i % 30 });
    } catch { /* a damaged record */ }
  }
  return out;
}

// C-103 (the user, 2026-10-10: "any away daemon should be away even if u put it in the pc in the game"): every daemon
// away, wherever the game keeps it. The away bit is in the record the PC keeps too, and the game never clears it
// (T-358: only the companion does), so one put in a box while it is away is still away. A boxed daemon has no level in
// its record -- it is read from its experience -- and its slot is BOX_SLOT on, past any party slot, so its art is found.
export const BOX_SLOT = 100;
export function readAway(save: Uint8Array, l: Layout = LAYOUT): PartyDaemon[] {
  const party = readSave(save, l).party.filter((d) => d.away);
  const boxed = readBoxes(save, l).filter((d) => d.away && !party.some((p) => p.personality === d.personality))
    .map(({ box, pos, ...d }) => ({ ...d, slot: BOX_SLOT + box * 30 + pos,
                                    level: levelFromExp(SPECIES[String(d.species)]?.growth ?? 0, d.exp) }));
  return [...party, ...boxed];
}
