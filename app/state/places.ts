// C-739: THE PLACES as this app shows them -- every tab (read from TABS, so a tab added or removed is offered or not at
// once) and every site a key may open, each with its name, its icon and where it is. The rules over them are
// server/src/shared/places.ts's. Nothing private is a site here (docs/WIDGET-SITES.md). Every word DRAFT.
import { SHOWN_TABS, TABS } from "./types";
import { SITE_IDS, type PlaceId, type SiteId } from "../../server/src/shared/places";

export type Site = {
  name: string;               // in settings and the pane's header; the widget shows only the icon
  icon: number;               // app/assets/sites/<id>.png, drawn by app/tools/site-icons.py
  url?: string;               // a site on the open web
  hub?: "/admin/" | "/hoard/"; // a page the hub serves, opened as THE ENGINE ROOM's are (shared/ui/engineRoom.tsx)
  keyName?: string;           // the localStorage key the hub's page reads this phone's key from
  says: string[];             // what TALK's "open ..." hears for it
};

export const SITES: Record<SiteId, Site> = {
  gate: { name: "THE GATE", icon: require("../assets/sites/gate.png"), url: "https://daemons.codemusic.ca/", says: ["gate", "the gate", "front door"] },
  blog: { name: "THE BLOG", icon: require("../assets/sites/blog.png"), url: "https://blog.daemons.codemusic.ca/", says: ["blog", "the blog"] },
  dashboard: { name: "THE DASHBOARD", icon: require("../assets/sites/dashboard.png"), url: "https://dashboard.daemons.codemusic.ca/", says: ["dashboard", "the dashboard"] },
  eudaimonia: { name: "EUDAIMONIA", icon: require("../assets/sites/eudaimonia.png"), url: "https://eudaimonia.daemons.codemusic.ca/", says: ["eudaimonia"] },
  engine: { name: "THE ENGINE ROOM", icon: require("../assets/sites/engine.png"), hub: "/admin/", keyName: "engine-room.key", says: ["engine room", "the engine room", "engine"] },
  hoard: { name: "THE HOARD", icon: require("../assets/sites/hoard.png"), hub: "/hoard/", keyName: "hoard.key", says: ["hoard", "the hoard"] },
  downdrift: { name: "DOWNDRIFT", icon: require("../assets/sites/downdrift.png"), url: "https://downdrift.daemons.codemusic.ca/", says: ["downdrift", "down drift", "the downdrift studio"] },
  // the impulses design (EUDAIMONIA, 2026-12-13): SOCIAL, the daemons' feed, signed in on the site
  social: { name: "SOCIAL", icon: require("../assets/sites/social.png"), url: "https://eudaimonia.daemons.codemusic.ca/dashboard#social", says: ["social", "the feed", "social feed"] },
  projects: { name: "PROJECTS", icon: require("../assets/sites/projects.png"), url: "https://projects.daemons.codemusic.ca/", says: ["projects", "the tickets", "tickets"] },
};

type Tab = (typeof TABS)[number];
const TAB_NAME: Partial<Record<Tab, string>> = { aether: "THE AETHER", dev: "</>" };
export const tabName = (t: Tab) => TAB_NAME[t] ?? t.toUpperCase();
export const siteOf = (p: PlaceId): SiteId | null => (p.startsWith("site:") && (SITE_IDS as readonly string[]).includes(p.slice(5)) ? (p.slice(5) as SiteId) : null);
export const tabOf = (p: PlaceId): Tab | null => (p.startsWith("tab:") && (TABS as readonly string[]).includes(p.slice(4)) ? (p.slice(4) as Tab) : null);

/** what a place is called in settings */
export function placeName(p: PlaceId): string {
  if (p === "none") return "NONE";
  if (p === "talk") return "TALK";
  const s = siteOf(p), t = tabOf(p);
  return s ? SITES[s].name : t ? tabName(t) : "NONE";
}

/** every place that exists now -- what clean() keeps */
export const KNOWN: PlaceId[] = [...SHOWN_TABS.map((t) => `tab:${t}`), ...SITE_IDS.map((s) => `site:${s}`)];

/** the places a kind of key may choose from, before the no-two-keys rule (free) */
export function placeOptions(kind: "fourth" | "home" | "site" | "lock"): PlaceId[] {
  const tabs = SHOWN_TABS.map((t) => `tab:${t}`), sites = SITE_IDS.map((s) => `site:${s}`);
  if (kind === "home") return tabs;
  if (kind === "site") return sites;
  if (kind === "lock") return ["talk", ...tabs, ...sites];
  return [...tabs, ...sites];
}

/** the places TALK's "open ..." can name */
export const SPOKEN_PLACES: { id: PlaceId; names: string[] }[] = [
  ...SITE_IDS.map((s) => ({ id: `site:${s}`, names: SITES[s].says })),
  ...SHOWN_TABS.map((t) => ({ id: `tab:${t}`, names: [t, tabName(t).toLowerCase()] })),
];
