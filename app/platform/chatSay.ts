// BRAIN: thalamus (relay, gate) -- which voice may say a daemon's written answer, by ring
// C-795: CHAT's sounds, and how far what they are made from may go. ANYWHERE: any voice the hub has; AT HOME: the hub is
// told so; THIS PHONE: the phone's own voice, and no song, since another mind would write its words. Plain code: the
// hub, the phone and the player are given to it (chatVoice.ts), so server/test/chathear.test.ts runs it. Every word DRAFT.
import type { Hold, OneSound } from "../sound/oneSound";
import type { Ring } from "./mesh";

export type Spoke = { stream?: string; audioBase64?: string | null; final?: boolean; since?: number };   // since: what chatVoicesGone() was as it was asked for
export type SayDeps = {
  sound: OneSound;
  ring: () => Promise<Ring>;
  hubAway: () => boolean;
  kept: (words: string) => string | null;                                          // made before, and on this phone
  ask: (daemon: number, text: string, ring: Ring) => Promise<Spoke>;
  uriOf: (words: string, r: Spoke) => string | null;                               // what to play of the hub's answer, kept where it can be
  play: (uri: string, h: Hold) => Promise<void>;
  onPhone: ((text: string, h: Hold) => Promise<void>) | null;                      // its own voice, if it has one
  sing: (about: string, who: { daemon: number; species: number }, ring: Ring, h: Hold) => Promise<void>;
};

export function makeChatSay(o: SayDeps) {
  return {
    /** what it wrote, aloud in its voice: `key` is the message's; asked for again, it stops */
    speak: (key: string, daemon: number, text: string) => o.sound.toggle(key, async (h) => {
      const words = `chat:${daemon}:${text}`, kept = o.kept(words);
      if (kept) return o.play(kept, h);
      const ring = await o.ring();
      if (ring !== "phone" && !o.hubAway()) {
        let r: Spoke | null = null;
        try { r = await o.ask(daemon, text, ring); }
        catch (e) { if ((e as { code?: string }).code === "home") throw e; }        // else this phone's voice
        if (!h.still()) return;
        const uri = r && o.uriOf(words, r);
        if (uri) return o.play(uri, h);
      }
      if (!h.still()) return;
      if (!o.onPhone) throw new Error("No voice could say it just now.");
      return o.onPhone(text, h);
    }),
    /** its own song, about something */
    sing: (key: string, who: { daemon: number; species: number }, about: string) => o.sound.toggle(key, async (h) => {
      const ring = await o.ring();
      if (ring === "phone") throw new Error("It sings with the hub, and THE MIND is set to THIS PHONE.");
      if (h.still()) return o.sing(about, who, ring, h);
    }),
  };
}
