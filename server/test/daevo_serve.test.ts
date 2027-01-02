import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, unlinkSync, writeFileSync } from "node:fs";
import { request, type IncomingMessage, type Server } from "node:http";
import { connect, type AddressInfo } from "node:net";
import type { NetworkInterfaceInfo } from "node:os";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanMedia, TICKET } from "../src/daevo/playtickets.js";
import { stillOut } from "../src/daevo/scan.js";
import { PORT, addressesOf, askerFor, mediaPort, mediaServer, type Asked } from "../src/daevo/serve.js";

// open is the real one unless a test says otherwise
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return { ...real, open: vi.fn(real.open) };
});
const { open: realOpen } = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");

const MIN = 60_000;
const FILM = "films/Example (2001).mp4", BODY = Buffer.from(Array.from({ length: 3000 }, (_, i) => i % 251));
const ticketOf = (n: number | string) => String(n).padStart(43, "t");
const GOOD = ticketOf("good");

const undo: (() => void | Promise<void>)[] = [];
afterEach(async () => { vi.mocked(open).mockReset().mockImplementation(realOpen); for (const u of undo.splice(0).reverse()) await u(); });

function folder(): string {
  const at = mkdtempSync(join(tmpdir(), "daevo-serve-")), dir = join(at, "offered");
  undo.push(() => rmSync(at, { recursive: true, force: true }));
  mkdirSync(join(dir, "films"), { recursive: true });
  writeFileSync(join(dir, FILM), BODY);
  writeFileSync(join(at, "outside.mp4"), BODY);
  return dir;
}

type Got = { status: number; headers: IncomingMessage["headers"]; body: Buffer; cut: boolean };
async function setUp(o: Partial<Parameters<typeof mediaServer>[0]> & { opens?: Record<string, Asked> } = {}) {
  const dir = o.dir ?? folder(), asked: string[] = [], lines: string[] = [], clock = { now: 1_000_000 };
  const opens: Record<string, Asked> = { [GOOD]: { path: FILM, size: BODY.length, until: clock.now + 12 * 60 * MIN }, ...o.opens };
  const server: Server = mediaServer({ now: () => clock.now, log: (l) => lines.push(l), stalled: () => false, ...o, dir,
    ask: async (t) => { asked.push(t); return o.ask ? o.ask(t) : opens[t] ?? null; } });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  undo.push(() => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); }));
  const port = (server.address() as AddressInfo).port;
  const start = (path: string, range?: string, method = "GET") => new Promise<IncomingMessage>((done, fail) =>
    request({ host: "127.0.0.1", port, path, method, agent: false, headers: range ? { range } : {} }, done).on("error", fail).end());
  const get = async (path: string, range?: string, method = "GET"): Promise<Got> => {
    const r = await start(path, range, method), parts: Buffer[] = [];
    const cut = await new Promise<boolean>((done) => { r.on("data", (b) => parts.push(b)); r.on("error", () => done(true)); r.on("end", () => done(false)); });
    return { status: r.statusCode!, headers: r.headers, body: Buffer.concat(parts), cut };
  };
  return { dir, asked, lines, clock, opens, port, start, get, film: (range?: string, method?: string) => get(`/v/${GOOD}`, range, method) };
}
const nothing = { status: 404, body: Buffer.alloc(0) };

describe("what the node answers", () => {
  it("serves a film whole, by its ticket", async () => {
    const s = await setUp(), r = await s.film();
    expect(r).toMatchObject({ status: 200, body: BODY, headers: { "content-type": "video/mp4", "content-length": "3000", "accept-ranges": "bytes" } });
  });
  it("answers 404 with no body to anything else, without asking the hub", async () => {
    const s = await setUp();
    for (const path of ["/", "/v/", "/v/short", `/v/${GOOD}x`, `/v/${GOOD}/`, `/v/${GOOD}?a=1`, `/x/${GOOD}`, `/v/${"%2e".repeat(14)}a`, "/v/../films"])
      expect(await s.get(path), path).toMatchObject(nothing);
    for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) expect(await s.film(undefined, method), method).toMatchObject(nothing);
    expect(s.asked).toEqual([]);
  });
  it("gives HEAD the headers and no body", async () => {
    const r = await (await setUp()).film(undefined, "HEAD");
    expect(r).toMatchObject({ status: 200, headers: { "content-length": "3000", "accept-ranges": "bytes", "content-type": "video/mp4" }, body: Buffer.alloc(0) });
  });
  it("names the type by the file's ending", async () => {
    const dir = folder(), opens: Record<string, Asked> = {};
    for (const ext of ["m4v", "mov", "MP4", "mkv"]) {   // the hub gives a ticket for what is an MP4 inside, whatever its name
      writeFileSync(join(dir, `a.${ext}`), ext);
      opens[ticketOf(ext)] = { path: `a.${ext}`, size: 3, until: 9e12 };
    }
    const s = await setUp({ dir, opens });
    const types = []; for (const ext of ["m4v", "mov", "MP4", "mkv"]) types.push((await s.get(`/v/${ticketOf(ext)}`)).headers["content-type"]);
    expect(types).toEqual(["video/mp4", "video/quicktime", "video/mp4", "video/mp4"]);
  });
});

describe("a range of a film", () => {
  it("is given at both ends and in the middle", async () => {
    const s = await setUp();
    for (const [range, from, to] of [["bytes=0-0", 0, 0], ["bytes=2999-2999", 2999, 2999], ["bytes=-5", 2995, 2999], ["bytes=2990-", 2990, 2999],
                                     ["bytes=100-199", 100, 199], ["Bytes=0-0", 0, 0], ["bytes=2990-9999", 2990, 2999], ["bytes=-9999", 0, 2999]] as const)
      expect(await s.film(range), range).toMatchObject({ status: 206, body: BODY.subarray(from, to + 1),
        headers: { "content-range": `bytes ${from}-${to}/3000`, "content-length": String(to - from + 1), "accept-ranges": "bytes" } });
  });
  it("past the end is refused with the size", async () => {
    const s = await setUp();
    for (const range of ["bytes=3000-", "bytes=3000-3001", "bytes=-0"])
      expect(await s.film(range), range).toMatchObject({ status: 416, headers: { "content-range": "bytes */3000" }, body: Buffer.alloc(0) });
  });
  it("that makes no sense, or is several, is the whole film", async () => {
    const s = await setUp();
    for (const range of ["bytes=5-2", "bytes=-", "lines=0-1", "bytes=0-1,5-6", "bytes=a-b"]) expect(await s.film(range), range).toMatchObject({ status: 200, body: BODY });
  });
});

describe("what the hub is asked", () => {
  it("is one question for ten minutes, however many requests come at once", async () => {
    const s = await setUp();
    await Promise.all([s.film(), s.film("bytes=0-0"), s.film()]);
    s.clock.now += 10 * MIN - 1; await s.film();
    expect(s.asked).toEqual([GOOD]);
    s.clock.now += 1;
    expect((await s.film()).status).toBe(200);
    expect(s.asked).toEqual([GOOD, GOOD]);
  });
  it("ends a film the hub has ended, within ten minutes", async () => {
    const s = await setUp();
    await s.film(); s.opens[GOOD] = null; s.clock.now += 10 * MIN;
    expect((await s.film()).status).toBe(404);
  });
  it("lets a film go on until its ticket's own end while the hub cannot be reached", async () => {
    let down = false;
    const until = 1_000_000 + 60 * MIN;
    const s = await setUp({ ask: async () => { if (down) throw new Error("away"); return { path: FILM, size: BODY.length, until }; } });
    await s.film(); down = true; s.clock.now += 11 * MIN;
    expect((await s.film()).status).toBe(200);
    expect((await s.film()).status).toBe(200);
    expect(s.asked.length).toBe(2);   // not at every request
    s.clock.now = until - 1; expect((await s.film()).status).toBe(200);
    s.clock.now = until; expect((await s.film()).status).toBe(404);
  });
  it("remembers a refusal one minute, and is busy, not refusing, while the hub gives no answer", async () => {
    const s = await setUp(), wrong = `/v/${ticketOf("wrong")}`;
    expect(await s.get(wrong)).toMatchObject(nothing);
    s.clock.now += MIN - 1; await s.get(wrong);
    expect(s.asked.length).toBe(1);
    s.clock.now += 1; await s.get(wrong);
    expect(s.asked.length).toBe(2);
    let down = true;
    const t = await setUp({ ask: async () => { if (down) throw new Error("away"); return { path: FILM, size: BODY.length, until: 9e12 }; } });
    expect(await t.film()).toMatchObject({ status: 503, body: Buffer.alloc(0) });
    down = false; expect((await t.film()).status).toBe(200);
  });
  it("is asked at most 30 times a minute by a thousand wrong tickets, and the film goes on", async () => {
    const s = await setUp();
    await s.film();
    const said: number[] = [];
    for (let i = 0; i < 1000; i += 50) said.push(...await Promise.all(Array.from({ length: 50 }, async (_, k) => (await s.get(`/v/${ticketOf(i + k)}`)).status)));
    expect(s.asked.length).toBe(30);
    expect([404, 503].map((n) => said.filter((x) => x === n).length)).toEqual([29, 971]);   // refused, and not asked; the film was the other ask
    expect(await s.film()).toMatchObject({ status: 200, body: BODY });
    for (let m = 1; m <= 45; m++) {   // past what either memory holds, and past the film's ten minutes
      s.clock.now += MIN; const before = s.asked.filter((t) => t !== GOOD).length;
      await Promise.all(Array.from({ length: 40 }, (_, k) => s.get(`/v/${ticketOf(`m${m}x${k}`)}`)));
      expect(s.asked.filter((t) => t !== GOOD).length - before).toBe(30);
      expect((await s.film()).status).toBe(200);
    }
  });
});

describe("which file is served", () => {
  const only = async (dir: string, path: string, size = BODY.length) => (await setUp({ dir, opens: { [GOOD]: { path, size, until: 9e12 } } })).film();
  it("none outside the folder, by a path or a link", async () => {
    const dir = folder();
    symlinkSync(join(dir, "../outside.mp4"), join(dir, "link.mp4"));
    symlinkSync(join(dir, ".."), join(dir, "up"));
    mkdirSync(`${dir}-beside`); writeFileSync(`${dir}-beside/x.mp4`, BODY);
    for (const path of ["../outside.mp4", "films/../../outside.mp4", "link.mp4", "up/outside.mp4", "../offered-beside/x.mp4", join(dir, "../outside.mp4")])
      expect(await only(dir, path), path).toMatchObject(nothing);
  });
  it("none whose path has the wrong shape, without opening anything", async () => {
    const dir = folder();
    vi.mocked(open).mockClear();
    for (const path of ["../outside.mp4", "films/../films/Example (2001).mp4", join(dir, FILM), "a\0.mp4", "notes.txt", ""]) expect(await only(dir, path), path).toMatchObject(nothing);
    expect(open).not.toHaveBeenCalled();
  });
  it("only a plain file that ends as a video does, at the size the hub holds", async () => {
    const dir = folder();
    writeFileSync(join(dir, "notes.txt"), BODY); mkdirSync(join(dir, "folder.mp4")); symlinkSync(join(dir, "notes.txt"), join(dir, "notes.mp4"));
    for (const path of ["notes.txt", "notes.mp4", "folder.mp4", "missing.mp4", "", "a\0.mp4"]) expect(await only(dir, path), path).toMatchObject(nothing);
    expect(await only(dir, FILM, BODY.length + 1)).toMatchObject(nothing);
    expect((await only(dir, FILM)).status).toBe(200);
  });
  it("not one opened through a link that is swapped before the checks", async () => {
    const dir = folder(), link = join(dir, "link.mp4");
    symlinkSync(join(dir, "../outside.mp4"), link);
    vi.mocked(open).mockImplementationOnce(async (...a) => { const f = await realOpen(...a); unlinkSync(link); symlinkSync(join(dir, FILM), link); return f; });
    expect(await only(dir, "link.mp4")).toMatchObject(nothing);
  });
  it("is closed after every answer", async () => {
    const files: Awaited<ReturnType<typeof realOpen>>[] = [];
    vi.mocked(open).mockImplementation(async (...a) => { const f = await realOpen(...a); files.push(f); return f; });
    const s = await setUp();
    for (const [range, method] of [[undefined, "GET"], ["bytes=0-0", "GET"], ["bytes=9999-", "GET"], [undefined, "HEAD"]] as const) await s.film(range, method);
    await vi.waitFor(() => expect(files.map((f) => f.fd)).toEqual([-1, -1, -1, -1]));
  });
});

describe("what it will not do at once", () => {
  const big = () => { const dir = folder(); truncateSync(join(dir, FILM), 64 * 1024 * 1024); return { dir, opens: { [GOOD]: { path: FILM, size: 64 * 1024 * 1024, until: 9e12 } } }; };
  it("answers sixteen and turns the next away until one ends", async () => {
    const s = await setUp(big()), held = await Promise.all(Array.from({ length: 16 }, () => s.start(`/v/${GOOD}`)));
    expect(held.map((r) => r.statusCode)).toEqual(Array(16).fill(200));
    expect(await s.film("bytes=0-0")).toMatchObject({ status: 503, body: Buffer.alloc(0) });
    held[0].destroy();
    await vi.waitFor(async () => expect((await s.film("bytes=0-0")).status).toBe(206));
    for (const r of held) r.destroy();
  });
  /** `n` requests sent at once on one connection that reads nothing */
  const piped = async (port: number, n: number) => {
    const c = connect(port, "127.0.0.1"); c.on("error", () => {}); c.pause();
    undo.push(() => { c.destroy(); });
    await new Promise<void>((done) => { c.write(`GET /v/${GOOD} HTTP/1.1\r\nhost: x\r\n\r\n`.repeat(n), () => done()); });
    return c;
  };
  const opened = () => {
    const files: Awaited<ReturnType<typeof realOpen>>[] = [];
    vi.mocked(open).mockImplementation(async (...a) => { const f = await realOpen(...a); files.push(f); return f; });
    return files;
  };
  it("lets go of sixteen requests sent on one connection that then goes away", async () => {
    const files = opened(), s = await setUp(big()), c = await piped(s.port, 16);
    await vi.waitFor(async () => expect((await s.film("bytes=0-0")).status).toBe(503));
    c.destroy();
    await vi.waitFor(() => expect(files.map((f) => f.fd)).toEqual(Array(files.length).fill(-1)), 2000);
    const held = await Promise.all(Array.from({ length: 16 }, () => s.start(`/v/${GOOD}`)));   // all sixteen are free
    expect(held.map((r) => r.statusCode)).toEqual(Array(16).fill(200));
    for (const r of held) r.destroy();
  });
  it("ends an answer nobody reads, and not one that is read slowly", async () => {
    const files = opened(), s = await setUp({ ...big(), waitMs: 300 });
    const idle = await s.start(`/v/${GOOD}`), slow = await s.start(`/v/${GOOD}`);
    const reading = setInterval(() => { for (let i = 0; i < 64; i++) slow.read(); }, 20);
    undo.push(() => { clearInterval(reading); slow.destroy(); });
    slow.on("error", () => {});
    await vi.waitFor(() => expect(files.map((f) => f.fd).filter((fd) => fd === -1).length).toBe(1), 3000);
    expect(slow.destroyed).toBe(false);
    idle.on("error", () => {}); idle.resume();
    await new Promise<void>((done) => idle.on("close", () => done()));
    expect(idle.complete).toBe(false);
  });
  it("ends an answer nobody reads as soon as its ticket is no good", async () => {
    const files = opened(), s = await setUp({ ...big(), waitMs: 2000 }), r = await s.start(`/v/${GOOD}`);
    r.on("error", () => {});
    await new Promise((done) => setTimeout(done, 100));
    expect(files[0].fd).not.toBe(-1);
    (s.opens as Record<string, Asked>)[GOOD] = null; s.clock.now += 10 * MIN;
    await vi.waitFor(() => expect(files[0].fd).toBe(-1), 1000);
  });
  it("asks the disk two things at once at most", async () => {
    let now = 0, most = 0, calls = 0;
    const counted = async <T>(call: () => Promise<T>) => { calls++; most = Math.max(most, ++now); try { await new Promise((done) => setTimeout(done, 5)); return await call(); } finally { now--; } };
    vi.mocked(open).mockImplementation((...a) => counted(async () => {
      const f = await realOpen(...a);
      for (const name of ["read", "stat", "close"] as const) { const real = (f[name] as (...b: unknown[]) => Promise<unknown>).bind(f); (f as any)[name] = (...b: unknown[]) => counted(() => real(...b)); }
      return f;
    }));
    const s = await setUp(), all = await Promise.all(Array.from({ length: 12 }, () => s.film()));
    expect(all.every((r) => r.status === 200 && r.body.equals(BODY))).toBe(true);
    await vi.waitFor(() => expect(calls).toBe(48));
    expect(most).toBe(2);
  });
  it("turns away those waiting for a disk that is stuck on two others, and closes every file once it answers", async () => {
    const files = opened(), free: (() => void)[] = [], made = vi.mocked(open).getMockImplementation()!;
    let reads = 0;
    vi.mocked(open).mockImplementation(async (...a) => {
      const f = await made(...a), read = f.read.bind(f) as (...b: unknown[]) => Promise<unknown>;
      f.read = (async (...b: unknown[]) => { reads++; await new Promise<void>((done) => free.push(done)); return read(...b); }) as unknown as typeof f.read;
      return f;
    });
    const s = await setUp({ readMs: 300 });
    const all = await Promise.all(Array.from({ length: 8 }, () => s.film().catch(() => null)));
    expect(all.every((r) => !r || r.cut || r.status === 503)).toBe(true);
    expect(reads).toBe(2);
    for (const go of free) go();
    await vi.waitFor(() => expect(files.map((f) => f.fd)).toEqual(Array(files.length).fill(-1)));
    await vi.waitFor(() => expect(stillOut()).toBe(false));
  });
  it("stops a long answer when the folder is found not answering", async () => {
    let stalled = false;
    const s = await setUp({ ...big(), stalled: () => stalled }), r = await s.start(`/v/${GOOD}`);
    stalled = true;
    await new Promise<void>((done) => { r.on("error", () => done()); r.on("end", () => done()); r.resume(); });
    expect(r.complete).toBe(false);
  });
  it("holds 64 connections, and waits ten seconds for a request's headers and fifteen for all of it", async () => {
    const server = mediaServer({ dir: folder(), ask: async () => null });
    expect([server.maxConnections, server.headersTimeout, server.requestTimeout, server.timeout]).toEqual([64, 10_000, 15_000, 120_000]);
  });
  it("stops a long answer once the hub has ended its ticket", async () => {
    const o = big(), s = await setUp(o), r = await s.start(`/v/${GOOD}`);
    (s.opens as Record<string, Asked>)[GOOD] = null; s.clock.now += 10 * MIN;
    let got = 0; r.on("data", (b) => { got += b.length; });
    await new Promise<void>((done) => { r.on("error", () => done()); r.on("end", () => done()); });
    expect(r.complete).toBe(false); expect(got).toBeLessThan(64 * 1024 * 1024);
  });
  it("serves nothing while the folder is not answering", async () => {
    let stalled = true;
    const s = await setUp({ stalled: () => stalled });
    expect(await s.film()).toMatchObject({ status: 503, body: Buffer.alloc(0) });
    stalled = false; expect((await s.film()).status).toBe(200);
  });
  it("ends an answer whose read gives nothing, and asks the disk nothing more until it answers", async () => {
    let free = () => {};
    vi.mocked(open).mockImplementationOnce(async (...a) => {
      const f = await realOpen(...a), read = f.read.bind(f) as (...b: unknown[]) => Promise<unknown>; let n = 0;
      f.read = (async (...b: unknown[]) => { if (n++) await new Promise<void>((done) => { free = done; }); return read(...b); }) as unknown as typeof f.read;
      return f;
    });
    const s = await setUp({ ...big(), stalled: undefined, readMs: 50 }), r = await s.film();
    expect(r).toMatchObject({ status: 200, cut: true });
    expect(stillOut()).toBe(true);
    expect((await s.film("bytes=0-0")).status).toBe(503);
    free();
    await vi.waitFor(() => expect(stillOut()).toBe(false));
    expect((await s.film("bytes=0-0")).status).toBe(206);
  });
  it("closes a file that opened too late", async () => {
    let late: Awaited<ReturnType<typeof realOpen>> | undefined;
    vi.mocked(open).mockImplementationOnce(async (...a) => { await new Promise((done) => setTimeout(done, 60)); return late = await realOpen(...a); });
    const s = await setUp({ readMs: 20 });
    expect((await s.film()).status).toBe(503);
    await vi.waitFor(() => expect(late?.fd).toBe(-1));
  });
  it("closes the connection after a refusal, and not after a film", async () => {
    let stalled = false;
    const s = await setUp({ stalled: () => stalled });
    const over = (path: string, range = "") => new Promise<string>((done) => {
      const c = connect(s.port, "127.0.0.1", () => c.write(`GET ${path} HTTP/1.1\r\nhost: x\r\n${range}\r\n`));
      let got = ""; c.on("data", (b) => { got += b.toString("latin1"); });
      const timer = setTimeout(() => { got += "STILL OPEN"; c.destroy(); }, 500);
      c.on("close", () => { clearTimeout(timer); done(got); });
    });
    const refused = [await over("/"), await over(`/v/${ticketOf("wrong")}`), await over(`/v/${GOOD}`, "range: bytes=9999-\r\n")];
    expect(await over(`/v/${GOOD}`, "range: bytes=0-0\r\n")).toContain("STILL OPEN");
    stalled = true; refused.push(await over(`/v/${GOOD}`));
    expect(refused.map((r) => r.slice(9, 12))).toEqual(["404", "404", "416", "503"]);
    for (const r of refused) { expect(r).toMatch(/^connection: close\r$/im); expect(r).not.toContain("STILL OPEN"); }
  });
  it("stays up when a caller goes away or talks nonsense", async () => {
    const s = await setUp();
    await new Promise<void>((done) => { const c = connect(s.port, "127.0.0.1", () => c.end("nonsense\r\n\r\n")); c.resume(); c.on("close", () => done()); });
    await new Promise<void>((done) => { const c = connect(s.port, "127.0.0.1", () => { c.write(`GET /v/${GOOD} HTTP/1.1\r\nhost: x\r\n\r\n`); c.destroy(); done(); }); });
    expect((await s.film()).status).toBe(200);
  });
});

describe("the log", () => {
  it("names a film asked for once, by six characters of its ticket", async () => {
    const ticket = "abcdefGHIJKLMNOPQRSTUVWXYZ0123456789_-abcde"; expect(ticket).toMatch(TICKET);
    const s = await setUp({ opens: { [ticket]: { path: FILM, size: BODY.length, until: 9e12 } } });
    await s.get(`/v/${ticket}`); await s.get(`/v/${ticket}`); s.clock.now += 11 * MIN; await s.get(`/v/${ticket}`); await s.get(`/v/${ticketOf("wrong")}`);
    expect(s.lines.length).toBe(1);
    expect(s.lines[0]).toContain("abcdef"); expect(s.lines[0]).not.toContain("abcdefG");
  });
});

describe("where a node says it is", () => {
  const v4 = (address: string, internal = false) => ({ address, family: "IPv4", internal }) as NetworkInterfaceInfo;
  const v6 = { address: "fe80::1", family: "IPv6", internal: false } as NetworkInterfaceInfo;
  const PLACES = { lo0: [v4("127.0.0.1", true)], utun4: [v4("100.101.102.103")], en0: [v6, v4("192.168.1.20")], en1: [v4("10.0.0.7")], ppp0: [v4("8.8.8.8")] };
  it("its name, then home, then the tailnet, and nothing the hub would refuse", () => {
    const addresses = addressesOf(PLACES, "example-mac.local");
    expect(addresses).toEqual(["example-mac.local", "192.168.1.20", "10.0.0.7", "100.101.102.103"]);
    expect(cleanMedia({ port: PORT, addresses })).toEqual({ port: PORT, addresses });
    expect(addressesOf({}, "example-mac.lan")).toEqual(["example-mac.local"]);
    expect(addressesOf(PLACES, "not a name")[0]).toBe("192.168.1.20");
  });
  it("is at most eight, and a tailnet address is not the one left out", () => {
    const many = { ...PLACES, en9: Array.from({ length: 12 }, (_, i) => v4(`192.168.2.${i + 1}`)) };
    const addresses = addressesOf(many, "example-mac");
    expect(addresses.length).toBe(8); expect(addresses.at(-1)).toBe("100.101.102.103");
    expect(cleanMedia({ port: PORT, addresses })).not.toBeNull();
  });
  it("is good on this machine", () => expect(cleanMedia({ port: PORT, addresses: addressesOf() })).not.toBeNull());
  it("takes a port the hub would take, or 4761", () => {
    expect(PORT).toBe(4761);
    expect(["5000", undefined, "", "80", "70000", "x", "5000.5"].map(mediaPort)).toEqual([5000, 4761, 4761, 4761, 4761, 4761, 4761]);
  });
});

describe("asking the hub", () => {
  const answering = (status: number, body: unknown) => {
    const calls: [string, RequestInit][] = [];
    const ask = askerFor({ hub: "http://hub.test", key: "k", node: "example-mac", fetch: (async (u: string, i: RequestInit) => { calls.push([u, i]); return new Response(JSON.stringify(body), { status }); }) as typeof fetch });
    return { ask, calls };
  };
  it("sends the ticket and this node, with its key", async () => {
    const opens = { path: FILM, size: 3, until: 5 }, { ask, calls } = answering(200, opens);
    expect(await ask(GOOD)).toEqual(opens);
    expect(calls[0][0]).toBe("http://hub.test/api/mesh/ticket");
    expect(calls[0][1]).toMatchObject({ method: "POST", headers: { authorization: "Bearer k" }, body: JSON.stringify({ ticket: GOOD, node: "example-mac" }) });
  });
  it("takes only the hub's own 404 as a refusal, and never says the ticket", async () => {
    expect(await answering(404, { error: "no" }).ask(GOOD)).toBeNull();
    for (const [status, body] of [[404, { error: "not found" }], [404, null], [500, { error: "no" }], [503, {}], [401, {}], [200, {}], [200, { path: FILM, size: "3", until: 5 }]] as const) {
      const e = await answering(status, body).ask(GOOD).then(() => null, (x: Error) => x);
      expect(e, String(status)).toBeInstanceOf(Error); expect(e!.message).not.toContain(GOOD);
    }
  });
});
