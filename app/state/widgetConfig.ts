// C-739: WIDGET SETTINGS as this phone keeps them -- SLEEP FROM, the fourth key, the four sites, where HOME goes, the two
// lock-screen keys, TALK ON THE LOCK SCREEN and SOUND EFFECTS -- read once, then from here, and handed to the widget through
// the App Group every time they change (platform/widget.ts shareConfig). Always cleaned (server/src/shared/places.ts), so
// a site taken away, or a tab gone, is NONE here and on the widget, never a dead key.
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { clean, type WidgetConfig } from "../../server/src/shared/places";
import { KNOWN } from "./places";
import { WIDGET } from "../platform/net";

let kept: WidgetConfig | null = null;
const heard = new Set<(c: WidgetConfig) => void>();
const NAME = "widget-config.json";

function readRaw(): unknown {
  try {
    if (Platform.OS === "web") return JSON.parse(globalThis.localStorage?.getItem(NAME) ?? "null");
    const { File, Paths }: typeof import("expo-file-system") = require("expo-file-system");
    const f = new File(Paths.document, NAME);
    return f.exists ? JSON.parse(f.textSync()) : null;
  } catch { return null; }
}
function writeRaw(c: WidgetConfig) {
  try {
    if (Platform.OS === "web") { globalThis.localStorage?.setItem(NAME, JSON.stringify(c)); return; }
    const { File, Paths }: typeof import("expo-file-system") = require("expo-file-system");
    const f = new File(Paths.document, NAME);
    if (!f.exists) f.create();
    f.write(JSON.stringify(c));
  } catch { /* kept for this run only */ }
}

/** the settings now */
export function widgetConfig(): WidgetConfig {
  if (!kept) { kept = clean(readRaw() as Partial<WidgetConfig> | null, KNOWN); WIDGET?.shareConfig(kept); }
  return kept;
}
/** change some of them: kept, handed to the widget, and every screen that shows them told */
export function setWidgetConfig(part: Partial<WidgetConfig>) {
  kept = clean({ ...widgetConfig(), ...part }, KNOWN);
  writeRaw(kept);
  WIDGET?.shareConfig(kept);
  heard.forEach((f) => f(kept!));
}
export function useWidgetConfig(): [WidgetConfig, (part: Partial<WidgetConfig>) => void] {
  const [c, setC] = useState(widgetConfig);
  useEffect(() => { heard.add(setC); return () => { heard.delete(setC); }; }, []);
  return [c, setWidgetConfig];
}
/** SOUND EFFECTS on: the new jingles play (the care's own phrases, music and speech always do) */
export const sfxOn = () => widgetConfig().sfx;
