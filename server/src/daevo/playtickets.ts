// BRAIN: none -- storage: the tickets that open one film each on the node that holds it, and where that node is
// C-874: the hub's only (node:crypto). In memory: a hub restart ends every ticket, and the TV asks again.
// A ticket is never logged and never in an error's words; only its SHA-256 is kept.
import { createHash, randomBytes } from "node:crypto";
import { isIPv4 } from "node:net";
import { isPrivate, isTailnet as onTailnet } from "../hoard/route.js";

export const TICKET_MS = 12 * 3600_000, TICKETS_PER_TV = 8;
export const TICKET = /^[A-Za-z0-9_-]{43}$/;

type Kept = { tv: string; node: string; path: string; size: number; until: number };
const hashOf = (ticket: string) => createHash("sha256").update(ticket).digest("hex");

export class PlayTickets {
  private now: () => number;
  private kept = new Map<string, Kept>();   // by hash, oldest first

  constructor(now: () => number = Date.now) { this.now = now; }

  make(tv: string, v: { id: string; node: string; path: string; size: number }): { ticket: string; until: number } {
    for (const [hash, k] of this.kept) if (k.until <= this.now()) this.kept.delete(hash);
    const held = [...this.kept].filter(([, k]) => k.tv === tv);
    for (const [hash] of held.slice(0, Math.max(0, held.length - TICKETS_PER_TV + 1))) this.kept.delete(hash);
    const ticket = randomBytes(32).toString("base64url"), until = this.now() + TICKET_MS;
    this.kept.set(hashOf(ticket), { tv, node: v.node, path: v.path, size: v.size, until });
    return { ticket, until };
  }

  /** what a ticket opens, for the node that holds it; null never says what was wrong */
  ask(ticket: unknown, node: unknown): { path: string; size: number; until: number } | null {
    if (typeof ticket !== "string" || !TICKET.test(ticket)) return null;
    const k = this.kept.get(hashOf(ticket));
    return k && k.node === node && k.until > this.now() ? { path: k.path, size: k.size, until: k.until } : null;
  }

  endTv(tv: string): void {
    for (const [hash, k] of this.kept) if (k.tv === tv) this.kept.delete(hash);
  }
}

export type Media = { port: number; addresses: string[] };
const ADDRESSES_MOST = 8;
const HOST = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.local)?$/i;

/** IPv4 in 100.64.0.0/10 */
export const isTailnet = (address: string): boolean => isIPv4(address) && onTailnet(address);

function reachable(a: unknown): a is string {
  if (typeof a !== "string") return false;
  if (isIPv4(a)) return isTailnet(a) || (isPrivate(a) && !a.startsWith("127."));
  // a URL reads some names as numbers: 134744072 is 8.8.8.8
  return HOST.test(a) && a.toLowerCase() !== "localhost" && URL.canParse(`http://${a}`) && new URL(`http://${a}`).hostname === a.toLowerCase();
}

/** where a node says its films are served; null unless all of it is good */
export function cleanMedia(x: unknown): Media | null {
  const { port, addresses } = (x ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(port) || (port as number) < 1024 || (port as number) > 65535) return null;
  if (!Array.isArray(addresses) || !addresses.length || addresses.length > ADDRESSES_MOST || !addresses.every(reachable)) return null;
  return { port: port as number, addresses: [...addresses] };
}

// a TV anywhere but at home may be in another house, where a home address is someone else's machine: it is given none
const atHome = (asker: string) => asker === "::1" || (isIPv4(asker) && isPrivate(asker));
/** home addresses first for an asker at home or on the hub's own machine; any other gets the tailnet ones only */
export function urlsFor(media: Media, asker: string, ticket: string): string[] {
  const tailnet = media.addresses.filter(isTailnet), home = media.addresses.filter((a) => !isTailnet(a));
  return (atHome(asker) ? [...home, ...tailnet] : tailnet).map((a) => `http://${a}:${media.port}/v/${ticket}`);
}
