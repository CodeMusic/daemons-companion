// C-290: this file runs on the phone too (C-111) if the app imports it, so keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- the AETHER's FIND MY DAEMON, worked out from what the hub already knows
// C-642 (the user, 2026-11-30, by multiple choice): FIND MY DAEMON -- like Find My: where each daemon is now, from what
// already says so. A daemon AWAY is carried on a device (damagotchi/carry.ts: the watch, the phone's widget, a
// handheld) or on none, when it is at the hub. A device with a GNSS tells its fixes (where.ts, C-174, the walks C-333
// read), so the daemon's place is the newest fix of a device that carries it; a device without one is shown by when it
// was last heard, with no place on the map. The hub itself has a place only if the household has said where home is.
//
//   WHOSE      each daemon has an OWNER, a member of the household who CLAIMED it (one that no one has claimed is
//              listed to members with no place at all, to be claimed). Its place is seen by its owner ONLY -- unless the
//              owner chooses to SHOW THE HOUSEHOLD. Never a friend (aether/friends.ts), never a link, never public.
//   LOST       C-675: a daemon's devices marked LOST show a message and a way home on their screens, and report where they
//              are when they next wake (where.ts `lost`); PLAY A SOUND is FIND's chirp (where.ts askFind).
//
// A plain answer about plain values: api.ts hands in what the store holds. Every word a person reads is DRAFT.
import type { Fix } from "../where.js";
import type { Store } from "../shared/store.js";

export type Daemonish = { personality: number; species: number; nickname: string; name: string; level: number };
export type DeviceSeen = { id: string; kind: string; name: string; lastSeen: string; battery: { percent: number; charging: boolean } | null };
/** who owns which daemon (by personality), and whose daemons the household may see */
export type Owning = { owners: Record<string, string>; shown: Record<string, boolean>; names: Record<string, string> };
export type Lost = { since: string; message: string; home: string };
export type FindAsker = { key: string; name: string; link?: string; friends?: string[]; keeper?: boolean };

export type Place = { lat: number; lon: number; metres: number; at: string; by: string };   // by: the device that told it
export type Found = {
  personality: number; species: number; nickname: string; name: string; level: number;
  mine: boolean; owner: string | null; shown: boolean;            // owner: the owner's name, as the household knows it
  claimable: boolean;                                             // no one owns it yet
  on: (DeviceSeen & { lost: Lost | null; heardSinceLost: boolean; sounding: boolean })[];   // the devices that carry it
  atHub: boolean;                                                 // carried on no device
  place: Place | null;                                            // where it is now, as near as anything says
  canAct: boolean;                                                // PLAY A SOUND, LOST: its owner's (or the household's, if shown)
};

/** the key a daemon is owned by in the store */
export const daemonKey = (personality: number) => String(personality >>> 0);
/** may this asker see where it is: its owner; the household too if its owner said so; never a link or a friend */
export function canSeePlace(owner: string | null, shown: boolean, who: FindAsker): boolean {
  if (!who.key || who.link) return false;
  if (owner === who.key) return true;
  return !!owner && shown;
}

/** every daemon this asker may know of, and where those they may see are */
export function findMy(o: {
  away: Daemonish[]; byDevice: Record<string, Daemonish>; devices: DeviceSeen[]; fixes: Fix[]; owning: Owning; who: FindAsker;
  home: Omit<Place, "at" | "by"> | null; lost: Record<string, Lost>; sounding: Record<string, boolean>; now: Date;
}): Found[] {
  const { who } = o;
  if (!who.key || who.link) return [];                            // only a member of the household asks here
  const devs = new Map(o.devices.map((d) => [d.id, d]));
  const out: Found[] = [];
  for (const d of o.away) {
    const k = daemonKey(d.personality), owner = o.owning.owners[k] ?? null, shown = o.owning.shown[k] === true;
    const see = canSeePlace(owner, shown, who);
    if (owner && !see) continue;                                  // someone else's, kept to themselves: not listed at all
    const carriers = Object.entries(o.byDevice).filter(([, x]) => x.personality >>> 0 === d.personality >>> 0).map(([id]) => id);
    const on = see ? carriers.map((id) => {
      const dv = devs.get(id) ?? { id, kind: id.replace(/-[0-9a-f]{6}$/, ""), name: id, lastSeen: "", battery: null };
      const lost = o.lost[id] ?? null;
      return { ...dv, lost, heardSinceLost: !!lost && !!dv.lastSeen && dv.lastSeen > lost.since, sounding: o.sounding[id] === true };
    }) : [];
    // its place: the newest fix of a device that carries it -- or home, at the hub, when the household said where that is
    let place: Place | null = null;
    if (see) {
      const fix = o.fixes.filter((f) => carriers.includes(f.device)).sort((a, b) => b.at.localeCompare(a.at))[0];
      if (fix) place = { lat: fix.lat, lon: fix.lon, metres: fix.metres, at: fix.at, by: devs.get(fix.device)?.name ?? fix.device };
      else if (!carriers.length && o.home) place = { ...o.home, at: o.now.toISOString(), by: "the hub" };
    }
    out.push({ personality: d.personality >>> 0, species: d.species, nickname: d.nickname, name: d.name, level: d.level,
      mine: owner === who.key, owner: owner ? (owner === who.key ? who.name : o.owning.names[k] ?? "a member of the household") : null, shown,
      claimable: !owner, on, atHub: see && !carriers.length, place, canAct: see && carriers.length > 0 });
  }
  return out.sort((a, b) => Number(b.mine) - Number(a.mine) || a.nickname.localeCompare(b.nickname));
}

/** a place said by a person ("lat lon"), checked as a watch's fix is */
export function homeOf(lat: unknown, lon: unknown): Omit<Place, "at" | "by"> | string {
  const a = Number(lat), b = Number(lon);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180 || (a === 0 && b === 0)) return "home is a latitude and a longitude";   // DRAFT
  return { lat: Math.round(a * 1e6) / 1e6, lon: Math.round(b * 1e6) / 1e6, metres: 0 };
}

// ---- who owns which daemon, as the hub keeps it (the store's `aether.find`) ----
const KEY = "aether.find", HOME = "aether.home";
export class FindError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export function owningOf(store: Store): Owning {
  try { const o = JSON.parse(store.getSetting(KEY) ?? "{}"); return { owners: o.owners ?? {}, shown: o.shown ?? {}, names: o.names ?? {} }; }
  catch { return { owners: {}, shown: {}, names: {} }; }
}
const keepOwning = (store: Store, o: Owning) => store.setSetting(KEY, JSON.stringify(o));
/** a member says a daemon no one owns is theirs; one that is someone's already is not taken from them */
export function claim(store: Store, personality: number, who: FindAsker): Owning {
  if (!who.key || who.key === "here" || who.link) throw new FindError(403, "a member of the household claims a daemon from their own device");   // DRAFT
  const o = owningOf(store), k = daemonKey(personality);
  if (o.owners[k] && o.owners[k] !== who.key) throw new FindError(409, "that daemon is someone else's");   // DRAFT
  o.owners[k] = who.key; o.names[k] = who.name.slice(0, 60);
  keepOwning(store, o); return o;
}
/** its owner lets it go: no one's again, its place seen by no one */
export function letGo(store: Store, personality: number, who: FindAsker): Owning {
  const o = owningOf(store), k = daemonKey(personality);
  if (o.owners[k] !== who.key) throw new FindError(403, "only its owner lets it go");   // DRAFT
  delete o.owners[k]; delete o.names[k]; delete o.shown[k];
  keepOwning(store, o); return o;
}
/** its owner shows its place to the household, or keeps it to themselves again */
export function showHousehold(store: Store, personality: number, on: boolean, who: FindAsker): Owning {
  const o = owningOf(store), k = daemonKey(personality);
  if (o.owners[k] !== who.key) throw new FindError(403, "only its owner says who sees where it is");   // DRAFT
  if (on) o.shown[k] = true; else delete o.shown[k];
  keepOwning(store, o); return o;
}
/** where home is -- the hub's place, for a daemon carried on no device. A keeper's to say (DRAFT) */
export function homeSaid(store: Store): Omit<Place, "at" | "by"> | null {
  try { const h = JSON.parse(store.getSetting(HOME) ?? "null"); return h && Number.isFinite(h.lat) ? { lat: h.lat, lon: h.lon, metres: 0 } : null; } catch { return null; }
}
export function setHome(store: Store, lat: unknown, lon: unknown, clear = false): Omit<Place, "at" | "by"> | null {
  if (clear) { store.setSetting(HOME, null); return null; }
  const h = homeOf(lat, lon);
  if (typeof h === "string") throw new FindError(400, h);
  store.setSetting(HOME, JSON.stringify({ lat: h.lat, lon: h.lon }));
  return h;
}
