// C-738, C-584: a care's press -- its own id, so the hub counts it once however often it is sent, and when it was made, so
// one sent late counts for then (the server's routes.ts pressedAt). Plain code, tested in server/test/press-late.test.ts.
export const CARE = /^\/api\/daemon\/(feed|water|train|sleep|wake)$/;   // C-301: and WAKE
export const pressId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
type Held = { path: string; body: unknown };

/** The kept queue with this request added. A care gets an id and a time, unless it came with its own (the widget's, kept by
 *  the widget too and sent again each time the app opens); one already held is not held twice. */
export function hold(queue: Held[], path: string, body: unknown, now = new Date()): Held[] {
  if (!CARE.test(path)) return [...queue, { path, body }];
  const b = { ...(body as { press?: string; at?: string } | undefined) };
  if (b.press && queue.some((q) => (q.body as { press?: string } | undefined)?.press === b.press)) return queue;
  if (!b.press) { b.press = pressId(); b.at = now.toISOString(); }
  return [...queue, { path, body: b }];
}

// C-87 (the user, 2026-10-08: "the phone doesn't lose any data"): every write that can wait is kept on the phone when
// the companion cannot be reached, and sent in order when it answers. Only what needs an answer NOW is not kept --
// talking, a voice, a SYNC of the save, the Mac's own dialogs, pairing, and the handheld told to do something this
// moment (run a routine, send a remote, join a network), its own song sung with new words (C-795: kept, it would be sung to
// nobody) -- and, C-795, a CHAT, whose turns wait in state/chatTurns.ts and whose deleting must not. A setting is kept once: only the latest of each is sent.
export const NOT_KEPT = /^\/api\/(accounts\/|chat\/|trade\/claim|ai\/|paint$|sing\/own(\?|$)|sync|save\/|games?\/|where\/find|device\/talk\/|art|pair|settings\/(pick|reveal|network|relay)|device\/(run|remote|wifi|network)|networks)/;

// The handheld's own reports through this phone are kept by its bridge (handheld.ts, in order, with the board's id), so
// they are not kept here as well -- or a tick made away from home would arrive twice.
export const keepable = (path: string) => !NOT_KEPT.test(path) && (!path.startsWith("/api/device/") || path === "/api/device/settings");
