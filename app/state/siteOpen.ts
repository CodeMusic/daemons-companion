// C-739: a site asked for -- from the widget, a lock-screen key, TALK's "open ..." -- opens the site pane
// (shared/ui/SitePane.tsx) over whatever is showing. C-752: out of the pane itself, so platform/ (commandsRun.ts) and
// shell/ can ask for one without importing a screen.
import { Linking, Platform } from "react-native";
import type { SiteId } from "../../server/src/shared/places";
import { SITES } from "./places";
import { jingle } from "../sound/jingles";

let asked: SiteId | null = null;
const heard = new Set<(s: SiteId | null) => void>();
export function openSite(s: SiteId) {
  if (Platform.OS === "web") { const u = SITES[s].url; if (u) Linking.openURL(u).catch(() => {}); return; }
  asked = s; heard.forEach((f) => f(s));
  jingle(`site:${s}`);
}
export const closeSite = () => { asked = null; heard.forEach((f) => f(null)); };
export const siteAsked = () => asked;
export function onSite(f: (s: SiteId | null) => void) { heard.add(f); return () => { heard.delete(f); }; }
