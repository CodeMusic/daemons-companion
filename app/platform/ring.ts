// BRAIN: thalamus (relay, gate) -- how far each kind of thought may go
// C-795: THE MIND's rings, kept on this phone (out of mesh.ts): net.ts asks them too, for what may go by the relay.
import * as SecureStore from "expo-secure-store";

export type Ring = "anywhere" | "home" | "phone";
export type Kind = "talk" | "guide";
export const RINGS: Record<Kind, Ring[]> = { talk: ["anywhere", "home", "phone"], guide: ["anywhere", "home"] };
const KEEP = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

/** as it was chosen; throws when it cannot be read */
export async function ringKept(kind: Kind): Promise<Ring> {
  const r = await SecureStore.getItemAsync(`mind.ring.${kind}`);
  if (r && (RINGS[kind] as string[]).includes(r)) return r as Ring;
  if (kind === "talk" && (await SecureStore.getItemAsync("mind.thinker")) === "phone") return "phone";   // C-280's THIS PHONE
  return "anywhere";
}
export async function ringOf(kind: Kind): Promise<Ring> {
  try { return await ringKept(kind); } catch { return "anywhere"; }   // the first ring
}
/** what CHAT sends goes by this: one that cannot be read is taken for AT HOME */
export const chatRing = (): Promise<Ring> => ringKept("talk").catch(() => "home" as const);
export async function setRing(kind: Kind, r: Ring) {
  await SecureStore.setItemAsync(`mind.ring.${kind}`, r, KEEP);
  if (kind === "talk") await SecureStore.deleteItemAsync("mind.thinker").catch(() => {});
}
