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
