// C-648: THE HOARD's own site -- its page, a member made by a keeper, a passkey made with the code on the public name,
// signing in with it again, the gallery's doors, the spells, another device's code, and signing out
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import type { AddressInfo } from "node:net";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer, publicHoardHost } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { castable, spellsOf } from "../src/hoard/spells.js";

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
let port = 0;
beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r())); port = (server.address() as AddressInfo).port; });
const rooms: string[] = [];
afterAll(() => { server.close(); for (const r of rooms) rmSync(r, { recursive: true, force: true }); });   // C-673: no folder left behind

const HOST = "aether.daemons.codemusic.ca", ORIGIN = `https://${HOST}`;
const OUT = { host: HOST, "x-forwarded-for": "203.0.113.9", origin: ORIGIN };
type Res = { status: number; text: string; json: any; headers: Record<string, unknown> };
function ask(method: string, path: string, headers: Record<string, string> = {}, body?: string | Buffer): Promise<Res> {
  return new Promise((done, fail) => {
    const r = request({ host: "127.0.0.1", port, method, path, headers: { ...(typeof body === "string" ? { "content-type": "application/json" } : {}), ...headers } }, (res) => {
      let text = ""; res.on("data", (c) => (text += c)); res.on("end", () => {
        let json: any = null; try { json = JSON.parse(text); } catch { json = null; }
        done({ status: res.statusCode ?? 0, text, json, headers: res.headers });
      });
    });
    r.on("error", fail); if (body) r.write(body); r.end();
  });
}
const out = (method: string, path: string, b?: unknown, key?: string) =>
  ask(method, path, { ...OUT, ...(key ? { authorization: `Bearer ${key}` } : {}) }, b === undefined ? undefined : JSON.stringify(b));
const home = (method: string, path: string, b?: unknown) => ask(method, path, {}, b === undefined ? undefined : JSON.stringify(b));   // the hub's own machine

// ---- a passkey on a phone, as accounts.test.ts makes one, for THE HOARD's site
const b64 = (x: Buffer | string) => Buffer.from(x).toString("base64url");
const sha = (x: Buffer | string) => createHash("sha256").update(x).digest();
function cborEnc(v: any): Buffer {
  const head = (major: number, n: number) => n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === "string") { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cborEnc(k), cborEnc(x)])]);
  throw new Error("cbor");
}
function passkey(rp = HOST, origin = ORIGIN) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const id = Buffer.from(`passkey-${Math.random()}`), cose = new Map<number, any>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]);
  let count = 0;
  const auth = (flags: number, more = Buffer.alloc(0)) => { const c = Buffer.alloc(4); c.writeUInt32BE(count); return Buffer.concat([sha(rp), Buffer.from([flags]), c, more]); };
  const client = (type: string, challenge: string) => b64(JSON.stringify({ type, challenge, origin }));
  return {
    create(challenge: string) {
      const attested = Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, cborEnc(cose)]);
      return { clientDataJSON: client("webauthn.create", challenge),
               attestationObject: b64(cborEnc(new Map<string, any>([["fmt", "none"], ["attStmt", new Map()], ["authData", auth(0x41, attested)]]))) };
    },
    get(challenge: string) {
      count++;
      const a = auth(0x01), cd = client("webauthn.get", challenge);
      return { credentialId: b64(id), clientDataJSON: cd, authenticatorData: b64(a), signature: b64(sign("sha256", Buffer.concat([a, sha(Buffer.from(cd, "base64url"))]), privateKey)) };
    },
  };
}

describe("THE HOARD's site (C-648)", () => {
  const phone = passkey();
  let token = "", code = "", memberId = "";

  it("knows its public name, and only through a proxy", async () => {
    expect(publicHoardHost(HOST)).toBe(true);
    expect(publicHoardHost(`${HOST}.evil.example`)).toBe(false);
    expect((await ask("GET", "/hoard/", { host: HOST })).status).toBe(403);           // no proxy's hop: not ours
  });
  it("serves its page at home and by its name, and sends anything else on its name to the page", async () => {
    const h = await home("GET", "/hoard/");
    expect(h.status).toBe(200); expect(h.text).toContain("THE HOARD");
    expect((await home("GET", "/hoard")).status).toBe(308);
    expect((await out("GET", "/hoard/hoard.js")).status).toBe(200);
    const away = await out("GET", "/admin/");
    expect(away.status).toBe(302); expect(away.headers.location).toBe("/hoard/");
    expect((await out("GET", "/api/engine/hoard")).status).toBe(302);                 // THE ENGINE ROOM is not on this name
    expect((await out("GET", "/api/hoard")).status).toBe(401);                        // its API asks for a key
  });
  it("a keeper makes a member, and is handed a one-time code", async () => {
    const r = await home("POST", "/api/engine/hoard/member", { name: "Ada" });
    expect(r.status).toBe(200);
    expect(r.json.code).toMatch(/^[A-HJ-NP-Z]{8}$/);
    code = r.json.code; memberId = r.json.member.id;
    expect((await home("POST", "/api/engine/hoard/member", { name: "ada" })).status).toBe(409);   // one by a name
    const list = await home("GET", "/api/engine/hoard");
    expect(list.json.members.map((m: any) => m.name)).toEqual(["Ada"]);
    expect(JSON.stringify(list.json.members)).not.toContain(code);                    // the code is shown once, when made
  });
  it("refuses a wrong code, and makes a passkey with the right one -- signed in", async () => {
    expect((await out("POST", "/api/hoard-signin/code", { code: "WRONGONE" })).status).toBe(403);
    const q = await out("POST", "/api/hoard-signin/code", { code: code.toLowerCase() });
    expect(q.status).toBe(200);
    expect(q.json.name).toBe("Ada"); expect(q.json.rp.id).toBe(HOST);
    const made = await out("POST", "/api/hoard-signin/made", { challenge: q.json.challenge, credential: phone.create(q.json.challenge) });
    expect(made.status).toBe(200);
    token = made.json.token;
    expect(token.length).toBeGreaterThan(20);
    expect((await out("POST", "/api/hoard-signin/code", { code })).status).toBe(403);   // the code is used up
    const me = await out("GET", "/api/hoard-signin", undefined, token);
    expect(me.json).toMatchObject({ signedIn: true, name: "Ada", member: true });
  });
  it("a passkey made for another site, or an old question, is refused", async () => {
    const c2 = (await home("POST", "/api/engine/hoard/member/code", { id: memberId })).json.code;
    const q = await out("POST", "/api/hoard-signin/code", { code: c2 });
    const elsewhere = passkey("evil.example", "https://evil.example");
    expect((await out("POST", "/api/hoard-signin/made", { challenge: q.json.challenge, credential: elsewhere.create(q.json.challenge) })).status).toBe(400);
    expect((await out("POST", "/api/hoard-signin/made", { challenge: q.json.challenge, credential: phone.create(q.json.challenge) })).status).toBe(400);   // asked once
  });
  it("signs in again with the passkey alone", async () => {
    const q = await out("POST", "/api/hoard-signin/ask", {});
    expect(q.json.rpId).toBe(HOST);
    const r = await out("POST", "/api/hoard-signin/in", { challenge: q.json.challenge, credential: phone.get(q.json.challenge) });
    expect(r.status).toBe(200); expect(r.json.name).toBe("Ada");
    const q2 = await out("POST", "/api/hoard-signin/ask", {});
    const stranger = passkey();
    expect((await out("POST", "/api/hoard-signin/in", { challenge: q2.json.challenge, credential: stranger.get(q2.json.challenge) })).status).toBe(403);
  });
  it("the gallery: a file put in from the site shows with a door that hands it over, and its spells are listed", async () => {
    const room = mkdtempSync(join(tmpdir(), "hoard-site-"));                          // the hub offers a little room
    rooms.push(room);
    expect((await home("POST", "/api/engine/hoard/offer", { dir: room, gb: 0.01, kind: "extend" })).status).toBe(200);
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(64, 7)]);
    const up = await ask("POST", `/api/hoard/upload?${new URLSearchParams({ name: "fox.png", mime: "image/png", share: "household" })}`,
                         { ...OUT, authorization: `Bearer ${token}`, "content-type": "image/png" }, png);
    expect(up.status).toBe(200);
    const list = await out("GET", "/api/hoard/files?doors=1", undefined, token);
    const f = list.json.files.find((x: any) => x.name === "fox.png");
    expect(f.mine).toBe(true); expect(f.ownerName).toBe("Ada");
    expect(f.door).toMatch(/^\/hoard\/d\/[0-9a-f]{64}\?/);
    const got = await ask("GET", f.door, { ...OUT });                                   // the ticket is the leave
    expect(got.status).toBe(200); expect(got.headers["content-type"]).toBe("image/png"); expect(Number(got.headers["content-length"])).toBe(png.length);
    const sp = await out("GET", "/api/hoard/spells", undefined, token);
    expect(sp.json.spells.map((s: any) => s.name)).toEqual(["SPEAK", "RECITE", "WEAVE", "ASK"]);
  });
  it("a keeper renames a spell or puts it away, and the site follows", async () => {
    await home("POST", "/api/engine/hoard/spell", { kind: "spoken", name: "read aloud", what: "the words, in a voice", off: false });
    await home("POST", "/api/engine/hoard/spell", { kind: "answer", name: "ASK", what: "x", off: true });
    const sp = (await out("GET", "/api/hoard/spells", undefined, token)).json.spells;
    expect(sp.map((s: any) => s.name)).toEqual(["SPEAK", "READ ALOUD", "WEAVE"]);
    expect((await home("POST", "/api/engine/hoard/spell", { kind: "nonsense" })).status).toBe(400);
    expect(castable(spellsOf({}), "creation", true).map((s) => s.name)).toEqual(["ASK"]);
    expect(castable(spellsOf({}), "image", false).map((s) => s.name)).toEqual(["SPEAK", "WEAVE", "ASK"]);
  });
  it("a member makes a code for another device of their own; a stranger cannot", async () => {
    const r = await out("POST", "/api/hoard-signin/mine", {}, token);
    expect(r.status).toBe(200); expect(r.json.code).toMatch(/^[A-Z]{8}$/);
    expect((await out("POST", "/api/hoard-signin/mine", {})).status).toBe(401);
  });
  it("signs out: that browser's key no longer opens anything", async () => {
    expect((await out("POST", "/api/hoard-signin/out", {}, token)).status).toBe(200);
    expect((await out("GET", "/api/hoard", undefined, token)).status).toBe(401);
    const k = `k${createHash("sha256").update(token).digest("hex").slice(0, 12)}`;
    expect(Object.keys(JSON.parse(store.getSetting("hoard.people") ?? "{}"))).not.toContain(k);   // its line in the people goes too
  });
  it("too many wrong codes from one visitor, then a pause -- counted by the visitor, not the proxy", async () => {
    const other = { ...OUT, "x-forwarded-for": "198.51.100.7" };
    let last = 0;
    for (let i = 0; i < 9; i++) last = (await ask("POST", "/api/hoard-signin/code", other, JSON.stringify({ code: "NOPENOPE" }))).status;
    expect(last).toBe(429);
    expect((await out("POST", "/api/hoard-signin/ask", {})).status).toBe(200);       // someone else is not held up
  });
  it("a member removed: their passkey no longer signs in", async () => {
    await home("POST", "/api/engine/hoard/member/remove", { id: memberId });
    const q = await out("POST", "/api/hoard-signin/ask", {});
    expect((await out("POST", "/api/hoard-signin/in", { challenge: q.json.challenge, credential: phone.get(q.json.challenge) })).status).toBe(403);
  });
});
