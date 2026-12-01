// BRAIN: none -- storage: THE HOARD's own site, and its sign-in's requests (C-648)
// The hub's only: never imported by core.ts or routes.ts.
// The user, 2026-11-30, by multiple choice: THE HOARD gets a site of its own -- a page on the hub at /hoard/, plain
// files beside THE ENGINE ROOM's, which is also what its public name (aether.daemons.codemusic.ca) opens -- signed into
// with a name and a passkey (signin.ts). The page is the GALLERY: everything the person may read, each thing with the
// versions made of it as tabs, the SPELLS that can be cast on it, and the queue of what is being made.
//
//   /hoard/, /hoard/<file>       the page and its files (hoard-site/), no key: they hold nothing of anyone's
//   /api/hoard-signin/...        the sign-in: a code and a new passkey, a passkey's answer, signing out
//
// THE HOARD's own requests (/api/hoard/...) and its door (/hoard/d/, /hoard/s/, /hoard/ping) are http.ts's.
// Every word a person reads is DRAFT.
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { serveSite } from "../site/site.js";
import { isHoardDoor, type Ctx } from "./http.js";
import { siteOf, type SignIn } from "./signin.js";

export const HOARD_SITE_DIR = fileURLToPath(new URL("../../hoard-site/", import.meta.url));
export const isHoardSitePath = (path: string) => (path === "/hoard" || path.startsWith("/hoard/")) && !isHoardDoor(path);
export const isHoardSignIn = (path: string) => path === "/api/hoard-signin" || path.startsWith("/api/hoard-signin/");

export function serveHoardSite(req: IncomingMessage, res: ServerResponse, path: string) {
  if (path === "/hoard") { res.writeHead(308, { location: "/hoard/" }); return res.end(); }
  return serveSite(HOARD_SITE_DIR, req, res, path.slice("/hoard".length) || "/", true);
}

type SignCtx = Ctx & { bearer: string | null; phoneName: string | null; host: string; secure: boolean };

/** the sign-in's requests. true: answered */
export async function hoardSignIn(S: SignIn, req: IncomingMessage, res: ServerResponse, c: SignCtx): Promise<boolean> {
  if (!isHoardSignIn(c.path)) return false;
  const { method, send } = c, name = c.path.slice("/api/hoard-signin".length);
  const site = siteOf(c.host, c.secure), from = c.asker;
  try {
    if (method === "GET" && name === "") {                      // who this browser is, if anyone
      const m = c.who && c.bearer ? S.memberOf(c.who.key) : null;
      send(res, 200, { signedIn: !!c.bearer, name: m?.name ?? c.who?.name ?? null, member: !!m, members: S.members().length, rpId: site.rpId });
      return true;
    }
    if (method !== "POST") { send(res, 404, { error: "not found" }); return true; }
    const b = await c.body(req);
    if (name === "/code") { send(res, 200, S.begin(b.code, site, from)); return true; }            // a code: whose, and the question
    if (name === "/made") { send(res, 200, S.made(b.challenge, b.credential, from)); return true; } // the new passkey: signed in
    if (name === "/ask") { send(res, 200, S.ask(site, from)); return true; }                       // signing in: the question
    if (name === "/in") { send(res, 200, S.in(b.challenge, b.credential ?? {}, from)); return true; } // a passkey's answer
    if (name === "/out") {                                                                         // this browser, forgotten
      if (!c.bearer) { send(res, 200, { ok: true }); return true; }
      S.out(c.bearer, c.phoneName); send(res, 200, { ok: true }); return true;
    }
    if (name === "/mine") {                                    // a code for one more device of one's own
      if (!c.who || !c.bearer) { send(res, 401, { error: "sign in first" }); return true; }   // DRAFT
      send(res, 200, S.ownCode(c.who.key)); return true;
    }
    send(res, 404, { error: "not found" });
  } catch (e) { send(res, (e as { status?: number }).status ?? 500, { error: (e as Error).message }); }
  return true;
}
