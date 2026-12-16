// C-801: CHAT's Sing (the user, 2026-12-16: the Tiiny's app sings at once, at home or away) -- the daemon's own verse
// starts as soon as it is on this phone, while the hub writes and sings a new one about what was said; that one follows
// if it comes in time. Plain code, tested in server/test/chatsong.test.ts.
import type { Hold } from "./oneSound";

/** one ready to be heard: its words, how long it lasts, and what starts it */
export type Ready = { words: string; ms: number; start: () => void };
export type Parts = {
  own: () => Promise<Ready | null>;
  about: () => Promise<Ready | null>;
  pause: (ms: number) => Promise<unknown>;
  now?: () => number;
};
export const NEW_WITHIN_MS = 40_000;   // from the tap: the new one is waited for no longer

export async function singChat(h: Hold, p: Parts): Promise<void> {
  const now = p.now ?? Date.now, began = now();
  let next: Ready | null | undefined;
  p.about().then((r) => { next = r; }, () => { next = null; });
  const hear = async (r: Ready) => {
    r.start(); h.begun(r.words);
    for (const until = now() + r.ms; h.still() && now() < until;) await p.pause(200);
  };
  const own = await p.own().catch(() => null);
  if (!h.still()) return;
  if (own) await hear(own);
  while (next === undefined && h.still() && now() - began < NEW_WITHIN_MS) await p.pause(200);
  if (!h.still()) return;
  if (next) await hear(next);
  else if (!own) throw new Error("It could not sing just now. Try again in a moment.");   // DRAFT
}
