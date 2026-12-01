// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-174 (the user, 2026-10-21: "gps could be shown on the companion app"; 2026-10-27, by multiple choice: "walks + regular
// polling so u can track its location on the iphone app -- also a where am I ping that also makes an audible tone on the
// watch"): where a watch with a GNSS has been. The watch tells each fix as a `where` interaction -- "<lat> <lon> <metres>"
// -- and they are kept here (the store's `where`, the newest first, five hundred of them) for the app's map. Never
// public: only the companion's own clients read them. FIND asks one device to say where it is, and to sound so it can be
// found -- the ask rides that device's own state (`find`), so no other board takes it. No node: imports.
import type { Store } from "./shared/store.js";

export type Fix = { at: string; lat: number; lon: number; metres: number; device: string };
const KEEP = 500;

export function checkFix(detail: string): Omit<Fix, "at" | "device"> | string {
  const [lat, lon, metres] = detail.split(" ").map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0))
    return "a fix is <lat> <lon> <metres>";
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, metres: Number.isFinite(metres) ? Math.max(0, Math.round(metres)) : 0 };
}
export function fixesOf(store: Store, device?: string): Fix[] {
  let l: Fix[] = [];
  try { const j = JSON.parse(store.getSetting("where") ?? "[]"); l = Array.isArray(j) ? j : []; } catch { /* none */ }
  return device ? l.filter((f) => f.device === device) : l;
}
export function keepFix(store: Store, f: Omit<Fix, "at" | "device">, device: string, now = new Date()): Fix {
  const fix: Fix = { ...f, at: now.toISOString(), device };
  // C-175: the same fix told twice (over LoRa by another board, and later by the watch's own outbox) is kept once
  const had = fixesOf(store);
  const same = had.find((x) => x.device === device && x.at === fix.at && x.lat === fix.lat && x.lon === fix.lon);
  if (same) return same;
  // newest first, a fix told late (C-199) put in its place among the rest
  const list = [fix, ...had].sort((a, b) => b.at.localeCompare(a.at));
  store.setSetting("where", JSON.stringify(list.slice(0, KEEP)));
  const asked = store.getSetting(`find.${device}`);
  if (asked && fix.at >= asked) store.setSetting(`find.${device}`, null);   // found: the ask is answered (by a fix since it)
  return fix;
}
// FIND: asked now, for ten minutes (a watch out of reach for longer is not still asked to sound)
export function askFind(store: Store, device: string, now = new Date()) { store.setSetting(`find.${device}`, now.toISOString()); }
export function findAsked(store: Store, device: string, now = new Date()): string | null {
  const at = device ? store.getSetting(`find.${device}`) : null;
  return at && now.getTime() - new Date(at).getTime() < 10 * 60000 ? at : null;
}

// C-174: the distance walked since a time (the app's own midnight), from one device's fixes: the legs between fixes ten minutes or less apart, each
// between eight metres (the receiver's wander) and two kilometres (a gap, not a walk) -- the watch's own rule (gps.cpp)
export function walkedSince(fixes: Fix[], since: Date): number {
  const l = fixes.filter((f) => new Date(f.at) >= since).sort((a, b) => a.at.localeCompare(b.at));
  let m = 0;
  for (let i = 1, from = l[0]; i < l.length; i++) {
    const f = l[i], gap = new Date(f.at).getTime() - new Date(from.at).getTime();
    const leg = metresBetween(from, f);
    if (leg < 8 && gap <= 10 * 60000) continue;           // standing: the leg still starts where it did
    if (gap <= 10 * 60000 && leg < 2000) m += leg;
    from = f;
  }
  return Math.round(m);
}
function metresBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
}

// C-675 (the user, 2026-11-30): FIND MY DAEMON's LOST -- a device carrying a daemon marked LOST, as Find My does: its
// state carries `lost` (a message and a way home, for its screen), and it reports where it is when it next wakes: the hub
// sees it was heard after it was marked (devices.ts lastSeen) and any fix it tells (above). Until it is FOUND again by its
// owner. A device's firmware draws the message once it knows `lost`; one that does not yet still sounds for FIND.
export type Lost = { since: string; message: string; home: string };
const LOST_SAID_MOST = 140;
const said = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, LOST_SAID_MOST);
export function lostOf(store: Store, device: string): Lost | null {
  try { const l = JSON.parse(store.getSetting(`lost.${device}`) ?? "null"); return l && typeof l.since === "string" ? l : null; } catch { return null; }
}
export function markLost(store: Store, device: string, o: { message?: unknown; home?: unknown }, now = new Date()): Lost {
  const l: Lost = { since: now.toISOString(), message: said(o.message) || "This daemon is lost. Please help it home.", home: said(o.home) };   // DRAFT
  store.setSetting(`lost.${device}`, JSON.stringify(l));
  return l;
}
export function markFound(store: Store, device: string) { store.setSetting(`lost.${device}`, null); }
