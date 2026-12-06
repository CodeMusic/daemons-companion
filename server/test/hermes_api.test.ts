// C-744: /api/hermes/* on the hub -- who may text the Hermes agent, and at what level. On a synthetic save; only
// +1 555 01xx handles and @example.com addresses.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { ROVERBYTE } from "../src/damagotchi/hermesbook.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "hermes-api-"));
const savePath = join(dir, "copy.sav"), database = join(dir, "c.db");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7,
  slots: [{ counter: 1, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, away: true },
                                { personality: 98, otId: 7, species: 4, nickname: "EMB", level: 5 }] }, { counter: 0, party: [] }] }));
const server = makeServer({ ...DEFAULTS, database, savePath, edition: "CONTEXT" as const });
let base = "";
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const get = (p: string, h: Record<string, string> = {}) => fetch(base + p, { headers: h });
const post = (p: string, b: unknown, h: Record<string, string> = {}) =>
  fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });
const OWNER = "+1 555 0100", STRANGER = "+1 555 0123";

describe("/api/hermes", () => {
  it("knows the owner once trusted, and not a stranger", async () => {
    await post("/api/text/settings", { trainer: OWNER });
    const o = await get(`/api/hermes/who?handle=${encodeURIComponent(OWNER)}&chat=c1`).then((r) => r.json());
    expect(o).toMatchObject({ known: true, level: { id: "owner" }, pool: "owner", form: ROVERBYTE });
    const s = await get(`/api/hermes/who?handle=${encodeURIComponent(STRANGER)}&chat=c1`).then((r) => r.json());
    expect(s).toMatchObject({ known: false, level: null });
    expect((await get("/api/hermes/who?chat=c1")).status).toBe(400);
  });
  it("holds a stranger's first text, shows it without digits, and adds them from it", async () => {
    const r = await post("/api/hermes/request", { handle: STRANGER, text: "hello there" }).then((x) => x.json());
    expect(r).toMatchObject({ shown: "…0123", count: 1 });
    const state = await get("/api/hermes/state").then((x) => x.json());
    expect(state.requests).toHaveLength(1);
    expect(state.types.map((t: any) => t.id)).toContain("friend");
    const text = JSON.stringify(state);
    expect(text).not.toContain("5550123");
    expect(text).not.toContain("555 0123");
    const p = await post("/api/hermes/people", { name: "Pat", type: "friend", hash: r.hash }).then((x) => x.json());
    expect(p).toMatchObject({ name: "Pat", type: "friend", shown: ["…0123"] });
    const after = await get("/api/hermes/state").then((x) => x.json());
    expect(after.requests).toHaveLength(0);
    expect(JSON.stringify(after)).not.toContain("5550123");
    const w = await get(`/api/hermes/who?handle=${encodeURIComponent(STRANGER)}&chat=c1`).then((x) => x.json());
    expect(w).toMatchObject({ known: true, level: { id: "friend" } });
    expect((await post(`/api/hermes/people/${p.id}`, { type: "family" })).status).toBe(200);
    expect((await post(`/api/hermes/people/${p.id}`, { type: "nope" })).status).toBe(400);
    expect((await fetch(`${base}/api/hermes/people/${p.id}`, { method: "DELETE" })).status).toBe(200);
    const gone = await get(`/api/hermes/who?handle=${encodeURIComponent(STRANGER)}&chat=c1`).then((x) => x.json());
    expect(gone.known).toBe(false);
  });
  it("names the hash it keeps for a handle in who, the same one a request carries (C-745: the plugin matches by it)", async () => {
    const h = "+1 555 0144";
    const r = await post("/api/hermes/request", { handle: h, text: "hi" }).then((x) => x.json());
    const w = await get(`/api/hermes/who?handle=${encodeURIComponent(h)}&chat=c1`).then((x) => x.json());
    expect(w.hash).toBe(r.hash);
    expect(JSON.stringify(w)).not.toContain("5550144");
    await post("/api/hermes/decline", { hash: r.hash });     // leave the list as the next test expects it
  });
  it("declines a request, which blocks the handle", async () => {
    const h = "+1 555 0177";
    const r = await post("/api/hermes/request", { handle: h, text: "psst" }).then((x) => x.json());
    expect((await post("/api/hermes/decline", { hash: r.hash })).status).toBe(200);
    expect((await get("/api/hermes/state").then((x) => x.json())).requests).toHaveLength(0);
    expect((await post("/api/hermes/decline", {})).status).toBe(400);
  });
  it("saves a type, and refuses to delete the Owner or one in use", async () => {
    const t = { id: "guest", name: "Guest", tools: "chat", memory: "none", notifyNewDaemon: false, canSwitchDaemon: false, dailyLimit: 5, web: false, unknownReply: "silent" };
    expect((await post("/api/hermes/types", t)).status).toBe(200);
    expect((await post("/api/hermes/types", { ...t, id: "bad", tools: "root" })).status).toBe(400);
    expect((await post("/api/hermes/types", { ...t, id: "owner" })).status).toBe(409);
    expect((await fetch(`${base}/api/hermes/types/owner`, { method: "DELETE" })).status).toBe(409);
    await post("/api/hermes/people", { name: "Gus", type: "guest", hash: "a".repeat(16) });
    expect((await fetch(`${base}/api/hermes/types/guest`, { method: "DELETE" })).status).toBe(409);
    expect((await fetch(`${base}/api/hermes/types/friend`, { method: "DELETE" })).status).toBe(200);
  });
  it("sets a chat's form to RoverByte, null, or a daemon sent to the companion -- no other", async () => {
    expect((await post("/api/hermes/form", { chat: "c2", species: 4 })).status).toBe(409);      // in the party, not away
    expect((await post("/api/hermes/form", { chat: "c2", species: 1 })).status).toBe(200);      // away
    expect(await get("/api/hermes/who?handle=" + encodeURIComponent(OWNER) + "&chat=c2").then((r) => r.json())).toMatchObject({ form: 1 });
    expect(await post("/api/hermes/form", { chat: "c2", species: null }).then((r) => r.json())).toEqual({ form: ROVERBYTE });
    expect(await post("/api/hermes/form", { chat: "c2", species: ROVERBYTE }).then((r) => r.json())).toEqual({ form: ROVERBYTE });
    expect((await post("/api/hermes/form", { chat: "c2" })).status).toBe(400);
  });
  it("carries the commands, and sets who hears of new daemons", async () => {
    const state = await get("/api/hermes/state").then((x) => x.json());
    expect(state.commands.map((c: any) => c.id)).toEqual(["speak", "look", "sing", "which", "become", "back", "stopNew"]);
    expect((await post("/api/hermes/notify", { handle: "+1 555 0178", on: true })).status).toBe(404);
    expect((await post("/api/hermes/notify", { handle: "+1 555 0178" })).status).toBe(400);
    const r = await post("/api/hermes/request", { handle: "+1 555 0178", text: "hi" }).then((x) => x.json());
    await post("/api/hermes/people", { name: "Pal", type: "family", hash: r.hash });
    expect(await post("/api/hermes/notify", { handle: "+1 555 0178", on: false }).then((x) => x.json())).toEqual({ ok: true });
    const n = await get("/api/hermes/notify").then((x) => x.json());
    expect(n.people.find((p: any) => p.hashes.includes(r.hash))).toMatchObject({ on: false });
    expect(JSON.stringify(n)).not.toContain("5550178");
  });
  it("is closed through the relay, for every route", async () => {
    const relay = { "x-companion-relay": "anything" };
    for (const [m, p] of [["GET", "/api/hermes/who?handle=x&chat=y"], ["GET", "/api/hermes/state"], ["POST", "/api/hermes/request"],
      ["POST", "/api/hermes/people"], ["POST", "/api/hermes/people/x"], ["DELETE", "/api/hermes/people/x"], ["POST", "/api/hermes/decline"],
      ["POST", "/api/hermes/types"], ["DELETE", "/api/hermes/types/x"], ["POST", "/api/hermes/form"],
      ["GET", "/api/hermes/notify"], ["POST", "/api/hermes/notify"]]) {
      const r = await fetch(base + p, { method: m, headers: { "content-type": "application/json", ...relay }, body: m === "POST" ? "{}" : undefined });
      expect(r.status, `${m} ${p}`).toBe(403);
    }
  });
  it("is closed through the relay even with its right secret and a paired phone's key (final review M11)", async () => {
    const { code } = await post("/api/pair/code", {}).then((r) => r.json());
    const { token } = await post("/api/pair", { code, name: "a phone" }).then((r) => r.json());
    const secret = (await get("/api/settings/relay").then((r) => r.json())).secret as string;
    const away = { authorization: `Bearer ${token}`, "x-companion-relay": secret };
    expect((await get("/api/mind/tasks", away)).status).toBe(200);          // the key and the secret are good ones
    expect((await get("/api/hermes/state", away)).status).toBe(403);
    expect((await get(`/api/hermes/who?handle=${encodeURIComponent(OWNER)}&chat=c1`, away)).status).toBe(403);
  });
});
