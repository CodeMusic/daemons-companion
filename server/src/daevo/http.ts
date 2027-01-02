// BRAIN: none -- storage: DAEVO's requests, answered on the hub
// The hub's only: never imported by core.ts, routes.ts, carry.ts, party.ts or tvs.ts (those reach the phone's bundle).
// C-860: a TV asks for itself; a paired phone, or the hub's own machine, names the TV with ?tv=. The hub's own machine,
// with no key, may do all of this but say which person it is (C-870: the TVs are its too).
//
//   /api/daevo/party            the TV's party, who each daemon in it is, and whether the save was readable (C-870);
//                               POST {op: add | remove | lead, personality}
//   /api/daevo/members          the household's people, who is watching the TV, and which one a phone is; POST
//                               {op: add | rename | remove | me}, never a TV's; op me is a paired phone's only
//   /api/daevo/watching         POST {members}
//   /api/daevo/rate             POST {member, title, step, by?}
//   /api/daevo/ratings?member=  their latest rating of each title
//   /api/daevo/tvs              never a TV's: the TVs, and POST /api/daevo/tvs/forget {device}
//   /api/daevo/tvs/code         POST: a code that pairs a TV and nothing else (C-870); never a TV's, and at home only
//   /api/daevo/library?from=&most=  the household's videos by title, 200 at a time, with their total;
//                               /api/daevo/library/<id> one of them. Each says whether it plays on Apple TV, and why not
//   /api/daevo/play             POST {id}, a TV's only (C-874): {ticket, urls, until}, a ticket for that film on its node;
//                               404 not here, 409 cannot play (reason) or away
//   /api/daevo/library/held?node=  what a node is held to have; POST library/offer {node, name, add?, gone?} and
//                               library/forget {node}. These three are never a TV's
//
// Every word a person reads is DRAFT.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Ctx } from "../hoard/http.js";
import { cleanNodeId, cleanNodeName } from "../shared/nodes.js";
import type { Store } from "../shared/store.js";
import { LIST_MOST, type Library, type Video } from "./library.js";
import { PARTY_MOST, partyAdd, partyClear, partyLead, partyOf, partyRemove, partyShown } from "./party.js";
import type { People } from "./people.js";
import { playsOf } from "./plays.js";
import { urlsFor, type Media, type PlayTickets } from "./playtickets.js";
import type { Taste } from "./taste.js";
import { forgetTv, isTv, tvs } from "./tvs.js";

export const isDaevoApi = (path: string) => path.startsWith("/api/daevo/");
export type Daevo = {
  store: Store; taste: Taste; people: People; library: Library; tickets: PlayTickets;
  media: (node: string) => Media | null;   // C-874: where a node last said its films are served
  away: () => number[] | null;   // the personalities of the daemons away now; null: the save cannot be read
  // what a TV names and draws a daemon by; art is a path under /art/. Each is null when the hub does not know it
  who: (personality: number) => { name: string | null; species: number | null; art: string | null };
  tv: string | null;             // the device id of the TV whose key asks
  paired: () => boolean;         // C-874: that key is still that TV's, asked again once a request has been read
  home: boolean;                 // C-870: neither through the relay nor from outside
  tvCode: () => { code: string; minutes: number; lan: unknown };
};

const withPlays = (v: Video) => ({ ...v, ...playsOf(v.facts) });
const OPS = { add: partyAdd, remove: partyRemove, lead: partyLead };
/** each change to the people, and what it answers; `key` is the asking phone's own, which only `me` reads */
const PEOPLE_OPS = {
  add: (D: Daevo, b: any) => ({ member: D.people.add(b.name) }),
  rename: (D: Daevo, b: any) => ({ member: D.people.rename(b.id, b.name) }),
  remove: (D: Daevo, b: any) => {
    D.store.together(() => { D.people.remove(b.id); D.taste.forgetMember(b.id); });
    return { ok: true };
  },
  me: (D: Daevo, b: any, key: string | null) => { D.people.claim(key!, b.id); return { me: D.people.mine(key!) }; },
};
/** what each thing party.ts, taste.ts, people.ts and library.ts throw answers */
const REFUSALS: Record<string, number> = { "full": 409, "not here": 404, "step": 400, "unknown member": 400, "title": 400, "name": 400, "taken": 409, "offer": 400 };
const refusal = (message: string) => Object.hasOwn(REFUSALS, message) ? REFUSALS[message] : 500;

/** DAEVO's requests. true: answered */
export async function daevoApi(D: Daevo, req: IncomingMessage, res: ServerResponse, c: Ctx): Promise<boolean> {
  if (!isDaevoApi(c.path)) return false;
  const { method, path, url, send } = c;
  const no = (status: number, error: string) => { send(res, status, { error }); return true; };
  try {
    if (!D.tv && !c.who) return no(403, "DAEVO is the household's: pair this device first");   // DRAFT
    const named = url.searchParams.get("tv");
    if (D.tv && named !== null && named !== D.tv) return no(403, "tv");
    const tv = D.tv ?? named ?? "";
    const known = (m: string) => D.people.known(m);
    // with no save to read nobody is known to have come home, so the whole party is shown, and none joins
    const away = path === "/api/daevo/party" ? D.away() : null;
    const isAway = (p: number) => away === null || away.includes(p);
    if (path === "/api/daevo/tvs" || path === "/api/daevo/tvs/forget" || path === "/api/daevo/tvs/code") {
      if (method === "POST" && path === "/api/daevo/tvs/code") {
        if (D.tv) return no(403, "a TV's key shows no code");   // DRAFT
        if (!D.home) return no(403, "a TV is paired at home, on the home network or the tailnet");   // DRAFT
        send(res, 200, D.tvCode()); return true;
      }
      if (D.tv) return no(403, "a TV does not see or forget the household's TVs");   // DRAFT
      if (method === "GET" && path === "/api/daevo/tvs") { send(res, 200, { tvs: tvs(D.store) }); return true; }
      if (method === "POST" && path === "/api/daevo/tvs/forget") {
        const device = (await c.body(req))?.device;
        if (typeof device !== "string" || !isTv(D.store, device)) return no(404, "not here");
        D.store.together(() => { forgetTv(D.store, device); partyClear(D.store, device); D.taste.forget(device); });
        D.tickets.endTv(device);
        send(res, 200, { ok: true }); return true;
      }
    }
    const held = path === "/api/daevo/library/held";
    if (held || path === "/api/daevo/library/offer" || path === "/api/daevo/library/forget") {
      // past the gate above, a caller with no TV's key is a paired phone or the hub's own machine
      if (D.tv) return no(403, "a TV only reads the library");   // DRAFT
      // cleanNodeId answers "node" for nothing at all, which would be one machine's id
      const nodeOf = (raw: unknown) => (typeof raw === "string" && /[A-Za-z0-9._-]/.test(raw) ? cleanNodeId(raw) : "");
      if (method === "GET" && held) {
        const node = nodeOf(url.searchParams.get("node"));
        if (!node) return no(400, "node");
        send(res, 200, { held: D.library.held(node) }); return true;
      }
      if (method === "POST" && !held) {
        const b = await c.body(req);
        const node = nodeOf(b?.node);
        if (!node) return no(400, "node");
        send(res, 200, path.endsWith("/offer") ? D.library.offer(node, cleanNodeName(b?.name, node), b?.add ?? [], b?.gone ?? [])
          : { forgotten: D.library.forget(node) });
        return true;
      }
    }
    if (method === "GET" && path === "/api/daevo/library") {
      const count = (name: string, otherwise: number, most: number) => {
        const n = Number(url.searchParams.get(name) ?? otherwise);
        return Number.isSafeInteger(n) && n >= 0 ? Math.min(n, most) : otherwise;
      };
      const all = D.library.list(), from = count("from", 0, all.length), most = count("most", LIST_MOST, LIST_MOST) || LIST_MOST;
      send(res, 200, { videos: all.slice(from, from + most).map(withPlays), total: all.length, from }); return true;
    }
    const id = /^\/api\/daevo\/library\/([0-9a-f]{16})$/.exec(path)?.[1];
    if (method === "GET" && id) {
      const video = D.library.one(id);
      if (!video) return no(404, "not here");
      send(res, 200, { video: withPlays(video) }); return true;
    }
    if (method === "POST" && path === "/api/daevo/play") {
      if (!D.tv) return no(403, "only a TV plays a film");   // DRAFT
      const asked = (await c.body(req))?.id;
      // forgotten or paired again while its request was being read
      if (!D.paired()) return no(403, "this TV is not paired");   // DRAFT
      const video = typeof asked === "string" ? D.library.one(asked) : null;
      if (!video) return no(404, "not here");   // DRAFT
      const can = playsOf(video.facts);
      if (!can.plays) { send(res, 409, { error: "cannot play", reason: can.why }); return true; }   // DRAFT
      const media = D.media(video.node);
      if (!media || !urlsFor(media, c.asker, "").length) return no(409, "away");   // DRAFT
      const { ticket, until } = D.tickets.make(D.tv, video);
      send(res, 200, { ticket, urls: urlsFor(media, c.asker, ticket), until }); return true;
    }
    if ((path === "/api/daevo/party" || path === "/api/daevo/watching") && !D.tv && !isTv(D.store, tv)) return no(400, "tv");

    if (method === "GET" && path === "/api/daevo/party") {
      const party = partyShown(partyOf(D.store, tv), isAway);
      const shown = party.daemons.map((personality) => ({ personality, ...D.who(personality) }));
      send(res, 200, { party, most: PARTY_MOST, shown, readable: away !== null }); return true;
    }
    if (method === "GET" && path === "/api/daevo/members") {
      const me = !D.tv && c.key ? D.people.mine(c.key) : null;
      send(res, 200, { members: D.people.list(), watching: D.taste.watching(tv).filter(known), me }); return true;
    }
    if (method === "GET" && path === "/api/daevo/ratings") { send(res, 200, { ratings: D.taste.ratings(url.searchParams.get("member") ?? "") }); return true; }
    if (method === "POST") {
      const b = await c.body(req);
      if (path === "/api/daevo/party") {
        const p = b?.personality;
        if (!Number.isInteger(p) || p < 0 || p > 0xffffffff) return no(400, "personality");
        if (typeof b.op !== "string" || !Object.hasOwn(OPS, b.op)) return no(400, "op");
        if (b.op === "add" && !away?.includes(p)) return no(409, "home");
        send(res, 200, { party: partyShown(OPS[b.op as keyof typeof OPS](D.store, tv, p, isAway), isAway) }); return true;
      }
      if (path === "/api/daevo/members") {
        if (D.tv) return no(403, "only a phone or the hub names people");   // DRAFT
        if (typeof b?.op !== "string" || !Object.hasOwn(PEOPLE_OPS, b.op)) return no(400, "op");
        if (b.op === "me" && !c.key) return no(403, "only a paired phone says who it is");   // DRAFT
        send(res, 200, PEOPLE_OPS[b.op as keyof typeof PEOPLE_OPS](D, b, c.key)); return true;
      }
      if (path === "/api/daevo/watching") {
        if (!Array.isArray(b?.members)) return no(400, "unknown member");
        send(res, 200, { watching: D.taste.setWatching(tv, b.members, known) }); return true;
      }
      if (path === "/api/daevo/rate") {
        const by = b?.by ?? null;
        if (by !== null && !Number.isInteger(by)) return no(400, "by");
        send(res, 200, { rating: D.taste.rate(b?.member, b?.title, b?.step, by, known) }); return true;
      }
    }
    return no(404, "not found");
  } catch (e) {
    const { message, status } = e as Error & { status?: number };
    return no(status ?? refusal(message), message);
  }
}
