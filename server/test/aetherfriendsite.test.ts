// C-613 (the user, 2026-12-01, by multiple choice): a friend outside the household reaches what is shared with them
// through THE AETHER's site. They redeem a member's invite code there with a name and a new passkey -- the friend made,
// the passkey bound to the friendship -- and sign in after with the passkey alone, on the same SIGN IN a member uses.
// They see and download only what is shared with them (NAMED FRIENDS; a time capsule stays shut), are never handed a
// paired key, and lose everything when the friendship is revoked. A real hub, two paired phones, a synthetic store.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { fakePasskey } from "./fake_passkey.js";

const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const ADA = "friendsite-ada-key-0123456789abcdef", BEN = "friendsite-ben-key-0123456789abcdef";
const room = mkdtempSync(join(tmpdir(), "aether-friend-"));
let port = 0;
beforeAll(async () => {
  store.addPhone(ADA, "Ada's phone"); store.addPhone(BEN, "Ben's phone");
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => { server.close(); rmSync(room, { recursive: true, force: true }); });

const HOST = "aether.daemons.codemusic.ca", ORIGIN = `https://${HOST}`;
const OUT = { host: HOST, "x-forwarded-for": "203.0.113.20", origin: ORIGIN };
type Res = { status: number; text: string; json: any; headers: Record<string, unknown> };
function ask(method: string, path: string, headers: Record<string, string> = {}, body?: string | Uint8Array): Promise<Res> {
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
/** by THE AETHER's public name, as a friend's browser: their token, if signed in */
const friend = (method: string, path: string, b?: unknown, token?: string) =>
  ask(method, path, { ...OUT, ...(token ? { "x-aether-friend": token } : {}) }, b === undefined ? undefined : JSON.stringify(b));
/** at home, as a member's paired phone */
const member = (method: string, path: string, b?: unknown, key = ADA) =>
  ask(method, path, { authorization: `Bearer ${key}` }, b === undefined ? undefined : JSON.stringify(b));
const put = (text: string, q: Record<string, string>) =>
  ask("POST", `/api/hoard/upload?${new URLSearchParams(q)}`, { authorization: `Bearer ${ADA}`, "content-type": "application/octet-stream" }, new TextEncoder().encode(text));

describe("a friend from outside, on THE AETHER's site (C-613)", () => {
  const dee = fakePasskey(HOST, ORIGIN);
  let code = "", token = "", friendId = "";
  const ids: Record<string, string> = {};

  it("redeems an invite code with a name and a new passkey: the friend made, signed in, the code used up", async () => {
    expect((await member("POST", "/api/engine/hoard/offer", { dir: room, gb: 0.01, kind: "extend" })).status).toBe(200);
    code = (await member("POST", "/api/aether/friends/invite", {})).json.code;
    expect((await friend("POST", "/api/aether-friend/code", { code: "ZZZZZZZZ", name: "Dee" })).status).toBe(404);
    expect((await friend("POST", "/api/aether-friend/code", { code })).status).toBe(400);              // a name, please
    const q = await friend("POST", "/api/aether-friend/code", { code: code.toLowerCase(), name: "Dee" });
    expect(q.status).toBe(200);
    expect(q.json).toMatchObject({ of: "Ada's phone", name: "Dee", rp: { id: HOST } });
    // a passkey for another site is refused, and the code is still good
    const elsewhere = fakePasskey("evil.example", "https://evil.example");
    expect((await friend("POST", "/api/aether-friend/made", { challenge: q.json.challenge, credential: elsewhere.create(q.json.challenge) })).status).toBe(400);
    const q2 = await friend("POST", "/api/aether-friend/code", { code, name: "Dee" });
    const made = await friend("POST", "/api/aether-friend/made", { challenge: q2.json.challenge, credential: dee.create(q2.json.challenge) });
    expect(made.status).toBe(200);
    expect(made.json).toMatchObject({ name: "Dee", of: "Ada's phone", friend: true });
    token = made.json.token;
    expect((await friend("POST", "/api/aether-friend/code", { code, name: "Eve" })).status).toBe(404);   // used up
    expect((await friend("GET", "/api/aether-friend", undefined, token)).json).toMatchObject({ signedIn: true, name: "Dee", of: "Ada's phone" });
    const mine = (await member("GET", "/api/aether/friends")).json.friends;
    expect(mine).toEqual([expect.objectContaining({ name: "Dee", household: false, mine: true })]);
    friendId = mine[0].id;
  });

  it("is never handed a paired key: its token opens THE HOARD's own requests to no one", async () => {
    expect((await ask("GET", "/api/hoard/files", { ...OUT, authorization: `Bearer ${token}` })).status).toBe(401);
    expect((await ask("GET", "/api/aether", { ...OUT, authorization: `Bearer ${token}` })).status).toBe(302);   // not on this name at all
    expect((await friend("GET", "/api/aether-friend/files")).status).toBe(401);                                  // no token: nothing
  });

  it("lists only what is shared with them -- a capsule by its name and day -- and downloads it", async () => {
    const opens = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    ids.shared = (await put("the secret of the good soup", { name: "soup.txt", mime: "text/plain", share: "friends", friends: friendId })).json.file.id;
    ids.capsule = (await put("for later", { name: "later.txt", mime: "text/plain", share: "friends", friends: friendId, opens })).json.file.id;
    ids.private = (await put("Ada's own", { name: "own.txt", share: "me" })).json.file.id;
    ids.household = (await put("the household's", { name: "house.txt", share: "household" })).json.file.id;
    ids.inHousehold = (await put("in the household's hoard", { name: "shelf.txt", place: "household" })).json.file.id;
    const list = await friend("GET", "/api/aether-friend/files", undefined, token);
    expect(list.status).toBe(200);
    expect(list.json.files.map((f: any) => f.name).sort()).toEqual(["later.txt", "soup.txt"]);
    const cap = list.json.files.find((f: any) => f.name === "later.txt");
    expect(cap).toEqual({ id: ids.capsule, name: "later.txt", ownerName: "Ada's phone", added: expect.any(Number), sealed: true, opensAt: Date.parse(opens) });
    expect(JSON.stringify(list.json)).not.toMatch(/"sha"|"owner"|"friends"/);                                     // nothing of the household's
    const got = await friend("GET", `/api/aether-friend/files/${ids.shared}/file`, undefined, token);
    expect(got.status).toBe(200); expect(got.text).toBe("the secret of the good soup");
  });

  it("a once-only file says so in the list (so the gallery never opens it), and one whole download ends it", async () => {
    ids.once = (await put("only once", { name: "once.txt", mime: "text/plain", share: "friends", friends: friendId, once: "1" })).json.file.id;
    const row = (await friend("GET", "/api/aether-friend/files", undefined, token)).json.files.find((f: any) => f.id === ids.once);
    expect(row).toMatchObject({ once: true, sealed: false, size: 9, mime: "text/plain" });
    expect((await friend("GET", `/api/aether-friend/files/${ids.once}/file`, undefined, token)).text).toBe("only once");
    expect((await friend("GET", "/api/aether-friend/files", undefined, token)).json.files.map((f: any) => f.id)).not.toContain(ids.once);
    expect((await friend("GET", `/api/aether-friend/files/${ids.once}/file`, undefined, token)).status).not.toBe(200);
  });

  it("is refused what is not shared with them, and a capsule until it opens", async () => {
    for (const k of ["capsule", "private", "household", "inHousehold"]) {
      const r = await friend("GET", `/api/aether-friend/files/${ids[k]}/file`, undefined, token);
      expect([k, r.status]).toEqual([k, 403]);
    }
    expect((await friend("GET", `/api/aether-friend/files/${ids.capsule}/file`, undefined, token)).json.error).toMatch(/time capsule/);
    expect((await friend("GET", "/api/aether-friend/files/0000000000000000/file", undefined, token)).status).toBe(404);
  });

  it("signs in again with the passkey alone, on the same SIGN IN a member uses", async () => {
    expect((await friend("POST", "/api/aether-friend/out", {}, token)).status).toBe(200);
    expect((await friend("GET", "/api/aether-friend/files", undefined, token)).status).toBe(401);           // that browser forgotten
    const q = await friend("POST", "/api/hoard-signin/ask", {});
    const r = await friend("POST", "/api/hoard-signin/in", { challenge: q.json.challenge, credential: dee.get(q.json.challenge) });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ name: "Dee", friend: true });
    token = r.json.token;
    expect((await friend("GET", "/api/aether-friend/files", undefined, token)).json.files).toHaveLength(2);
    expect((await ask("GET", "/api/hoard-signin", { ...OUT, authorization: `Bearer ${token}` })).json).toMatchObject({ signedIn: false });   // not a member
  });

  it("revoked by the member: the token opens nothing, the passkey signs in no one, and the share is shut", async () => {
    expect((await member("POST", "/api/aether/friends/revoke", { id: friendId })).json.friends).toEqual([]);
    expect((await friend("GET", "/api/aether-friend/files", undefined, token)).status).toBe(401);
    expect((await friend("GET", `/api/aether-friend/files/${ids.shared}/file`, undefined, token)).status).toBe(401);
    const q = await friend("POST", "/api/hoard-signin/ask", {});
    expect((await friend("POST", "/api/hoard-signin/in", { challenge: q.json.challenge, credential: dee.get(q.json.challenge) })).status).toBe(403);
  });

  it("a friend may end it themselves, as either side may", async () => {
    const c = (await member("POST", "/api/aether/friends/invite", {}, BEN)).json.code;
    const fay = fakePasskey(HOST, ORIGIN);
    const q = await friend("POST", "/api/aether-friend/code", { code: c, name: "Fay" });
    const t = (await friend("POST", "/api/aether-friend/made", { challenge: q.json.challenge, credential: fay.create(q.json.challenge) })).json.token;
    expect((await member("GET", "/api/aether/friends", undefined, BEN)).json.friends).toHaveLength(1);
    expect((await friend("POST", "/api/aether-friend/leave", {}, t)).status).toBe(200);
    expect((await member("GET", "/api/aether/friends", undefined, BEN)).json.friends).toEqual([]);
    expect((await friend("GET", "/api/aether-friend/files", undefined, t)).status).toBe(401);
  });
});
