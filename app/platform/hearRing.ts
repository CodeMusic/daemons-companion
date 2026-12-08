// BRAIN: thalamus (relay, gate) -- which ear may hear a recording, by ring
// C-795: how far a recording may go to be heard. ANYWHERE: this phone's ear, which may send it to Apple where the phone cannot
// do it alone, else the hub's. ONLY AT HOME: this phone's ear on the phone itself, else the hub's. ONLY THIS PHONE: on the
// phone itself, or not at all. Plain code: the ears are given to it, so server/test/chathear.test.ts runs it. Every word DRAFT.
import type { Ring } from "./mesh";

export type Ears = {
  can: boolean;                                    // this phone may be asked
  any: () => Promise<string>;                      // its ear, wherever Apple does the hearing
  here: (() => Promise<string>) | null;            // its ear, on the phone itself; null in a build too old to say so
  hub: (() => Promise<string>) | null;             // the hub's; null when it is out of reach
};

export async function hearBy(ring: Ring, e: Ears): Promise<string> {
  const mine = !e.can ? null : ring === "anywhere" ? e.any : e.here;
  let why = "", quiet = false;                     // quiet: it was listened to, and nothing was said
  if (mine) try {
    const words = (await mine()).trim();
    if (words || ring === "phone") return words;
    quiet = true;
  } catch (x) { why = (x as Error).message; }
  if (ring === "phone") throw new Error(`This phone could not hear it by itself, and THE MIND is set to ONLY THIS PHONE.${why ? ` (${why})` : ""}`);
  if (!e.hub && quiet) return "";
  if (!e.hub) throw new Error("Nothing could hear it: this phone cannot, and the hub is out of reach.");
  return (await e.hub()).trim();
}
