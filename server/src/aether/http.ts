// BRAIN: none -- storage: THE AETHER's requests, answered on the hub
// The hub's only: never imported by core.ts or routes.ts.
// C-673 (the user, 2026-11-30): THE AETHER -- the household's own cloud. THE HOARD keeps its own requests (hoard/http.ts);
// the rest of THE AETHER is asked here, by a paired device (a member of the household), never by a stranger:
//
//   /api/aether                     what THE AETHER holds for whoever asks: their friends, their codes waiting
//   /api/aether/friends/...         C-644: an invite code made, a code entered, a friend revoked
//   /api/aether/find/...            C-642: FIND MY DAEMON -- where each daemon is; a daemon claimed, let go, shown to the
//                                   household; where home is (a keeper's)
//
// Every word a person reads is DRAFT.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Ctx } from "../hoard/http.js";
import type { Store } from "../shared/store.js";
import type { Fix } from "../where.js";
import { claim, findMy, homeSaid, letGo, setHome, showHousehold, owningOf, type Daemonish, type DeviceSeen } from "./findmy.js";
import type { Friends } from "./friends.js";

export const isAetherApi = (path: string) => path === "/api/aether" || path.startsWith("/api/aether/");
/** what FIND MY DAEMON reads, as api.ts has it now: the daemons AWAY, which device carries which, every device, every fix */
export type FindIn = { away: Daemonish[]; byDevice: Record<string, Daemonish>; devices: DeviceSeen[]; fixes: Fix[] };
export type Aether = { friends: Friends; store: Store; find: () => FindIn; keeper: (who: NonNullable<Ctx["who"]>) => boolean };

/** THE AETHER's requests. true: answered */
export async function aetherApi(A: Aether, req: IncomingMessage, res: ServerResponse, c: Ctx): Promise<boolean> {
  if (!isAetherApi(c.path)) return false;
  const { method, path, send } = c;
  try {
    const who = c.who;
    if (!who) { send(res, 403, { error: "THE AETHER is the household's: pair this device first" }); return true; }   // DRAFT
    if (method === "GET" && path === "/api/aether") {
      send(res, 200, { me: { key: who.key, name: who.name }, friends: A.friends.of(who), waiting: A.friends.waiting(who) });
      return true;
    }
    // C-642: FIND MY DAEMON -- seen by its owner, and the household if its owner says so; never by a friend
    const found = () => {
      const i = A.find();
      return { daemons: findMy({ ...i, owning: owningOf(A.store), who, home: homeSaid(A.store), lost: {}, sounding: {}, now: new Date() }),
               home: homeSaid(A.store), keeper: A.keeper(who) };
    };
    if (method === "GET" && path === "/api/aether/find") { send(res, 200, found()); return true; }
    if (method === "GET" && path === "/api/aether/friends") { send(res, 200, { friends: A.friends.of(who), waiting: A.friends.waiting(who) }); return true; }
    if (method === "POST") {
      const b = await c.body(req);
      // C-644: FRIENDS BY INVITE CODE
      if (path === "/api/aether/friends/invite") { send(res, 200, A.friends.invite(who)); return true; }
      if (path === "/api/aether/friends/enter") { send(res, 200, A.friends.enter(b?.code, who)); return true; }
      const personality = Number(b?.personality);
      if (path === "/api/aether/find/claim") { claim(A.store, personality, who); send(res, 200, found()); return true; }
      if (path === "/api/aether/find/letgo") { letGo(A.store, personality, who); send(res, 200, found()); return true; }
      if (path === "/api/aether/find/show") { showHousehold(A.store, personality, b?.household === true, who); send(res, 200, found()); return true; }
      if (path === "/api/aether/find/home") {
        if (!A.keeper(who)) { send(res, 403, { error: "where home is, a keeper of THE HOARD says" }); return true; }   // DRAFT
        setHome(A.store, b?.lat, b?.lon, b?.clear === true); send(res, 200, found()); return true;
      }
      if (path === "/api/aether/friends/revoke") { A.friends.revoke(String(b?.id ?? ""), who); send(res, 200, { friends: A.friends.of(who) }); return true; }
    }
    send(res, 404, { error: "not found" });
  } catch (e) { send(res, (e as { status?: number }).status ?? 500, { error: (e as Error).message }); }
  return true;
}
