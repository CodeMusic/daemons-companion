// C-290: this file runs on the phone too (C-111) -- keep it free of Node-only APIs (node:*, fs).
// C-739 (the user, 2026-12-04): THE PLACES a key can go to -- the widget's four sites and its fourth key, the two lock-screen
// keys and the site pane's home -- and the one rule over them: no place is on two keys at once ("as u select/populate them,
// the drop down for the others remove that option"). NONE is always offered. A place is "tab:<tab>", "site:<site>", "none"
// or "talk". The list of what exists is the app's (app/state/places.ts, the tabs read from TABS), so it never goes stale.

export type PlaceId = string;
/** the sites a key may open -- nothing private is ever one (docs/WIDGET-SITES.md) */
export const SITE_IDS = ["gate", "blog", "eudaimonia", "engine", "dashboard", "hoard", "downdrift", "projects", "social"] as const;
export type SiteId = (typeof SITE_IDS)[number];

export type WidgetConfig = {
  sleepFrom: number;          // the hour the widget's TRAIN turns to SLEEP (it was DUSK_HOUR, 18)
  fourth: PlaceId;            // the widget's fourth key in CARE
  sites: PlaceId[];           // the four keys in SITES
  home: PlaceId;              // where the site pane's home button goes: a tab
  lock: PlaceId[];            // the two lock-screen keys
  lockTalk: boolean;          // TALK on the lock screen, without opening the app (iOS 18, BETA)
  sfx: boolean;               // the new jingles; the care's own phrases, music and speech are never switched off here
};

export const DEFAULT_CONFIG: WidgetConfig = {
  sleepFrom: 18, fourth: "tab:journey", sites: ["site:gate", "site:blog", "site:eudaimonia", "site:engine"],
  home: "tab:today", lock: ["none", "none"], lockTalk: false, sfx: true,
};

// C-793 (the user, 2026-12-07): the four a phone began with before -- a phone still keeping exactly these gets today's four
const OLD_SITES = "site:gate,site:dashboard,site:engine,site:hoard";

/** what slot `i` may still choose: everything in `all` not held by another slot, and NONE */
export function free(chosen: PlaceId[], i: number, all: PlaceId[]): PlaceId[] {
  const taken = new Set(chosen.filter((c, j) => j !== i && c !== "none"));
  return ["none", ...all.filter((p) => p !== "none" && !taken.has(p))];
}

// a row of slots made safe: unknown ids NONE, a repeat after the first NONE, padded or cut to `n`
function slots(v: unknown, n: number, ok: (p: PlaceId) => boolean): PlaceId[] {
  const seen = new Set<PlaceId>();
  const row = Array.isArray(v) ? v.slice(0, n) : [];
  const out = row.map((p) => {
    if (typeof p !== "string" || p === "none" || !ok(p) || seen.has(p)) return "none";
    seen.add(p);
    return p;
  });
  while (out.length < n) out.push("none");
  return out;
}

/** a kept config read back: anything unknown, repeated or out of range put right, so the widget never shows a dead key */
export function clean(c: Partial<WidgetConfig> | null | undefined, known: PlaceId[]): WidgetConfig {
  const has = new Set(known), d = DEFAULT_CONFIG;
  c = c ?? {};
  const hour = typeof c.sleepFrom === "number" && Number.isFinite(c.sleepFrom) ? Math.round(c.sleepFrom) : d.sleepFrom;
  return {
    sleepFrom: Math.min(23, Math.max(12, hour)),
    fourth: typeof c.fourth === "string" && (has.has(c.fourth) || c.fourth === "talk") && c.fourth !== "none" ? c.fourth : d.fourth,
    sites: c.sites === undefined || String(c.sites) === OLD_SITES ? [...d.sites] : slots(c.sites, 4, (p) => p.startsWith("site:") && has.has(p)),
    home: typeof c.home === "string" && c.home.startsWith("tab:") && has.has(c.home) ? c.home : d.home,
    lock: c.lock === undefined ? [...d.lock] : slots(c.lock, 2, (p) => has.has(p) || p === "talk"),
    lockTalk: c.lockTalk === true,
    sfx: c.sfx !== false,
  };
}
