// C-753: a small choice this device remembers -- on the phone with its keys, in the browser on the site. Never a reason to
// fail: what cannot be kept is remembered for this visit only.
import * as SecureStore from "expo-secure-store";
import { KEEP, ON_PHONE } from "./net";

export async function remembered(key: string): Promise<string | null> {
  try { return (ON_PHONE ? await SecureStore.getItemAsync(key, KEEP) : globalThis.localStorage?.getItem(`daemons-${key}`)) ?? null; } catch { return null; }
}
export function remember(key: string, value: string) {
  try { if (ON_PHONE) SecureStore.setItemAsync(key, value, KEEP).catch(() => {}); else globalThis.localStorage?.setItem(`daemons-${key}`, value); }
  catch { /* for this visit only */ }
}
