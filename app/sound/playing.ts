// C-795: how a sound being played is going, read again and again -- so one that iOS stopped (a call, a headphone pulled out)
// is over here too, and is not shown as playing for ever. Plain code, tested in server/test/chatroom.test.ts.
export const LOAD_MS = 20_000, STILL_MS = 4000;
export type Heard = { playing: boolean; at: number; buffering: boolean };

/** each reading, given with the time: not begun yet; begun just now; going; stopped from outside; or never began */
export function playing(start: number): (h: Heard, now: number) => "loading" | "begun" | "going" | "stopped" | "failed" {
  let began = false, last = 0, moved = start;
  return (h, now) => {
    if (!began) {
      if (h.playing && h.at > 0) { began = true; last = h.at; moved = now; return "begun"; }
      return now - start > LOAD_MS ? "failed" : "loading";
    }
    if (h.at !== last) { last = h.at; moved = now; }
    return now - moved > (h.buffering ? LOAD_MS : STILL_MS) ? "stopped" : "going";
  };
}
