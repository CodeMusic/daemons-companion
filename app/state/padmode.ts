// BRAIN: none -- whether this device is held and pressed like a game handheld
// C-696: HANDHELD MODE -- the companion used with buttons. AUTO is on where Android says a controller is built in (the
// Retroid Pocket 5), and from the first press of one joined to any other Android device until it goes; the settings can
// force it either way. Every handheld-only behaviour asks useHandheld(), never
// which device this is. Also AT LAUNCH: what the app opens on. Both are kept on this device.
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import PAD from "../modules/daemons-pad";
import { placeOf, setPlace } from "./place";

export type PadMode = "auto" | "on" | "off";
export type Launch = "companion" | "game";

const asked = Platform.OS === "web" && (() => { try { return new URLSearchParams(globalThis.location?.search ?? "").get("handheld") === "1"; } catch { return false; } })();
/** The buttons can move through the app here: Android, and the site opened with ?handheld=1 (to try it with a keyboard).
 *  Everywhere else -- the iPhone, the iPad, the site -- the shared controls are the plain ones, untouched. */
export const PAD_READY = Platform.OS === "android" || asked;

const BUILT_IN = (() => { try { return Platform.OS === "android" && !!PAD?.builtIn?.(); } catch { return false; } })();
const heard = new Set<() => void>();
const hear = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };

let pressed = false;                                          // a controller that is not built in, once it is used
if (Platform.OS === "android" && !BUILT_IN) {
  const now = (on: boolean) => { if (on !== pressed) { pressed = on; heard.forEach((f) => f()); } };
  try {
    PAD?.addListener("onNav", () => now(true));
    let there = false;                                       // gone only once one was there: the list is also said as listening starts
    PAD?.addListener("onPad", (e) => { if (there && !e.held.length) now(false); there = e.held.length > 0; });
  } catch { /* a build without it */ }
}

export const padMode = () => placeOf<PadMode>("pad.mode", "auto");
export function setPadMode(m: PadMode) { setPlace("pad.mode", m); heard.forEach((f) => f()); }
export const handheld = () => PAD_READY && (asked || (padMode() === "auto" ? BUILT_IN || pressed : padMode() === "on"));
export const useHandheld = () => useSyncExternalStore(hear, handheld, handheld);
export const usePadMode = () => useSyncExternalStore(hear, padMode, padMode);

export const atLaunch = (): Launch => (Platform.OS === "android" ? placeOf<Launch>("pad.launch", "companion") : "companion");
export const setAtLaunch = (l: Launch) => setPlace("pad.launch", l);
