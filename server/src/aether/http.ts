// BRAIN: none -- storage: THE AETHER's requests, answered on the hub
// The hub's only: never imported by core.ts or routes.ts.
// C-673 (the user, 2026-11-30): THE AETHER -- the household's own cloud. THE HOARD keeps its own requests (hoard/http.ts);
// the rest of THE AETHER is asked here, by a paired device (a member of the household), never by a stranger:
//
//   /api/aether                     what THE AETHER holds for whoever asks: their friends, their codes waiting
//   /api/aether/friends/...         C-644: an invite code made, a code entered, a friend revoked
//
// Every word a person reads is DRAFT.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Ctx } from "../hoard/http.js";
import type { Friends } from "./friends.js";

export const isAetherApi = (path: string) => path === "/api/aether" || path.startsWith("/api/aether/");
export type Aether = { friends: Friends };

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
    if (method === "GET" && path === "/api/aether/friends") { send(res, 200, { friends: A.friends.of(who), waiting: A.friends.waiting(who) }); return true; }
    if (method === "POST") {
      const b = await c.body(req);
      // C-644: FRIENDS BY INVITE CODE
      if (path === "/api/aether/friends/invite") { send(res, 200, A.friends.invite(who)); return true; }
      if (path === "/api/aether/friends/enter") { send(res, 200, A.friends.enter(b?.code, who)); return true; }
      if (path === "/api/aether/friends/revoke") { A.friends.revoke(String(b?.id ?? ""), who); send(res, 200, { friends: A.friends.of(who) }); return true; }
    }
    send(res, 404, { error: "not found" });
  } catch (e) { send(res, (e as { status?: number }).status ?? 500, { error: (e as Error).message }); }
  return true;
}
