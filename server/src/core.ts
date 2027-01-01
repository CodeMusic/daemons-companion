// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-111: the companion's own logic, wherever it runs. Everything here reads and writes through a Store and a SaveFile, so
// the server (api.ts, over Node's SQLite and the save on disk) and a phone hosting on its own (app/platform/local.ts, over
// expo-sqlite and the save Delta shared through Files) run the same rules. Nothing here may import Node.
import { DREAM_VARS, dreamsOf, dreamVars, freshDream } from "./damagotchi/dreams.js";
import { findAsked, lostOf } from "./where.js";   // C-675: LOST
import { den } from "./damagotchi/dens.js";
import weekJson from "../data/week.json" with { type: "json" };
import speciesJson from "../data/species.json" with { type: "json" };
import type { Store } from "./shared/store.js";
import { gameTick, readAway, readBoxes, readSave, type Sounding } from "./game/save/reader.js";
import { savedUnity } from "./library/unity.js";            // C-312: the aurora waits on the mending
import { conjugateLight } from "./psyche/aurora.js";       // C-312: and both lines on the other edition's daemon
import { readProfile } from "./game/save/profile.js";
import { HOUSE_AT, syncSave } from "./game/save/writer.js";
import { wireSync } from "./game/wire.js";   // C-569: THE MAILBOX
import { firstSight, HERMETIC_FLAG, readHermetic, spellcraftToWrite } from "./library/hermetic.js";   // C-238
import { halloweenView } from "./psyche/halloween.js";   // C-240
import { season } from "./psyche/seasons.js";
import { gameRoutines } from "./paint.js";
import { deviceDay, PALETTES, type Palette } from "./psyche/days.js";
import { castsForDevice } from "./devices/broadcast.js";   // C-134
import { life, type Life } from "./damagotchi/life.js";
import { feelingsOf } from "./psyche/feelings.js";
import { mindOf, stateOf } from "./psyche/mindfeed.js";   // T-831: ONE MIND, replayed from the log
import { keepSeed, letSeedGo, seedFrom, seedOf } from "./psyche/mindseed.js";   // T-849: SEND and CALL HOME carry the mind
import { DEFAULT_CONFIG, mindPack } from "./psyche/mind/index.js";
import type { Nature, State } from "./psyche/mind/index.js";
import { drawnAs, expressionFor, faceOf } from "./damagotchi/expressions.js";
import { companionId, noteFor } from "./devices/cards.js";
import { expFor, levelFromExp } from "./game/save/growth.js";
import { tradeLocks, tradesToWrite, tradesWritten } from "./game/tradelink.js";   // C-219
import { giftOf, giftToWrite, giftWritten, HANDSHAKE, offerGift } from "./damagotchi/gift.js";
import { bondAdd, bondOf, bondScore, bondSeen, evolvedOf, evolutionWritten, judgeEvolution, AT_HOME } from "./damagotchi/evolve.js";
import { lesson, shareOf, shinyOf, songOf, SONGS, TRAINS_A_DAY, triedFor, triesOf, type Lesson } from "./damagotchi/ownsong.js";   // C-418; C-482: shinyOf
import { howOf, type How } from "./psyche/songstyle.js";   // T-831: SONGS OF THE MIND
import { fnv } from "./psyche/sleepsound.js";
import { carriedFor } from "./damagotchi/carry.js";
import { bubblesAhead, heardWith, markHeard as markBubble_, newsWith, readNews, readHeard, showingAt, type Bubble, type BubbleInput, type Heard } from "./damagotchi/bubbles.js";   // C-803
import { validDeviceId } from "./devices/deviceid.js";
import { shareCare, togetherView } from "./devices/household.js";
import { askedOf } from "./game/battles.js";   // C-328   // C-327
import { SharedNetworks } from "./devices/networks.js";
import { casinoPending, clampMoney, coinsFor, houseTake, tableFor } from "./game/casino.js";   // C-149, C-151, C-167
import { casinoContext, casinoDress, reelSpecies, weatherNow } from "./psyche/context.js";   // C-158
import { holiday } from "./psyche/holidays.js";                 // C-149
import { readIndex } from "./game/save/index.js";
import { readPlay } from "./game/save/play.js";            // T-426: the instrument, on the boards with keys
import { readSubtle } from "./game/save/subtle.js";
import { maskOf, senseFor, virtueHeldToday, type Sense } from "./psyche/intuition.js";   // C-203: THE SUBTLE LAYER on the boards; C-357: THE MASK
import { drowsyFrom, thrived, thriveOf } from "./damagotchi/thrive.js";   // C-207: the daemon looks how the week has gone
import { careworn, withCare } from "./damagotchi/care.js";   // C-266: the care group -- its girth, its eyes, its sadness
import { glassForDevice, isGlass } from "./devices/glass.js";   // C-262: what a T-Glass shows
import { toneOf } from "./damagotchi/spirits.js";   // C-296: the tone is part of what a picture is
import type { Spirits } from "./game/save/reader.js";
import { genderOf } from "./psyche/gender.js";   // C-359
import { SHORT } from "@daemons/praxis";   // C-430: an entry is an item's short title
import { ruleOf, type DaemonGets } from "./lifemanagement/goals.js";        // C-430: what a finish gives the daemon

// the key a device files a daemon's picture under: changes when the picture would -- its species, its moves (the
// streaks), and (C-296) its spirits' tone, left off when there is none so every key before it is unchanged
export const artKeyOf = (d: { species: number; moves: number[]; spirits?: Spirits | null }) => {
  const t = toneOf(d.spirits);
  return `${d.species}-${d.moves.join(".")}${t ? `~${t.toFixed(1)}` : ""}`;
};

const SPECIES = speciesJson as unknown as Record<string, any>;

// The save the companion answers: its bytes, or null when there is none yet; write keeps a copy of the save as it was
// first and returns where (or null), then writes the new one.
export interface SaveFile { read(): Uint8Array | null; write(bytes: Uint8Array, now: Date): string | null }
export type Edition = "CONTENT" | "CONTEXT";
export interface Host { edition: Edition; save: SaveFile }

export function today(h: Host, store: Store, now = new Date()) {
  const day = weekJson.days[now.getDay()];               // Sunday first, as the game keeps it
  // the LOCAL date, as the day and the season are read: toISOString() is UTC, and west of Greenwich it names tomorrow by evening
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, "0")).join("-");
  return { date, edition: h.edition, day, season: season(h.edition, now),
           next: store.nextStep() };
}


// C-21 / C-22: the one SYNC. The first save synced is the app's game (its trainer's name and full ID, which never
// change). On that save: answer the requests (any number away, C-80), set LINKED so the game shows SEND, and settle an
// emergency return -- written only if something changed, after a backup, with the game closed. On any other save:
// nothing is written; the app shows it, and says it belongs to a different game.
// C-261: one thing a SYNC brought to the companion or the save -- RECEIVED shows each (the app's received.tsx)
// own: C-641, one's own daemon back from THE HOARD (no trade)
export type Arrival = { kind: "sent" | "trade" | "gift" | "item" | "companion" | "own"; nickname: string; species: number; slot?: number;
                        where?: "party" | "box" | "bag" | "pc"; count?: number; from: string | null };
export function sync(h: Host, store: Store, now = new Date()) {
  const file = h.save.read();
  if (!file) throw new Error("no save is configured (savePath in config.json)");
  const p = readProfile(file);
  const game = { name: p.name, trainerId: p.trainerId, secretId: p.secretId };
  let married = store.married();
  const firstSave = !married;
  if (!married) { store.marry(game); married = game; }
  const sameGame = married.name === game.name && married.trainerId === game.trainerId && married.secretId === game.secretId;
  if (!sameGame)
    return { sameGame, firstSave, married, received: [], returned: [], refused: [], firstLink: false, recalledSeen: false, backup: null,
             met: { companions: 0, newlySeen: 0, friendship: null }, grew: null, casino: null, player: game.name, arrivals: [] as Arrival[] };
  // C-15: what was met nearby since the last SYNC -- each species seen; +1 friendship for each companion met in a day
  // (the beacon's id changes hourly, so it is counted per hour seen), at most +5 a day. Small, as everything is (PLAN 7).
  const applied = Number(store.getSetting("met.applied") ?? 0);
  const meetings = store.meetingsAfter(applied);
  const perDay = new Map<string, Set<string>>();
  const seen: number[] = [];
  for (const m of meetings) {
    const [species, peer] = (m.detail ?? "").split(" ");
    const nat = SPECIES[species]?.national;
    if (nat) seen.push(nat);
    const day = m.at.slice(0, 10);
    if (!perDay.has(day)) perDay.set(day, new Set());
    perDay.get(day)!.add(peer ?? m.at);
  }
  const friendshipGain = [...perDay.values()].reduce((n, peers) => n + Math.min(5, peers.size), 0);
  // C-45: the experience a daemon gained here, written when it is home -- every party daemon with some waiting is
  // offered, and the first of them home is written (C-80: with a daemon in each device, the first waiting may still be out)
  const grow: { personality: number; exp: number }[] = [], growLast = new Map<number, number>();
  for (const d of readSave(file).party) {
    const p = pendingExp(store, d.personality);
    if (p.exp > 0) { grow.push({ personality: d.personality, exp: p.exp }); growLast.set(d.personality, p.last); }
  }
  // C-149: what the CASINO won or lost on the boards since the last SYNC, into the money
  const casino = casinoPending(store);
  // C-167: and what the house has kept, into the save's own count (DAEMONS T-427): what it will have kept after this SYNC
  // less what this companion has already added to the save -- so the first SYNC that finds the field brings the history
  const houseAfter = houseTake(store).kept - (clampMoney(p.money + casino.delta) - p.money);
  const house = HOUSE_AT != null ? houseAfter - Number(store.getSetting("casino.house.written") ?? 0) : 0;
  // C-184: what evolved on the devices, written for each daemon that is home
  const evolve = readSave(file).party.flatMap((d) => { const e = evolvedOf(store, d.personality); return e ? [{ personality: d.personality, species: e.to, from: e.from }] : []; });
  const gift = giftToWrite(store, h.edition) ?? undefined;     // C-185: HANDSHAKE, once, into the PC, already away
  const dream = dreamVars(store);                              // C-200: the last dream, for the game (T-462)
  const trade = tradesToWrite(store, game);                     // C-219: what the exchange sent this game (tradelink.ts)
  // C-223: a dream of a daemon being given away is not told to the game (its ITS DREAMS line would name one gone)
  if (dream && dream.personality !== null && trade.some((t) => t.give && t.out >>> 0 === dream.personality! >>> 0)) dream.vars[DREAM_VARS.dream] = 0;
  // T-849 (ONE MIND part 5, CALL HOME): each daemon here from the game (it has a seed) carries the mind it has now home,
  // packed on the clock its record is stamped by; the writer writes it only if it is answered home this SYNC
  const mindTick = (clock: 0 | 1) => gameTick(clock, now, p.playTime);
  const minds = readSave(file).party.filter((d) => d.away && seedOf((k) => store.getSetting(k), d.personality)).map((d) => {
    const clock = ((d.mindBytes.flags >> 1) & 1) as 0 | 1, who = d.personality >>> 0;
    const mind = mindOf(natureOfSpecies(d.species), store.interactionsSince(new Date(now.getTime() - 14 * 86400000), who), now, DEFAULT_CONFIG,
                        seedOf((k) => store.getSetting(k), who));
    return { personality: who, packed: mindPack(mind, now.getTime(), mindTick(clock), DEFAULT_CONFIG, { beautyTop: 0, fillerBit0: 0 }), clock };
  });
  const r = syncSave(file, { link: true, met: { seen, friendship: friendshipGain }, grow, money: casino.delta, house, evolve, gift, minds,
                              sounding: soundingOf(daemonLife(store, now)), vars: dream?.vars, trade, locks: tradeLocks(store, game),
                              spellcraft: spellcraftToWrite(store, file) ? HERMETIC_FLAG : undefined });   // C-238
  // C-569: THE WIRE's nights into the save's mailbox, and what THE TELEPHONE played taken out of the queue
  const wire = wireSync((k) => store.getSetting(k), (k, v) => store.setSetting(k, v), r.save, today(h, store, now).date);
  const backup = r.changed || wire.save !== r.save ? h.save.write(wire.save, now) : null;   // a copy of the save as it was goes beside it first
  // only once the save holds them: what was met, and what was grown, are written -- together (C-157), so a SYNC never
  // records one as applied and not another (the save itself is a file: it is written, whole, just before)
  store.together(() => {
    if (meetings.length) store.setSetting("met.applied", String(meetings[meetings.length - 1].id));
    if (r.grew) store.setSetting(`exp.applied.${r.grew.personality}`, String(growLast.get(r.grew.personality) ?? 0));
    wire.keep();
    for (const e of r.evolved) evolutionWritten(store, e.personality);   // C-184: the save holds it now
    if (r.gifted) giftWritten(store);                              // C-185: and the gift
    tradesWritten(store, r.traded.map((t) => t.id));              // C-219: and what was traded, for the exchange to hear
    if (dream) store.setSetting("dream.applied", String(dream.last));   // C-200: the next SYNC counts from here
    if (r.sounded.length) checkedIn(store, r.sounded, now);        // C-195: SOUNDINGS, each one's last check-in
    // T-849: SEND -- each daemon sent this SYNC keeps the mind its record held, read now, as its seed; CALL HOME -- each
    // one home again (written home, or brought home by the game) lets its seed go
    const before = readSave(file).party, after = readSave(r.save).party;
    for (const a of r.answered.filter((x) => x.now === "away")) {
      const d = before.find((x) => x.slot === a.slot);
      if (!d) continue;
      const clock = ((d.mindBytes.flags >> 1) & 1) as 0 | 1;
      const seed = seedFrom(d.mindBytes, natureOfSpecies(d.species) ?? { O: 0, C: 0, E: 0, A: 0, N: 0 }, mindTick(clock), now.getTime(), DEFAULT_CONFIG, { clock });
      if (seed) keepSeed((k, v) => store.setSetting(k, v), d.personality, seed);
    }
    for (const d of after) if (!d.away && seedOf((k) => store.getSetting(k), d.personality)) letSeedGo((k, v) => store.setSetting(k, v), d.personality);
    if (casino.delta || casino.spins) store.setSetting("casino.applied", String(casino.last));   // a clamp still settles it
    // C-167: and what a clamp left unmoved, so what the house has kept is what the money really moved
    const moved = r.money ? r.money.to - r.money.from : 0;
    if ((casino.delta || casino.spins) && moved !== casino.delta)
      store.setSetting("casino.clamp", String(Number(store.getSetting("casino.clamp") ?? 0) + moved - casino.delta));
    // C-167: what was added to the save's count, so the next SYNC adds only what is new
    if (r.house) store.setSetting("casino.house.written", String(Number(store.getSetting("casino.house.written") ?? 0) + r.house.to - r.house.from));
  });
  // C-261: what arrived, for RECEIVED -- a daemon the game SENT (from the player), what a trade or a gift brought (from
  // whoever sent it: a daemon, or an item into the PC) and HANDSHAKE (from the companion). What left (gave) is not one.
  const sent = readSave(file).party, how = new Map(trade.map((t) => [t.id, t]));
  const arrivals: Arrival[] = [
    ...r.answered.filter((a) => a.now === "away").map((a) => ({ kind: "sent" as const, nickname: a.nickname || a.name,
      species: sent.find((d) => d.slot === a.slot)?.species ?? 0, slot: a.slot, from: game.name })),
    ...r.traded.filter((t) => !t.gave).map((t) => ({ kind: t.item ? "item" as const : how.get(t.id)?.own ? "own" as const : how.get(t.id)?.kind === "gift" ? "gift" as const : "trade" as const,
      nickname: t.nickname, species: t.species, where: t.where, ...(t.item ? { count: t.item.count } : {}), from: how.get(t.id)?.from ?? null })),
    ...(r.gifted ? [{ kind: "companion" as const, nickname: HANDSHAKE.name, species: r.gifted.species, where: "box" as const, from: null }] : []),
  ];
  return { sameGame, firstSave, married, player: game.name, arrivals,
           received: r.answered.filter((a) => a.now === "away").map((a) => a.nickname),
           returned: r.answered.filter((a) => a.now === "home").map((a) => a.nickname),
           refused: r.refused, firstLink: r.firstLink, recalledSeen: r.recalledSeen, backup,
           met: { companions: meetings.length, newlySeen: r.newlySeen.length, friendship: r.friendship },
           gifted: r.gifted ? HANDSHAKE.name : null, wire: wire.said,
           traded: r.traded.map((t) => ({ nickname: t.nickname, species: t.species, where: t.where, ...(t.gave ? { gave: true } : {}), ...(t.item ? { count: t.item.count } : {}) })), tradeWaits: r.tradeWaits.map((t) => t.why),
           grew: r.grew ? { nickname: r.grew.nickname, exp: r.grew.exp, from: r.grew.from, to: r.grew.to } : null,
           casino: casino.delta || casino.spins ? { won: casino.delta, spins: casino.spins, from: r.money?.from ?? p.money, to: r.money?.to ?? p.money } : null };
}


// C-162 (the user, 2026-10-18): the faces a round screen can show at home -- the daemon in the middle with the time
// above it (the default), the daemon under a clock's hands, or the day's words alone (the watch's first face)
export const FACES = ["daemon", "clock", "virtue", "together", "orbit", "suspend"] as const;   // C-206: the last three drafted
// C-206 (the user, 2026-10-28): the Ultra's three quick-launch buttons, under its face -- each opens one view
export const QUICKS = ["care", "talk", "music", "hours", "casino", "routines", "dream", "index", "books"] as const;   // books: C-208
export type Face = typeof FACES[number];

// C-242 (the user, 2026-10-29: "a setting in the app for the watch regarding battery, like on or off for certain
// features ... make it smart so it only turns on GPS when the accelerometer detects movement"): each drain on or off,
// how often it asks the companion, and the AUTO rules -- GPS (and, if chosen, the radios) only while the motion sensor
// says it is moving, off after stillMinutes still. C-243: `low`, the watch's own low-power mode, every switch at its
// thrifty side at once (the watch applies it; these stay as set, for when it is turned off). Kept per device.
export type Power = { low: boolean; gps: boolean; lora: boolean; meet: boolean; aod: boolean; pulses: boolean; poll: number;
                      gpsOnMove: boolean; radiosOnMove: boolean; stillMinutes: number };
export const POWER: Power = { low: false, gps: true, lora: true, meet: true, aod: false, pulses: true, poll: 60,
                              gpsOnMove: true, radiosOnMove: false, stillMinutes: 5 };
export const POLLS = [30, 60, 120, 300, 600];
function checkPower(p: any): Power | string {
  if (!p || typeof p !== "object" || Array.isArray(p)) return "power is a set of switches";
  const v = { ...POWER, ...p };
  for (const k of ["low", "gps", "lora", "meet", "aod", "pulses", "gpsOnMove", "radiosOnMove"] as const)
    if (typeof v[k] !== "boolean") return `power.${k} is on or off`;
  if (!POLLS.includes(v.poll)) return `power.poll is one of ${POLLS.join(", ")} seconds`;
  if (!Number.isInteger(v.stillMinutes) || v.stillMinutes < 1 || v.stillMinutes > 60) return "power.stillMinutes is 1 to 60";
  return { low: v.low, gps: v.gps, lora: v.lora, meet: v.meet, aod: v.aod, pulses: v.pulses, poll: v.poll,
           gpsOnMove: v.gpsOnMove, radiosOnMove: v.radiosOnMove, stillMinutes: v.stillMinutes };
}
// C-43: the board's settings -- set on the site, never on the board -- carried to it in every state, so a board
// that links picks them up whichever way it links. Kept by the server; the board keeps its own copy in flash.
export const DEVICE_SETTINGS = { home: "daemon", sleepAfter: 120, sound: true, volume: 40, ring: 33, meet: true,   // meet: C-15
                                 palette: "checkpoint" as Palette,                                                // C-90
                                 band: 433,     // C-72: the LoRa band the watch and the T-Deck were bought with (433, 868, 915 or, C-175, 920 MHz)
                                 wakeSound: "power" as "power" | "every",     // C-159: the jingle at power-up, or on every wake
                                 face: "daemon" as Face,                      // C-162: the round face a watch shows first
                                 faceSky: true,                               // C-163: the season behind its daemon, the weather in front
                                 hours: 24 as 12 | 24,                        // C-166: the clock in 12 or 24 hours
                                 instrument: "default" as "default" | "harp" | "flute",
                                 quick: ["care", "music", "hours"] as string[],   // C-206: the Ultra's quick-launch buttons
                                 power: { ...POWER } };                           // C-242, C-243: the watch's drains, each on or off   // C-206: the Ultra's quick-launch buttons   // PLAY to test: the save's, or one forced (and unlocked)
export type DeviceSettings = typeof DEVICE_SETTINGS;

function parsed(store: Store, key: string): Partial<DeviceSettings> {
  try { return JSON.parse(store.getSetting(key) ?? "{}"); } catch { return {}; }
}
// C-159 (the user, 2026-10-18: "tap the device to open its specific settings -- there you can adjust sound style, volume
// (or mute), along with any other device specific settings"): each device's own over the shared ones. What a device may
// keep for itself; the rest (the palette, the band, meeting others) is the companion's, the same for every board.
export const OWN_KEYS = ["home", "sleepAfter", "sound", "volume", "ring", "wakeSound", "face", "faceSky", "hours", "instrument", "quick", "power"] as const;   // face: C-162; faceSky: C-163; hours: C-166
export function ownSettings(store: Store, deviceId: string): Partial<DeviceSettings> {
  return deviceId ? parsed(store, `device.${deviceId}`) : {};
}
export function deviceSettings(store: Store, deviceId = ""): DeviceSettings {
  return { ...DEVICE_SETTINGS, ...parsed(store, "device"), ...ownSettings(store, deviceId) };
}
// a device's own, changed: a key given a value is kept (checked as the shared ones are), a key given null goes back to
// the shared one. The settings that result, or why not.
export function setOwnSettings(store: Store, deviceId: string, patch: Record<string, unknown>): DeviceSettings | string {
  const own: Record<string, unknown> = { ...ownSettings(store, deviceId) };
  for (const k of OWN_KEYS) if (k in patch) {
    if (patch[k] === null) delete own[k];
    // C-242: one switch at a time -- a part of power is laid over the device's power as it stands
    else own[k] = k === "power" && patch[k] && typeof patch[k] === "object" ? { ...deviceSettings(store, deviceId).power, ...(patch[k] as object) } : patch[k];
  }
  const s = checkSettings({ ...DEVICE_SETTINGS, ...parsed(store, "device"), ...own });
  if (typeof s === "string") return s;
  store.setSetting(`device.${deviceId}`, Object.keys(own).length ? JSON.stringify(own) : null);
  return s;
}
export function checkSettings(b: any): DeviceSettings | string {
  const s = { ...DEVICE_SETTINGS, ...b };
  if (!["daemon", "today"].includes(s.home)) return "home is daemon or today";
  if (!Number.isInteger(s.sleepAfter) || s.sleepAfter < 0 || s.sleepAfter > 3600) return "sleepAfter is 0 (never) to 3600 seconds";
  if (typeof s.sound !== "boolean") return "sound is on or off";
  if (!Number.isInteger(s.volume) || s.volume < 0 || s.volume > 100) return "volume is 0 to 100";
  if (!Number.isInteger(s.ring) || s.ring < 0 || s.ring > 100) return "ring is 0 to 100";
  if (typeof s.meet !== "boolean") return "meet is on or off";
  if (!PALETTES.includes(s.palette)) return "palette is checkpoint or rainbow";
  if (![433, 868, 915, 920].includes(s.band)) return "band is 433, 868, 915 or 920";   // C-175: 920, AS923
  if (!["power", "every"].includes(s.wakeSound)) return "wakeSound is power or every";   // C-159
  if (!FACES.includes(s.face)) return `face is one of ${FACES.join(", ")}`;                 // C-162
  if (typeof s.faceSky !== "boolean") return "faceSky is on or off";                      // C-163
  if (s.hours !== 12 && s.hours !== 24) return "hours is 12 or 24";                        // C-166
  if (!["default", "harp", "flute"].includes(s.instrument)) return "instrument is default, harp or flute";
  if (!Array.isArray(s.quick) || s.quick.length !== 3 || !s.quick.every((q: string) => (QUICKS as readonly string[]).includes(q)))
    return `quick is three of ${QUICKS.join(", ")}`;                                      // C-206
  const power = checkPower(s.power);                                                      // C-242
  if (typeof power === "string") return power;
  return { home: s.home, sleepAfter: s.sleepAfter, sound: s.sound, volume: s.volume, ring: s.ring, meet: s.meet, palette: s.palette, band: s.band,
           wakeSound: s.wakeSound, face: s.face, faceSky: s.faceSky, hours: s.hours, instrument: s.instrument, quick: [...s.quick], power };
}


// C-48: a walking goal -- steps a day, 10,000 unless the site says otherwise. The phone will count them (C-27,
// HealthKit); until then they are typed on the site. Reaching it, once a day, is activity for the daemon (PLAN 7:
// "satisfies it as training does") and gives it experience.
export const WALK_GOAL = 10000, EXP_PER_WALK = 1;
export function walk(h: Host, store: Store, now = new Date()) {
  const date = today(h, store, now).date;
  const goal = Number(store.getSetting("walk.goal") ?? WALK_GOAL);
  const steps = Number(store.getSetting(`walk.${date}`) ?? 0);
  return { date, goal, steps, reached: steps >= goal };
}
export function setWalk(h: Host, store: Store, b: { goal?: unknown; steps?: unknown }) {
  if (b.goal !== undefined) {
    if (!Number.isInteger(b.goal) || (b.goal as number) < 1000 || (b.goal as number) > 50000) return "a walking goal is 1,000 to 50,000 steps";
    store.setSetting("walk.goal", String(b.goal));
  }
  const before = walk(h, store);
  if (b.steps !== undefined) {
    if (!Number.isInteger(b.steps) || (b.steps as number) < 0 || (b.steps as number) > 200000) return "steps are a whole number";
    store.setSetting(`walk.${before.date}`, String(b.steps));
  }
  const after = walk(h, store);
  if (after.reached && !store.interactionsSince(new Date(Date.now() - 86400000)).some((e) => e.kind === "walk" && e.detail === after.date)) {
    store.logInteraction("walk", after.date);
    const d = carriedDaemon(h, store);
    if (d) store.logInteraction("exp", `${d.personality} ${EXP_PER_WALK} walk ${after.date}`);
  }
  return after;
}


// C-46: an entry is short on purpose -- simpler is better (the user) -- and the site says so.
// C-430: it is PRAXIS's short title, what an item shows on a device (40)
export const ENTRY_LIMIT = SHORT;
export const entry = (v: unknown) => typeof v === "string" && v.trim() && v.trim().length <= ENTRY_LIMIT ? v.trim() : null;

// A step done, from the site or the board: kept as time together (C-13), a meal (C-44), and experience (C-47).
// C-430: the step (and the goal it finishes) is paid its ARETE by the LIFE form's rules (goals.ts), and each rule names
// what the finish gives the daemon -- given here, with today's numbers (EXP_PER_STEP, BOND.goal)
export function doStep(h: Host, store: Store, id: number, from: "site" | "device", deviceId = "") {
  const r = store.completeStep(id);
  if (r.fresh) daemonGets(h, store, ruleOf("step")?.daemon ?? [], id, from, deviceId);
  if (r.fresh && r.goal) daemonGets(h, store, ruleOf("goal")?.daemon ?? [], id, from, deviceId);   // C-185: a goal finished together
  return r;
}
// C-666: steps and goals finished on a paired phone's own copy, away from home, that reached the hub by an exchange
// (praxissync.ts): each is given what its finish gives the daemon -- once, as if it had been ticked here -- for the daemon
// that phone's device carries
export function finishesArrived(h: Host, store: Store, finished: { kind: "step" | "goal"; number: number }[], deviceId = "") {
  const device = validDeviceId(deviceId) ? deviceId : "";
  for (const f of finished) daemonGets(h, store, ruleOf(f.kind)?.daemon ?? [], f.number, "site", device);
}
function daemonGets(h: Host, store: Store, gets: DaemonGets[], stepId: number, from: "site" | "device", deviceId: string) {
  const d = gets.includes("bond") || gets.includes("gift") ? carriedDaemon(h, store, deviceId) : null;
  for (const g of gets) {
    if (g === "together") store.logInteraction("step", `${from} ${stepId}`);   // time together, a meal, training, its mood
    if (g === "exp") growFromStep(h, store, stepId, deviceId);                 // C-47: EXP_PER_STEP
    if (g === "goal") store.logInteraction("goal", String(stepId));            // C-207: the week's goals, for how the daemon looks
    if (g === "bond" && d) bondAdd(store, d.personality, "goals");             // C-185: BOND.goal
    if (g === "gift" && d) offerGift(store, speciesHeld(h));                   // C-185: the gift's
  }
}
const giftNews = (store: Store) => { const g = giftOf(store); return g ? { gift: { name: HANDSHAKE.name, at: g.at, home: g.state === "written" } } : {}; };
// every species the save holds, party and PC -- so the gift is never given to a save that already has the line
export function speciesHeld(h: Host): number[] {
  const bytes = h.save.read();
  if (!bytes) return [];
  try { return [...readSave(bytes).party, ...readBoxes(bytes)].map((d) => d.species); } catch { return []; }
}
// C-185: a care given -- feeding, watering, training -- is the bond's, for the daemon this device carries
// at most the day's own cares count toward the bond -- three meals, three drinks, three trainings -- however many are sent
// (the review: care needs no key, and sixty of them evolved a daemon)
export const CARES_A_DAY = 9;
export function careGiven(h: Host, store: Store, kind: string, deviceId = "", now = new Date()) {
  if (!["feed", "water", "train"].includes(kind)) return;
  // C-327: given in a household space, both devices draw it and the other daemon's bond counts it too
  const other = validDeviceId(deviceId) ? shareCare(store, deviceId, kind, now) : null;
  bondCare(h, store, deviceId, now);
  if (other) bondCare(h, store, other, now);
}
function bondCare(h: Host, store: Store, deviceId: string, now: Date) {
  const d = carriedDaemon(h, store, deviceId);
  if (!d) return;
  const k = `bond.caresToday.${d.personality >>> 0}`, day = now.toLocaleDateString("en-CA");
  let t: { day: string; n: number } = { day, n: 0 };
  try { const was = JSON.parse(store.getSetting(k) ?? "null"); if (was?.day === day) t = was; } catch { /* a new day */ }
  if (t.n >= CARES_A_DAY) return;
  store.setSetting(k, JSON.stringify({ day, n: t.n + 1 }));
  bondAdd(store, d.personality, "cares");
}

// C-45, C-47: experience gained on the device. LIMITED LEVELING (the user, 2026-10-04): one step completed is one
// experience point -- a variable to tune later. Kept by its personality until it is home, when SYNC writes it.
export const EXP_PER_STEP = 1;
export function pendingExp(store: Store, personality: number) {
  const rows = store.expAfter(personality, Number(store.getSetting(`exp.applied.${personality}`) ?? 0));
  return { exp: rows.reduce((n, r) => n + r.gain, 0), last: rows.length ? rows[rows.length - 1].id : 0 };
}
// C-80: the daemon a device carries (carry.ts); with no device named, the first away, as before. A step ticked on a
// device grows that device's daemon; one done in the app or on the site, the first away (LIMITED LEVELING: one each).
export function awayKnown(h: Host) {   // C-860: null when the save cannot be read, which is not "none away"
  const bytes = h.save.read();
  if (!bytes) return null;
  try { return readAway(bytes); } catch { return null; }   // C-103: the boxes' too
}
export function awayNow(h: Host) { return awayKnown(h) ?? []; }
export function carriedDaemon(h: Host, store: Store, deviceId = "") { return carriedFor(store, awayNow(h), deviceId); }
export function growFromStep(h: Host, store: Store, stepId: number, deviceId = "") {
  const d = carriedDaemon(h, store, deviceId);
  if (!d) return;
  const curve = SPECIES[String(d.species)]?.growth ?? 0;
  if (levelFromExp(curve, d.exp + pendingExp(store, d.personality).exp) >= 100) return;
  store.logInteraction("exp", `${d.personality} ${EXP_PER_STEP} step ${stepId}`);   // the step's id, so an undo takes it back
}

// C-195: SOUNDINGS (DAEMONS 4.37) -- how a carried daemon is doing, as the game's receiver hears it: read gently from its
// life (PLAN 7), so the worst it can be is quiet, never an alarm. Each SYNC that finds it away writes this, and keeps when.
export function soundingOf(l: Life): Exclude<Sounding, 0> { return l.mood >= 72 ? 3 : l.mood >= 55 ? 2 : 1; }
export type CheckIn = { at: string; level: Sounding };
export function checkIns(store: Store): Record<string, CheckIn> {
  try { const m = JSON.parse(store.getSetting("soundings") ?? "{}"); return m && typeof m === "object" ? m : {}; } catch { return {}; }
}
function checkedIn(store: Store, sounded: { personality: number; level: Sounding }[], now: Date) {
  const m = checkIns(store);
  for (const s of sounded) m[String(s.personality)] = { at: now.toISOString(), level: s.level };
  store.setSetting("soundings", JSON.stringify(m));
}
// SOUNDINGS, for the app: every daemon away now, its last check-in (null: no signal yet) and how it was doing then
export function soundings(h: Host, store: Store) {
  const m = checkIns(store);
  return awayNow(h).map((d) => {
    const c = m[String(d.personality)];
    return { personality: d.personality, nickname: d.nickname, name: d.name, species: d.species,
             level: c?.level ?? d.sounding, at: c?.at ?? null };
  });
}

// C-13: the carried daemon's life, read from two weeks of what was done together.
// Every device asks for it each time it looks (GET /api/device/state), and on the hub's one slow core reading two weeks
// of the log is ~70 ms a time (2026-11-14) -- so a reading is kept while the log has not been written and the minute
// has not turned, which is finer than anything in it moves.
type Reading = { key: string; life?: Life; feel?: ReturnType<typeof withCare>; state?: State };
const READ = new WeakMap<Store, Map<string, Reading>>();
const readingOf = (store: Store, now: Date, who: number | null = null, species: number | null = null, seedAt: number | null = null) => {
  const key = `${store.interactionsRev}|${Math.floor(now.getTime() / 60000)}|${seedAt ?? ""}`, at = `${who === null ? "" : who}${species === null ? "" : `@${species}`}`;   // T-849: and its seed   // T-831: a nature is a species'

  let m = READ.get(store);
  if (!m) READ.set(store, m = new Map());
  let r = m.get(at);
  if (!r || r.key !== key) { if (m.size > 32) m.clear(); m.set(at, r = { key }); }
  return r;
};
// C-415 (the user, 2026-11-18, by multiple choice: per daemon by default): whose cares a daemon's life is read from --
// its own (and the household's: what was done together, and every care from before the cares were kept apart), or,
// with the setting "cares" at "shared", every daemon's at once, as it was. null: the household's, everything.
export function caresFor(store: Store, personality: number | null | undefined): number | null {
  if (personality === null || personality === undefined || store.getSetting("cares") === "shared") return null;
  return personality >>> 0;
}
// C-415: the daemon a care was given to -- the one the device that gave it carries, kept whatever the setting, so the
// cares can be read apart later; anything other than a care stays the household's
export const CARE_KINDS = ["feed", "water", "train", "sleep", "wake"];
export function careOwner(h: Host, store: Store, kind: string, deviceId = ""): number | null {
  if (!CARE_KINDS.includes(kind)) return null;
  return tendedBy(h, store, deviceId);
}
// C-683: the daemon a device tends -- the one it carries, or, carrying none, the first out, which is the one the app shows
// there (damagotchi/Daemon.tsx). It was no one's, so its cares were kept as the household's and fed every daemon, and what
// it showed was every daemon's cares at once. null: none is out.
export function tendedBy(h: Host, store: Store, deviceId = ""): number | null {
  const d = carriedDaemon(h, store, deviceId) ?? awayNow(h)[0];
  return d ? d.personality >>> 0 : null;
}
export function daemonLife(store: Store, now = new Date(), who: number | null = null): Life {
  const r = readingOf(store, now, who);
  return r.life ??= life(store.interactionsSince(new Date(now.getTime() - 14 * 86400000), who), now);
}

// C-803: THE DAEMON SPEAKS -- what the bubbles of the daemon a device tends are read from: its day, the sky, the season,
// a holiday, its song; the day's note is their root (tunes.h dayRoot: Sunday C ... Saturday B)
export function bubbleInput(h: Host, store: Store, deviceId = "", now = new Date(), given?: ReturnType<typeof awayNow>[number]): BubbleInput | null {
  const d = given ?? carriedDaemon(h, store, deviceId) ?? awayNow(h)[0];
  if (!d) return null;
  const who = caresFor(store, d.personality), l = daemonLife(store, now, who), t = today(h, store, now);
  const last = store.interactionsSince(new Date(now.getTime() - 86400000), who).map((e) => Date.parse(e.at)).sort((a, b) => b - a)[0];
  const hol = holiday(t.edition, now), song = songOfDaemon(store, d, now);
  const note = String((t.day as { note?: string }).note ?? "C"), at = "C D EF G A B".indexOf(note);
  return { personality: d.personality, nickname: d.nickname || d.name, root: 60 + (at < 0 ? 0 : at),
           life: { fed: l.fed, watered: l.watered, trained: l.trained, tired: l.tired, quietDays: l.quietDays, companionship: l.care?.companionship },
           hoursQuiet: last ? (now.getTime() - last) / 3600000 : null, sky: weatherNow(store, now)?.kind ?? null,
           holiday: hol && !hol.quiet ? hol.name : null, season: t.season, songReady: !!song?.ready,
           news: readNews(store.getSetting("bubbles.news")).filter((n) => now.getTime() - Date.parse(n.at) < 3 * 3600_000) };
}
// The bubble showing now and those to come in the next hours, each said once into its daemon's history as it is first
// shown. `voiced`: whether the hub has the words of one already in its voice -- a speech key is offered only then.
export function bubblesNow(h: Host, store: Store, deviceId = "", now = new Date(), voiced: (b: Bubble) => boolean = () => false) {
  const i = bubbleInput(h, store, deviceId, now);
  if (!i) return { now: null as (Bubble & { voice: boolean }) | null, next: [] as (Bubble & { voice: boolean })[] };
  const key = `bubbles.heard.${i.personality >>> 0}`, heard = readHeard(store.getSetting(key));
  const closed = new Set(heard.filter((x) => x.closed).map((x) => x.id));
  const all = bubblesAhead(i, now).map((b) => ({ ...b, voice: !!b.text && voiced(b) }))
    .filter((b) => b.kind !== "speak" || b.voice);                  // the speech key only once its voice is made
  const shown = all.find((b) => showingAt(b, now) && !closed.has(b.id)) ?? null;
  if (shown) {
    const kept = heardWith(heard, shown, now, shown.voice);
    if (kept !== heard) store.setSetting(key, JSON.stringify(kept));
  }
  return { now: shown, next: all.filter((b) => Date.parse(b.from) > now.getTime()) };
}
// news for every daemon's 📣, said in its own voice (POST /api/daemon/bubble/news {text})
export function giveNews(store: Store, text: string, now = new Date()): boolean {
  const was = readNews(store.getSetting("bubbles.news")), kept = newsWith(was, text, now);
  if (kept === was) return false;
  store.setSetting("bubbles.news", JSON.stringify(kept));
  return true;
}
// a bubble closed with its x, or its words heard: kept in its daemon's history (the id begins with the daemon's personality)
export function markBubble(store: Store, id: string, mark: "closed" | "played"): boolean {
  const p = /^(\d+):\d+$/.exec(id)?.[1];
  if (!p) return false;
  const key = `bubbles.heard.${p}`, heard = readHeard(store.getSetting(key));
  if (!heard.some((x) => x.id === id)) return false;
  store.setSetting(key, JSON.stringify(markBubble_(heard, id, mark)));
  return true;
}
export function bubblesHeard(h: Host, store: Store, deviceId = ""): Heard[] {
  const d = carriedDaemon(h, store, deviceId) ?? awayNow(h)[0];
  return d ? readHeard(store.getSetting(`bubbles.heard.${d.personality >>> 0}`)) : [];
}

// C-472 (C-329's remainder; the user, 2026-11-11: "care/goal/dream ... all of that would form the persona"): a daemon's OWN
// life, for one that is not the daemon carried -- its mood and care from the cares given to it (the interactions kept
// under its personality, the shared ones beside them), and the last dream it dreamt in two days. null when it has had no
// care of its own in two weeks and no dream: it has no life of its own yet, and a talk says nothing of how it feels.
export function ownLife(store: Store, personality: number, now = new Date()): { mood: string; care: Life["care"]; dream?: string } | null {
  const p = personality >>> 0, since = new Date(now.getTime() - 14 * 86400000).toISOString();
  const cared = !!store.db.prepare("SELECT 1 FROM interactions WHERE daemon = ? AND at >= ? LIMIT 1").get(String(p), since);
  const dream = dreamsOf(store).filter((d) => d.personality != null && d.personality >>> 0 === p && Date.parse(d.at) > now.getTime() - 2 * 86400000)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!cared && !dream) return null;
  const l = daemonLife(store, now, p);
  return { mood: l.word, care: l.care, ...(dream ? { dream: dream.text.replace(/\s+/g, " ").trim().slice(0, 240) } : {}) };
}

// T-831: ONE MIND -- the daemon's mind, replayed through the core from fourteen days of the log (the user, 2026-12-13:
// replay, store nothing), with its species' nature (species.json's, the second-pass table). No species: a nature of zeros.
export function natureOfSpecies(species: number | string | null | undefined): Nature | null {
  return species === null || species === undefined ? null : (SPECIES[String(species)]?.nature as Nature | undefined) ?? null;
}
// T-849: a daemon sent from the game starts from what it felt there (its seed, psyche/mindseed.ts), while it is AWAY.
export function daemonState(store: Store, now = new Date(), who: number | null = null, species: number | null = null): State {
  const seed = who === null ? null : seedOf((k) => store.getSetting(k), who);
  const r = readingOf(store, now, who, species, seed?.at ?? null);
  return r.state ??= stateOf(natureOfSpecies(species), store.interactionsSince(new Date(now.getTime() - 14 * 86400000), who), now, DEFAULT_CONFIG, seed);
}

// C-120 / C-119: how it feels, and the expression that shows it -- a description every host draws. T-831: the old five
// are the bridge's reading of ONE MIND's State (psyche/feelings.ts feelingsOf), until each reader reads State itself.
export function daemonFeelings(store: Store, now = new Date(), lifeNow: Life | null = null, who: number | null = null, species: number | null = null) {
  // C-266: hungry and thirsty for days is sad, whatever the last day pushed
  const read = () => withCare(feelingsOf(daemonState(store, now, who, species), now.getTime()), (lifeNow ?? daemonLife(store, now, who)).care);
  if (lifeNow && lifeNow !== daemonLife(store, now, who)) return read();   // a life given from elsewhere: read with that one
  const r = readingOf(store, now, who, species);
  return r.feel ??= read();
}
export const artName = (species: number | string) => (SPECIES[String(species)]?.art?.front as string | undefined)?.split("/").pop()?.replace("_front.png", "");
export function daemonExpression(store: Store, now = new Date(), lifeNow?: Life, species: number | null = null, who: number | null = null) {
  lifeNow ??= daemonLife(store, now, who);
  const t = thriveOf(store, now);                                 // C-207: drowsy after a broken night, its colours the week's
  const life = lifeNow.tired === "awake" && drowsyFrom(t, now.getHours()) ? { ...lifeNow, tired: "drowsy" as const } : lifeNow;
  const face = species === null ? null : faceOf(artName(species));
  return careworn(thrived(expressionFor(life, daemonState(store, now, who, species), face, lifeNow.care), t), lifeNow.care, face);   // T-831: ONE MIND's State   // C-266: as it has been cared for
}

// C-418 (DAEMONS T-594): a TRAIN is a lesson in its own song -- sung as it knows its part and, three a day until the part
// is perfect, the experience a battle would give, kept by its personality until SYNC writes it home (as a step's, C-47).
// Counted by the day's lessons that taught something, so a TRAIN past the third still sings.
function trainsToday(store: Store, personality: number, now: Date) {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  return store.kindSince("exp", day).filter((e) => (e.detail ?? "").startsWith(`${personality} `) && / train /.test(` ${e.detail} `)).length;
}
// where its song stands now: the form it is (what it became here, until SYNC), its experience in all, its growth curve,
// the day's lessons, its part's share, and whether that part is whole -- READY when its form evolves further; AT HOME
// when its bond is deep enough to evolve here too (the user, 2026-11-18: "if you and your daemon reach a certain depth
// of companionship then it feels at home in this world too")
export interface SongNow { species: number; total: number; growth: number; trainsToday: number; trainsADay: number;
                           stage: number; share: number; perfect: boolean; ready: boolean; atHome: boolean;
                           shiny: boolean;                      // C-482: a shiny, so its song is a shiny's (T-602)
                           how?: How | null }                   // T-831: how it is performed now, where a route adds it
export function songNow(h: Host, store: Store, deviceId = "", now = new Date()): SongNow | null {
  const d = carriedDaemon(h, store, deviceId);
  return d ? songOfDaemon(store, d, now) : null;
}
// C-795: the same for any daemon out of the game, by itself -- CHAT sings a daemon that no device carries
export function songOfDaemon(store: Store, d: NonNullable<ReturnType<typeof carriedDaemon>>, now = new Date()): SongNow | null {
  const species = evolvedOf(store, d.personality)?.to ?? d.species, shiny = shinyOf(d.personality, d.otId);
  const song = songOf(species, shiny), part = song[song.length - 1];
  if (!part) return null;
  const growth = SPECIES[String(species)]?.growth ?? 0, total = d.exp + pendingExp(store, d.personality).exp;
  const share = shareOf(part, total, growth), evolves = (SPECIES[String(species)]?.evolutions ?? []).length > 0;
  return { species, total, growth, trainsToday: trainsToday(store, d.personality, now), trainsADay: TRAINS_A_DAY,
           stage: song.length, share, perfect: share >= 1, ready: share >= 1 && evolves,
           atHome: bondScore(bondOf(store, d.personality)) >= AT_HOME, shiny };
}
// T-831, SONGS OF THE MIND (DAEMONS docs/superpowers/plans/2026-12-13-songs-of-the-mind.md, Task 3): how a species' song
// is performed now -- each part voiced by its own form's nature (species.json's), the era by the line's first form, and
// the singer's State: the daemon's own when `who` sings it (its mind, read as daemonState reads it), none (the calm
// performance) for a species only remembered. The same species always plays its backing the same way (its seed).
export function songHow(store: Store, species: number, now = new Date(), who: number | null | undefined = undefined): How {
  const forms = SONGS.songs[String(species)] ?? [String(species)];
  const state = who === undefined ? null : daemonState(store, now, who, species);
  return howOf(forms.map((f) => natureOfSpecies(f)), natureOfSpecies(forms[0]), state, fnv(`song-${species}`),
               forms.map((f) => SONGS.parts[f]?.name ?? f));
}
/** The carried daemon's song, performed as it feels now. */
export function songHowNow(h: Host, store: Store, deviceId = "", now = new Date()): How | null {
  const d = carriedDaemon(h, store, deviceId), s = d && songOfDaemon(store, d, now);
  return d && s ? songHow(store, s.species, now, caresFor(store, d.personality)) : null;
}
// C-419 (DAEMONS T-595's DaemonSong_PlayForIndex): how far each species' song is known, as the INDEX sings it -- the
// carried daemon's form as it knows it now (with what it has learned here since SYNC); any other species as the first of
// it in the party, then the boxes, knows it; a species no one holds, whole. A past form's part is always whole: it is the
// earlier parts of a song (ownsong.ts learnedOf).
export function indexSongs(h: Host, store: Store, deviceId = "", now = new Date()): Record<number, number> {
  return indexSongsWith(h, store, deviceId, now).share;
}
/** C-482: the same, and which species' song is sung by a shiny (the one the INDEX sings is a shiny: T-602). */
export function indexSongsWith(h: Host, store: Store, deviceId = "", now = new Date()):
    { share: Record<number, number>; shiny: Record<number, boolean> } {
  const out: Record<number, number> = {}, shiny: Record<number, boolean> = {};
  const s = songNow(h, store, deviceId, now);
  if (s) { out[s.species] = s.share; if (s.shiny) shiny[s.species] = true; }
  const file = h.save.read();
  let held: { species: number; exp: number; personality: number; otId: number }[] = [];
  try { held = file ? [...readSave(file).party, ...readBoxes(file)] : []; } catch { /* the carried one only */ }
  for (const d of held) {
    const species = evolvedOf(store, d.personality)?.to ?? d.species, part = songOf(species).at(-1);
    if (species in out || !part) continue;
    out[species] = shareOf(part, d.exp + pendingExp(store, d.personality).exp, SPECIES[String(species)]?.growth ?? 0);
    if (shinyOf(d.personality, d.otId)) shiny[species] = true;
  }
  return { share: out, shiny };
}
export function trainSong(h: Host, store: Store, deviceId = "", now = new Date()): (Lesson & { species: number }) | null {
  const s = songNow(h, store, deviceId, now), d = s && carriedDaemon(h, store, deviceId);
  if (!s || !d) return null;
  const evolves = (SPECIES[String(s.species)]?.evolutions ?? []).length > 0;
  const l = lesson(s.species, s.total, s.growth, s.trainsToday, evolves, s.shiny);   // C-482: a shiny learns a shiny's part
  if (l.part) l.tried = triedFor(l.part, l.before, triesOf(store));                       // C-587: the notes asked to be tried
  if (l.gain > 0) store.logInteraction("exp", `${d.personality} ${l.gain} train ${now.toISOString()}`, now);
  return { ...l, species: s.species };
}

// C-45: what it has grown here, to show on the device and the site: the experience, and the level it would be at home
export function grown(d: { species: number; exp: number; level: number; personality: number }, store: Store) {
  const exp = pendingExp(store, d.personality).exp, curve = SPECIES[String(d.species)]?.growth ?? 0;
  const level = Math.max(d.level, levelFromExp(curve, d.exp + exp));
  // C-183: where it stands in this level, for the boards' EXP bar -- its experience in all, this level's and the next's
  return { exp, level, total: d.exp + exp, from: expFor(curve, level), next: level >= 100 ? null : expFor(curve, level + 1) };
}

// `as`: an expression to draw it in instead of its own (GET /api/device/state?expression=, for a bench check)
// C-305, C-306, C-312: what the aurora waits on -- THE UNITY BOOK mended, and a daemon from the other edition in the
// party for both lines. Each screen works out the night itself (aurora.ts auroraShows), as the den does, never re-derived here.
export function skyOf(h: Host): { edition: string; mended: boolean; both: boolean } {
  const file = h.save.read(), mended = savedUnity(file);
  let both = false;
  try { both = !!file && conjugateLight(mended, h.edition, readSave(file).party); } catch { /* its own line only */ }
  return { edition: h.edition, mended, both };
}

// The INDEX as the save reads -- ~120 ms on the hub's one slow core, asked every time a device looks: kept while the save's
// bytes, the edition and the season (a seasonal form's art and words, C-310) are what they were. Read only, never changed.
let INDEX: { bytes: Uint8Array; key: string; v: ReturnType<typeof readIndex> } | null = null;
export function indexOf(bytes: Uint8Array, edition: Edition, now: Date) {
  const key = `${edition}|${season(edition, now)}`;
  if (INDEX && INDEX.key === key && INDEX.bytes.length === bytes.length) {
    let i = 0;
    while (i < bytes.length && INDEX.bytes[i] === bytes[i]) i++;
    if (i === bytes.length) return INDEX.v;
  }
  INDEX = { bytes: bytes.slice(), key, v: readIndex(bytes, edition, undefined, now) };
  return INDEX.v;
}

export function deviceState(h: Host, store: Store, now = new Date(), deviceId = "", server: string | null = null, as: string | null = null) {
  const t = today(h, store, now);
  let daemon = null, party: unknown[] = [], casino: any = null;
  // T-426: what the save holds of the instrument -- which, unlocked or not, the songs learned and heard (the songs
  // themselves are built into the boards, firmware/common/play.h)
  let play: { i: string; u: boolean; l: string[]; h: string[] } | null = null;
  let subtle: Sense | null = null;                         // C-203: only once the save holds the book, and a daemon is carried
  let hermetic: { held: number; first: number } | undefined;   // C-238
  let halloween: ReturnType<typeof halloweenView> = null;   // C-240
  // C-158: the world the devices live in -- the real one: the hour (the game's watches), the weather of the city set
  // on the site -- and the CASINO's luck in it, with its reasons
  const weather = weatherNow(store, now), today_ = holiday(t.edition, now);
  const context = casinoContext(t.edition, now, t.season, today_, weather);
  const bytes = h.save.read();
  if (bytes) {
    const save = readSave(bytes);
    const d = carriedFor(store, readAway(bytes), deviceId);   // C-80: this device's own; C-103: a box's too
    const profile = readProfile(bytes);
    try {
      const p = readPlay(bytes, t.edition);
      play = { i: p.instrument, u: p.unlocked, l: p.songs.filter((s) => s.learned).map((s) => s.id), h: p.songs.filter((s) => s.heard).map((s) => s.id) };
    } catch { play = null; }
    // C-149: the CASINO's coins -- the save's money and what waits for SYNC -- and the party's other daemons, its reels
    casino = coinsFor(store, profile.money, deviceId, save.party.filter((p) => p.personality !== d?.personality).map((p) => p.slot),
                      tableFor(store, deviceId, readAway(bytes), now));   // C-151: our other boards at the reels
    // C-158: the reels' other daemons -- seen in the game, at home in this season or hour first -- and the day's luck
    const index = indexOf(bytes, h.edition, now), seen = index.entries.map((e) => e.species);
    casino.reel = reelSpecies(seen, d?.species ?? null, save.party.map((p) => p.species), t.season, context.watch, now)
      .map((sp) => ({ species: sp, name: SPECIES[String(sp)]?.name ?? "" }));
    casino.context = { luck: context.luck, rtp: context.rtp, reasons: context.reasons };
    casino.dress = casinoDress(t.season, today_, weather, context.watch);   // C-158: one rule, read by every screen
    // C-149: OPUS's margin beside its INDEX entry, where the save holds OPUS and the margin has something to say
    const margin = profile.opus && d ? index.entries.find((e) => e.species === d.species)?.margin?.text ?? "" : "";
    // C-68: the party and their routines, for GAME ROUTINES
    party = save.party.map((p) => ({ name: p.nickname || p.name, level: p.level, types: SPECIES[String(p.species)]?.types ?? [],
                                     slot: p.slot, artKey: artKeyOf(p),   // a device fetches their pictures ahead
                                     routines: gameRoutines(SPECIES[String(p.species)]?.bodyType ?? null, p.moves) }));
    // C-184: judged as it is looked at -- a rule met here, it has evolved: shown as what it became until SYNC writes it
    const g = d ? grown(d, store) : null;
    const w = d ? walk(h, store, now) : null;
    const bond = d && w ? bondScore(bondSeen(store, d.personality, w.date, w.steps)) : 0;   // C-185
    const ev = d && g ? judgeEvolution(store, { species: d.species, level: g.level, friendship: d.friendship, personality: d.personality, bond }, now) : null;
    const was = d && ev ? SPECIES[String(ev.from)]?.name ?? d.name : "";
    const now_ = d && ev ? { species: ev.to, name: SPECIES[String(ev.to)]?.name ?? d.name,
                             nickname: d.nickname === d.name ? SPECIES[String(ev.to)]?.name ?? d.nickname : d.nickname } : null;
    if (d && now_) Object.assign(d, now_);
    const row = d && SPECIES[String(d.species)];
    // C-36: its INDEX entry in the save's edition's voice, and `artKey`, which changes when its art would (another
    // daemon, or new routines painting its streaks), so a device fetches GET /api/device/art only then.
    if (d) daemon = { slot: d.slot, species: d.species, name: d.name, nickname: d.nickname, level: d.level, friendship: d.friendship,
                      gender: genderOf(d.species, d.personality),                        // C-359: he, she, or they
                      holding: d.holding, art: ev ? `/art/${artName(d.species)}.png` : `/art/party/${d.slot}.png`, mood: null,   // C-184: its new face
                      types: row?.types ?? [], category: row?.category ?? "", entry: row?.entry?.[h.edition] ?? "",
                      artKey: artKeyOf(d), life: daemonLife(store, now, caresFor(store, d.personality)),   // C-415: its own cares
                      expression: (as && drawnAs(as, faceOf(artName(d.species)))) || daemonExpression(store, now, undefined, d.species, caresFor(store, d.personality)),   // C-119: drawn by every host
                      thrive: thriveOf(store, now),                 // C-207: the glow and the small marks, drawn by every host
                      den: den(row?.types ?? []),                                      // C-113: where it is drawn
                      grown: grown(d, store), margin,
                      evolved: ev ? { from: was, to: d.name, at: ev.at } : null };   // C-184: told once by each board
    // C-357, THE MASK: a week unanswered, and it stops sending -- no board is told the book is held until one is answered
    if (d && readSubtle(bytes).held && !maskOf(store, now).mask) subtle = senseFor(store, d.friendship, daemonFeelings(store, now, null, caresFor(store, d.personality), d.species), now, virtueHeldToday(profile.wisdom, now));   // T-510
    if (d) {
      const msg = firstSight(store, bytes, now), held = readHermetic(bytes, store).held;
      hermetic = { held: held ? 1 : 0, first: msg ? 1 : 0 };   // C-238
      halloween = halloweenView(store, d.species, held, now);   // C-240
    }
  }
  const dd = deviceDay(t.day.day, deviceSettings(store).palette);   // C-90: the palette the user chose
  // C-33: where a device on the Wi-Fi finds this server -- only when it listens on the network at all
  return { date: t.date, edition: t.edition, season: t.season, server, sky: skyOf(h),   // C-312: the aurora's, for every screen
           companion: companionId(store), cardNote: noteFor(store),   // C-124: whose cards are ours; a note to write
           // C-71: the time, for a device with a clock to set (the watch): seconds since 1970, and the local offset in minutes
           clock: { epoch: Math.floor(now.getTime() / 1000), offset: -now.getTimezoneOffset() },
           settings: deviceSettings(store, deviceId),   // C-159: its own over the shared
           holiday: today_, casino,                           // C-149: how a board dresses today; the CASINO's coins
           ...giftNews(store),                                // C-185: the HANDSHAKE given, told once on each board
           ...(freshDream(store, now) ? { dream: freshDream(store, now) } : {}),
           ...(findAsked(store, deviceId, now) ? { find: findAsked(store, deviceId, now) } : {}),   // C-174: FIND, this device only   // C-200: the night's dream, the module's once it comes
           ...(lostOf(store, deviceId) ? { lost: lostOf(store, deviceId) } : {}),   // C-675: LOST -- its message and a way home, this device only
           world: { watch: context.watch, weather: weather && { kind: weather.kind, tempC: weather.tempC, city: weather.city } },   // C-158
           beacons: ownBeacons(store).map((b) => b.peer).join(","),     // C-15: our companions' tags, never a meeting
           netsRev: new SharedNetworks(store).rev(),     // C-93: the shared networks changed: a device reports and takes them
           casts: castsForDevice(store, now),            // C-134: the last ten minutes' broadcasts; a board drops ids it has
           play,                                         // T-426: the instrument, on the boards with keys
           ...(subtle ? { subtle } : {}),                // C-203: what there is to read, and how often a lean is right
           hermetic,                                     // C-238: THE HERMETIC LAYER held; the hour's first sight still to be said
           ...(isGlass(deviceId) ? { glass: glassForDevice(store, now.getTime()) } : {}),   // C-262: a T-Glass's one screen
           ...(askedOf(store, "battles", deviceId, now) ? { battle: askedOf(store, "battles", deviceId, now) } : {}),   // C-328: a battle asked of this device
           ...(togetherNow(h, store, deviceId, now) ?? {}),   // C-327: in a household space with another device's daemon
           ...(halloween ? { halloween } : {}),          // C-240: the costume, a treat just left
           // C-73: the Xenith day -- the virtue over its shadow, the chakra and the day's theme
           day: { name: t.day.day, colour: t.day.colour, note: t.day.note, virtue: t.day.cue, chakra: t.day.chakra,
                  theme: t.day.theme, menu: dd.menu, led: dd.led },
           step: t.next ? { id: t.next.step.id, text: t.next.step.text, goal: t.next.goal, milestone: t.next.milestone } : null, daemon, party };
}


// C-327: the other daemon in this device's household space, as a device draws it -- its picture, name and level, the
// side this device's own stands on, and a care given on either in the last minute and a half
function togetherNow(h: Host, store: Store, deviceId: string, now: Date) {
  const v = togetherView(store, awayNow(h), deviceId, now);
  if (!v) return null;
  const d = v.daemon;
  return { together: { device: v.device, side: v.side, since: v.since, until: v.until, care: v.care,
                       daemon: d && { slot: d.slot, species: d.species, name: d.name, nickname: d.nickname, level: d.level,
                                      art: `/art/party/${d.slot}.png`, artKey: artKeyOf(d) } } };
}

export function ownBeacons(store: Store): { peer: string; at: number }[] {
  try { return JSON.parse(store.getSetting("beacons.own") ?? "[]"); } catch { return []; }
}

