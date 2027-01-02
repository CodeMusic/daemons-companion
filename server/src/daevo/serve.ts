// BRAIN: none -- files: one film of the offered folder, served to whoever holds the hub's ticket for it
// A worker's only. C-874: it answers GET and HEAD /v/<ticket> and nothing else. The hub is asked what a ticket opens;
// a ticket is never logged whole and never in an error's words.
import { constants } from "node:fs";
import { lstat, open, realpath, type FileHandle } from "node:fs/promises";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { hostname, networkInterfaces } from "node:os";
import { join, sep } from "node:path";
import { VIDEO_FILE } from "./facts.js";
import { inside } from "./library.js";
import { TICKET, cleanMedia, isTailnet } from "./playtickets.js";
import { DISK_MS, Late, stillOut, timely } from "./scan.js";

export const PORT = 4761;
const GOOD_MS = 10 * 60_000, REFUSED_MS = 60_000, GOOD_MOST = 200, REFUSED_MOST = 1000;
const ASKS_MOST = 30, ASKS_MS = 60_000, AT_ONCE = 16, CHUNK = 256 * 1024;
const HUB_MS = 5000, ADDRESSES_MOST = 8;
const DISK_AT_ONCE = 2, CONNECTIONS_MOST = 64, HEADERS_MS = 10_000, REQUEST_MS = 15_000;
const WAIT_MS = 60_000, LOOKS = 12;   // how long an answer nobody reads is kept, and how often its ticket is looked at meanwhile

/** MESH_MEDIA_PORT, or the default when it is not a port the hub would take */
export function mediaPort(v: unknown): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : PORT;
}

/** where a TV may reach this machine: its local name, its home addresses, then its tailnet ones; only what the hub takes */
export function addressesOf(interfaces = networkInterfaces(), host = hostname()): string[] {
  const all = [`${host.split(".")[0]}.local`, ...Object.values(interfaces).flatMap((i) => i ?? []).filter((i) => !i.internal && i.family === "IPv4").map((i) => i.address)];
  const good = [...new Set(all)].filter((a) => cleanMedia({ port: PORT, addresses: [a] }));
  const tailnet = good.filter(isTailnet).slice(0, ADDRESSES_MOST - 1);
  return [...good.filter((a) => !isTailnet(a)).slice(0, ADDRESSES_MOST - tailnet.length), ...tailnet];
}

export type Asked = { path: string; size: number; until: number } | null;

/** the hub's word on a ticket, as one node asks it: null is its own refusal, and anything else that is no answer throws */
export function askerFor(o: { hub: string; key: string; node: string; fetch?: typeof fetch }): (ticket: string) => Promise<Asked> {
  return async (ticket) => {
    const r = await (o.fetch ?? fetch)(`${o.hub}/api/mesh/ticket`, { method: "POST", signal: AbortSignal.timeout(HUB_MS),
      headers: { authorization: `Bearer ${o.key}`, "content-type": "application/json" }, body: JSON.stringify({ ticket, node: o.node }) });
    if (r.status === 404 && (await r.json().catch(() => null))?.error === "no") return null;
    if (!r.ok) throw new Error(`the hub answered ${r.status} about a ticket`);   // DRAFT
    const { path, size, until } = await r.json() as Record<string, unknown>;
    if (typeof path !== "string" || !Number.isSafeInteger(size) || !Number.isFinite(until)) throw new Error("the hub's answer about a ticket made no sense");   // DRAFT
    return { path, size: size as number, until: until as number };
  };
}

type Opens = NonNullable<Asked>;

/** what each ticket opens, as the hub last said; "busy" when an unknown one cannot be asked about now */
function ticketsOf(o: { ask: (ticket: string) => Promise<Asked>; now: () => number; log?: (line: string) => void }) {
  // apart, so that wrong tickets cannot push out a film that is playing; each oldest first
  const good = new Map<string, { opens: Opens; again: number }>(), refused = new Map<string, number>();
  const asking = new Map<string, Promise<Opens | null | "busy">>();
  let asks: number[] = [];   // when unknown tickets were asked about

  const keep = <V>(map: Map<string, V>, most: number, ticket: string, v: V) => {
    map.delete(ticket); map.set(ticket, v);
    if (map.size > most) map.delete(map.keys().next().value!);
  };
  async function askHub(ticket: string): Promise<Opens | null | "busy"> {
    const was = good.get(ticket);
    let opens: Asked;
    try { opens = await o.ask(ticket); }
    catch {   // the hub gave no answer: what it said before stands until the ticket's own end
      if (!was) return "busy";
      was.again = o.now() + REFUSED_MS;
      return was.opens;
    }
    if (!opens) { good.delete(ticket); keep(refused, REFUSED_MOST, ticket, o.now() + REFUSED_MS); return null; }
    if (!was) o.log?.(`daevo: a film was asked for, ticket ${ticket.slice(0, 6)}`);   // DRAFT
    keep(good, GOOD_MOST, ticket, { opens, again: o.now() + GOOD_MS });
    return opens;
  }
  return async (ticket: string): Promise<Opens | null | "busy"> => {
    const now = o.now(), known = good.get(ticket), live = (x: Opens | null | "busy") => (x === "busy" || (x && x.until > o.now()) ? x : null);
    if (known && (known.again > now || known.opens.until <= now)) return live(known.opens);
    if ((refused.get(ticket) ?? 0) > now) return null;
    let answer = asking.get(ticket);
    if (!answer) {
      if (!known) {   // one already good is asked again whatever the count, or a flood would keep an ended ticket open
        asks = asks.filter((at) => at > now - ASKS_MS);
        if (asks.length >= ASKS_MOST) return "busy";
        asks.push(now);
      }
      answer = askHub(ticket).finally(() => asking.delete(ticket));
      asking.set(ticket, answer);
    }
    return live(await answer);
  };
}

type Disk = <T>(call: () => Promise<T>, patient?: boolean) => Promise<T>;
/** the disk, asked two things at once at most: a stuck one would take every thread node reads disks with.
    While a call is late, all but the patient (a file being closed) are turned away with Late. */
function diskOf(ms: number): Disk {
  let busy = 0, stuck = 0, waiting: { go: () => void; fail: (e: Error) => void; patient: boolean }[] = [];
  const free = () => { const next = waiting.shift(); if (next) next.go(); else busy--; };
  return async (call, patient = false) => {
    if (stuck && !patient) throw new Late();
    if (busy < DISK_AT_ONCE) busy++;
    else await new Promise<void>((go, fail) => waiting.push({ go, fail, patient }));
    let over = false;
    const doing = call().finally(() => { if (over) stuck--; over = true; free(); });
    try { return await timely(doing, ms); }
    catch (e) {
      if (e instanceof Late && !over) {
        over = true; stuck++;
        for (const w of waiting) if (!w.patient) w.fail(e);
        waiting = waiting.filter((w) => w.patient);
      }
      throw e;
    }
  };
}
const shut = (disk: Disk, file: FileHandle) => { void disk(() => file.close(), true).catch(() => {}); };

/** the film opened, or null when it is not one to serve. Every check but the path's shape is of the file that was opened. */
async function openFilm(dir: string, film: Opens, disk: Disk): Promise<FileHandle | null> {
  if (!VIDEO_FILE.test(film.path) || !inside(film.path)) return null;
  const at = join(dir, film.path);
  let file: FileHandle | undefined, ok = false, left = false;
  try {
    file = await disk(async () => {
      const f = await open(at, constants.O_RDONLY | constants.O_NONBLOCK);   // a pipe would hold the open
      if (left) shut(disk, f);
      return f;
    });
    const f = file, is = await disk(() => f.stat({ bigint: true }));
    if (!is.isFile() || is.size !== BigInt(film.size)) return null;
    const root = await disk(() => realpath(dir)), real = await disk(() => realpath(at));
    if (!real.startsWith(root.endsWith(sep) ? root : root + sep) || !VIDEO_FILE.test(real)) return null;
    const there = await disk(() => lstat(real, { bigint: true }));   // a link may have been swapped since the open
    ok = there.dev === is.dev && there.ino === is.ino;
    return ok ? file : null;
  } catch (e) {
    left = true;
    if (e instanceof Late) throw e;
    return null;
  } finally { if (!ok && file) shut(disk, file); }
}

/** the bytes asked for; null for the whole file, "past" when there are none */
function rangeOf(header: string | undefined, size: number): { from: number; to: number } | "past" | null {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) { const last = Math.min(Number(m[2]), size); return last ? { from: size - last, to: size - 1 } : "past"; }
  const from = Number(m[1]), to = m[2] ? Number(m[2]) : Infinity;
  if (to < from) return null;
  return from < size ? { from, to: Math.min(to, size - 1) } : "past";
}

// only an MP4 or a MOV is ever given a ticket, whatever its name ends in
const typeOf = (path: string) => (/\.mov$/i.test(path) ? "video/quicktime" : "video/mp4");
const refuse = (res: ServerResponse, status: number, headers: Record<string, string> = {}) => { res.writeHead(status, { "content-length": "0", connection: "close", ...headers }).end(); };
/** until it takes more: false when the caller went, `good` says no, or nothing was taken for `ms` */
async function room(res: ServerResponse, socket: Socket, good: () => Promise<boolean>, ms: number): Promise<boolean> {
  for (let looked = 0; ; looked++) {
    if (res.destroyed || socket.destroyed) return false;
    if (!res.writableNeedDrain) return true;
    if (looked === LOOKS || !await good()) return false;
    if (!res.writableNeedDrain || res.destroyed || socket.destroyed) continue;
    await new Promise<void>((done) => {
      // an answer queued behind another on its connection has no socket yet, and never says close
      const go = () => { clearTimeout(timer); res.off("drain", go); res.off("close", go); socket.off("close", go); done(); };
      const timer = setTimeout(go, ms / LOOKS);
      res.on("drain", go); res.on("close", go); socket.on("close", go);
    });
  }
}

/** the node's one door, not yet listening */
export function mediaServer(o: { dir: string; ask: (ticket: string) => Promise<Asked>; now?: () => number; log?: (line: string) => void;
  stalled?: () => boolean; readMs?: number; waitMs?: number }): Server {
  const disk = diskOf(o.readMs ?? DISK_MS), stalled = o.stalled ?? stillOut, wait = o.waitMs ?? WAIT_MS;
  const opens = ticketsOf({ ask: o.ask, now: o.now ?? Date.now, log: o.log });
  let answering = 0;

  async function answer(ticket: string, film: Opens, range: string | undefined, head: boolean, res: ServerResponse, socket: Socket) {
    const good = async () => { const now = await opens(ticket); return now !== null && now !== "busy"; };
    const file = await openFilm(o.dir, film, disk);
    if (!file) return refuse(res, 404);
    try {
      const part = head ? null : rangeOf(range, film.size);
      if (part === "past") return refuse(res, 416, { "content-range": `bytes */${film.size}` });
      const { from, to } = part ?? { from: 0, to: film.size - 1 };
      res.writeHead(part ? 206 : 200, { "content-type": typeOf(film.path), "content-length": String(to - from + 1), "accept-ranges": "bytes",
        ...(part ? { "content-range": `bytes ${from}-${to}/${film.size}` } : {}) });
      if (head) return void res.end();
      for (let at = from; at <= to;) {
        // one answer may last the whole film
        if (!await room(res, socket, good, wait) || stalled() || !await good()) return void res.destroy();
        const some = Buffer.allocUnsafe(Math.min(CHUNK, to - at + 1));
        const { bytesRead } = await disk(() => file.read(some, 0, some.length, at));
        if (!bytesRead) return void res.destroy();   // it is shorter than it was
        at += bytesRead;
        if (res.destroyed || socket.destroyed) return;
        res.write(some.subarray(0, bytesRead));
      }
      res.end();
    } finally { shut(disk, file); }
  }

  const server = createServer({ headersTimeout: HEADERS_MS, requestTimeout: REQUEST_MS, connectionsCheckingInterval: HEADERS_MS / 2 }, async (req, res) => {
    res.on("error", () => {});
    try {
      const ticket = req.url?.startsWith("/v/") ? req.url.slice(3) : "";
      if ((req.method !== "GET" && req.method !== "HEAD") || !TICKET.test(ticket)) return refuse(res, 404);
      const film = await opens(ticket);
      if (!film) return refuse(res, 404);
      if (film === "busy" || answering >= AT_ONCE || stalled()) return refuse(res, 503);
      answering++;
      try { await answer(ticket, film, req.headers.range, req.method === "HEAD", res, req.socket); }
      finally { answering--; }
    } catch { if (res.headersSent) res.destroy(); else refuse(res, 503); }
  });
  server.maxConnections = CONNECTIONS_MOST;
  server.timeout = 2 * wait;   // the last of an answer, already handed over, that nobody reads
  server.on("connection", (socket) => { socket.setMaxListeners(0); });   // one for each answer queued on it
  return server;
}
