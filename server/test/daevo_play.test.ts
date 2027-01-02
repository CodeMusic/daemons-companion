// C-874: a TV's ticket for one film, and a node asking whether it is good.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { request, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { makeServer } from "../src/api.js";
import { daevoApi, type Daevo } from "../src/daevo/http.js";
import { Library } from "../src/daevo/library.js";
import { PlayTickets, TICKET, TICKETS_PER_TV, TICKET_MS, cleanMedia, isTailnet, urlsFor } from "../src/daevo/playtickets.js";
import { addTv, forgetTv, tvOfKey } from "../src/daevo/tvs.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";

const FILM = { id: "00000000000000aa", node: "den", path: "films/Example (2001).mp4", size: 1234 };
const FACTS = { container: "mov,mp4,m4a,3gp,3g2,mj2", video: { codec: "h264", tag: "avc1", bitDepth: 8, chroma: "4:2:0", width: 1920, height: 1080 }, audio: [], subs: [] };

describe("the tickets", () => {
  const at = (start = 1_000_000) => { const clock = { now: start }; return { clock, tickets: new PlayTickets(() => clock.now) }; };

  it("answers the node that holds the film, and no other", () => {
    const { clock, tickets } = at(), { ticket, until } = tickets.make("tv-1", FILM);
    expect(until).toBe(clock.now + TICKET_MS);
    expect(tickets.ask(ticket, "den")).toEqual({ path: FILM.path, size: FILM.size, until });
    for (const node of ["attic", "", undefined, null, 7, ["den"]]) expect(tickets.ask(ticket, node)).toBeNull();
    expect(tickets.ask(ticket, "den")).not.toBeNull();
  });
  it("refuses a wrong shape and one it never made", () => {
    const { tickets } = at(), { ticket } = tickets.make("tv-1", FILM);
    for (const wrong of [undefined, null, 7, "", [ticket], ticket.slice(1), `${ticket}a`, `${ticket}\n`, "A".repeat(43)]) expect(tickets.ask(wrong, "den")).toBeNull();
  });
  it("ends twelve hours on", () => {
    const { clock, tickets } = at(), { ticket } = tickets.make("tv-1", FILM);
    clock.now += TICKET_MS - 1;
    expect(tickets.ask(ticket, "den")).not.toBeNull();
    clock.now += 1;
    expect(tickets.ask(ticket, "den")).toBeNull();
  });
  it("ends a TV's oldest when it asks for one too many, and no other TV's", () => {
    const { tickets } = at(), other = tickets.make("tv-2", FILM).ticket;
    const made = Array.from({ length: TICKETS_PER_TV + 1 }, () => tickets.make("tv-1", FILM).ticket);
    expect(made.map((t) => tickets.ask(t, "den") !== null)).toEqual([false, ...Array(TICKETS_PER_TV).fill(true)]);
    expect(tickets.ask(other, "den")).not.toBeNull();
  });
  it("ends all of a TV's, and no other TV's", () => {
    const { tickets } = at(), mine = [1, 2, 3].map(() => tickets.make("tv-1", FILM).ticket), other = tickets.make("tv-2", FILM).ticket;
    tickets.endTv("tv-1");
    expect(mine.map((t) => tickets.ask(t, "den"))).toEqual([null, null, null]);
    expect(tickets.ask(other, "den")).not.toBeNull();
  });
  it("makes no two alike, and keeps none of their text", () => {
    const { tickets } = at(), a = tickets.make("tv-1", FILM).ticket, b = tickets.make("tv-1", FILM).ticket;
    expect(a).not.toBe(b);
    for (const t of [a, b]) expect(t).toMatch(TICKET);
    const state = JSON.stringify(tickets, (_, v) => (v instanceof Map ? [...v] : v));
    expect(state).toContain(FILM.path);
    for (const t of [a, b]) expect(state).not.toContain(t);
  });
});

describe("where a node says it can be reached", () => {
  it("is taken with a port and addresses on the home network or the tailnet", () => {
    const addresses = ["den-mac.local", "den", "10.1.2.3", "172.16.0.1", "172.31.255.254", "192.168.0.10", "169.254.1.1", "100.64.0.10"];
    for (const port of [1024, 4761, 65535]) expect(cleanMedia({ port, addresses, more: 1 })).toEqual({ port, addresses });
  });
  it("is refused whole for a bad port", () => {
    for (const port of [1023, 65536, 0, -1, 4761.5, "4761", null, undefined, NaN]) expect(cleanMedia({ port, addresses: ["192.168.0.10"] })).toBeNull();
  });
  it("is refused whole for one bad address", () => {
    for (const bad of ["8.8.8.8", "127.0.0.1", "0.0.0.0", "172.15.0.1", "172.32.0.1", "100.63.0.1", "100.128.0.1", "192.168.0.256", "010.0.0.1", "example.com", "a.b.local",
      "-den", "den-", "den/x", "den:80", "u@den", "192.168.0.10\n", "", " ", "fd00::1", "localhost", "LocalHost", "a".repeat(64), 7, null, ["den"],
      "134744072", "0x08080808"])   // both are 8.8.8.8 to whoever reads the URL
      expect(cleanMedia({ port: 4761, addresses: ["192.168.0.10", bad] }), String(bad)).toBeNull();
  });
  it("is refused with no address, or nine, or nothing of the kind", () => {
    for (const addresses of [[], Array(9).fill("192.168.0.10"), "192.168.0.10", undefined]) expect(cleanMedia({ port: 4761, addresses })).toBeNull();
    for (const x of [undefined, null, 7, "media", []]) expect(cleanMedia(x)).toBeNull();
    expect(cleanMedia({ port: 4761, addresses: Array(8).fill("192.168.0.10") })).not.toBeNull();
  });
  it("knows a tailnet address", () => {
    expect(["100.64.0.0", "100.127.255.255"].every(isTailnet)).toBe(true);
    expect(["100.63.255.255", "100.128.0.0", "192.168.0.10", "den", "", "100.64.0"].some(isTailnet)).toBe(false);
  });
  it("gives home addresses, and first, only to a TV at home or the hub's own machine; any other gets the tailnet's", () => {
    const media = { port: 4761, addresses: ["100.64.0.10", "192.168.0.10", "den.local"] };
    for (const home of ["192.168.0.20", "10.0.0.2", "172.16.0.2", "127.0.0.1", "::1"])
      expect(urlsFor(media, home, "T"), home).toEqual(["http://192.168.0.10:4761/v/T", "http://den.local:4761/v/T", "http://100.64.0.10:4761/v/T"]);
    for (const other of ["100.64.0.20", "8.8.8.8", "0.0.0.0", "fd00::2", "fe80::1", "", "?", "192.168.0.20x", "192.168.0.256"])
      expect(urlsFor(media, other, "T"), other).toEqual(["http://100.64.0.10:4761/v/T"]);
    expect(urlsFor({ port: 4761, addresses: ["192.168.0.10", "den.local"] }, "100.64.0.20", "T")).toEqual([]);
  });
});

describe("over http", () => {
  const PHONE = "daevo-play-phone-key-0123456789", MEDIA = { port: 4761, addresses: ["192.168.0.10", "100.64.0.10"] };
  const store = new Store(":memory:"), server = makeServer({ ...DEFAULTS, database: ":memory:" }, store);
  let hub = "", tv = "", film = "", mkv = "";

  async function call(method: string, p: string, key: string | null, b?: unknown, headers: Record<string, string> = {}) {
    const r = await fetch(hub + p, { method, headers: { ...headers, ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json", connection: "close" },
      body: b === undefined ? undefined : JSON.stringify(b) });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
  }
  async function from<T>(address: string, work: () => Promise<T>): Promise<T> {
    const there = (req: IncomingMessage) => { Object.defineProperty(req.socket, "remoteAddress", { value: address, configurable: true }); };
    server.prependListener("request", there);
    try { return await work(); } finally { server.off("request", there); }
  }
  const pairTv = async (device: string) => {
    const code = (await call("POST", "/api/pair/code", PHONE)).body.code as string;
    return (await call("POST", "/api/pair", null, { code, name: "Den", only: "tv", device })).body.token as string;
  };
  const take = (media?: unknown, id = "den") => call("POST", "/api/mesh/take", PHONE, { id, name: "Den", caps: [], ...(media === undefined ? {} : { media }) });
  const play = (id: unknown, key: string | null = tv) => call("POST", "/api/daevo/play", key, { id });
  const ask = (ticket: unknown, node: unknown = "den", key: string | null = PHONE) => call("POST", "/api/mesh/ticket", key, { ticket, node });
  const NO = { status: 404, body: { error: "no" } };

  beforeAll(async () => {
    store.addPhone(PHONE, "Ada's phone");
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    tv = await pairTv("tv-1");
    await call("POST", "/api/daevo/library/offer", PHONE, { node: "den", name: "Den", add: [
      { path: FILM.path, size: FILM.size, mtime: 1, facts: FACTS },
      { path: "films/Other (2002).mkv", size: 1, mtime: 1, facts: { ...FACTS, container: "matroska,webm" } }] });
    const { videos } = (await call("GET", "/api/daevo/library", PHONE)).body;
    film = videos.find((v: any) => v.plays).id;
    mkv = videos.find((v: any) => !v.plays).id;
  });
  afterAll(() => { server.close(); });

  it("gives a TV a ticket, and its node what the ticket opens", async () => {
    await take(MEDIA);
    const { status, body } = await from("192.168.0.20", () => play(film));
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["ticket", "until", "urls"]);
    expect(body.ticket).toMatch(TICKET);
    expect(body.urls).toEqual(["192.168.0.10", "100.64.0.10"].map((a) => `http://${a}:4761/v/${body.ticket}`));
    expect(await ask(body.ticket)).toEqual({ status: 200, body: { path: FILM.path, size: FILM.size, until: body.until } });
    const wrongNode = await ask(body.ticket, "attic"), neverWas = await ask("A".repeat(43));
    expect(wrongNode).toEqual(NO);
    expect(neverWas).toEqual(wrongNode);
  });
  it("gives a TV on the tailnet the tailnet address only, and none when there is none", async () => {
    await take(MEDIA);
    const { body } = await from("100.64.0.20", () => play(film));
    expect(body.urls).toEqual([`http://100.64.0.10:4761/v/${body.ticket}`]);
    await take({ port: 4761, addresses: ["192.168.0.10"] });
    expect(await from("100.64.0.20", () => play(film))).toEqual({ status: 409, body: { error: "away" } });
  });
  it("gives a TV that came through a proxy the tailnet address only, wherever the proxy is", async () => {
    await take(MEDIA);
    for (const address of ["127.0.0.1", "192.168.0.20"]) for (const by of ["192.168.0.20", "203.0.113.9", ""]) {
      const { body } = await from(address, () => call("POST", "/api/daevo/play", tv, { id: film }, { "x-forwarded-for": by }));
      expect(body.urls, `${address} ${by}`).toEqual([`http://100.64.0.10:4761/v/${body.ticket}`]);
    }
  });
  it("refuses a phone and the hub's own machine", async () => {
    await take(MEDIA);
    expect((await play(film, PHONE)).status).toBe(403);
    expect((await play(film, null)).status).toBe(403);
    expect((await call("POST", "/api/daevo/play?tv=tv-1", PHONE, { id: film })).status).toBe(403);
  });
  it("refuses a video that is not here, and one that cannot play", async () => {
    for (const id of ["0000000000000000", undefined, 7, [film], ""]) expect(await play(id)).toEqual({ status: 404, body: { error: "not here" } });
    expect(await call("POST", "/api/daevo/play", tv, null)).toEqual({ status: 404, body: { error: "not here" } });
    expect(await play(mkv)).toEqual({ status: 409, body: { error: "cannot play", reason: "container" } });
  });
  it("says away when the node last said no port, or a bad one", async () => {
    for (const media of [undefined, null, { port: 80, addresses: ["192.168.0.10"] }, { port: 4761, addresses: ["8.8.8.8"] }]) {
      await take(MEDIA);
      expect((await play(film)).status).toBe(200);
      await take(media);
      expect(await play(film)).toEqual({ status: 409, body: { error: "away" } });
    }
  });
  it("answers a ticket to a paired key only", async () => {
    await take(MEDIA);
    const { ticket } = (await play(film)).body;
    for (const key of [null, tv]) {
      const r = await ask(ticket, "den", key);
      expect(r.status).toBe(403);
      expect(JSON.stringify(r.body)).not.toContain(ticket);
    }
    expect(await call("POST", "/api/mesh/ticket", PHONE, null)).toEqual(NO);
  });
  it("ends a forgotten TV's tickets", async () => {
    await take(MEDIA);
    const key = await pairTv("tv-2"), { ticket } = (await play(film, key)).body, kept = (await play(film)).body.ticket;
    expect((await ask(ticket)).status).toBe(200);
    await call("POST", "/api/daevo/tvs/forget", PHONE, { device: "tv-2" });
    expect(await ask(ticket)).toEqual(NO);
    expect((await ask(kept)).status).toBe(200);
  });
  it("ends a TV's tickets when it is paired again, and no other TV's", async () => {
    await take(MEDIA);
    const key = await pairTv("tv-4"), { ticket } = (await play(film, key)).body, kept = (await play(film)).body.ticket;
    const again = await pairTv("tv-4");
    expect(await ask(ticket)).toEqual(NO);
    expect((await ask(kept)).status).toBe(200);
    expect((await ask((await play(film, again)).body.ticket)).status).toBe(200);
  });
  it("makes no ticket for a TV forgotten while its request was being read", async () => {
    addTv(store, "a-key", "tv-3", "Den");
    const key = "a-key", answers: unknown[] = [], tickets = new PlayTickets();
    const D = { store, library: new Library(store), tickets, media: () => MEDIA, tv: "tv-3", paired: () => tvOfKey(store, key)?.device === "tv-3" } as unknown as Daevo;
    const c = { method: "POST", path: "/api/daevo/play", url: new URL("http://hub/api/daevo/play"), who: null, key: null, asker: "192.168.0.20",
      send: (_res: unknown, status: number) => { answers.push(status); },
      body: async () => { forgetTv(store, "tv-3"); return { id: film }; } } as unknown as Parameters<typeof daevoApi>[3];
    await daevoApi(D, {} as IncomingMessage, {} as ServerResponse, c);
    expect(answers).toEqual([403]);
  });
  it("makes no ticket for an old key whose TV was paired again while its request was being read", async () => {
    await take(MEDIA);
    const old = await pairTv("tv-5"), text = JSON.stringify({ id: film });
    const arrived = new Promise<void>((done) => server.once("request", () => done()));
    let end = () => {};
    const answer = new Promise<{ status?: number; body: unknown }>((done, fail) => {
      const r = request(`${hub}/api/daevo/play`, { method: "POST", agent: false,
        headers: { authorization: `Bearer ${old}`, "content-type": "application/json", "content-length": text.length } }, (res) => {
        let got = ""; res.on("data", (b) => { got += b; }).on("end", () => done({ status: res.statusCode, body: JSON.parse(got) }));
      }).on("error", fail);
      r.write(text.slice(0, 5)); end = () => r.end(text.slice(5));
    });
    await arrived;
    const again = await pairTv("tv-5");
    end();
    expect(await answer).toEqual({ status: 403, body: { error: "this TV is not paired" } });
    expect((await play(film, again)).status).toBe(200);
  });
});
