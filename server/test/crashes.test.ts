// C-855: POST /api/crash -- a good report kept as one file, a bad or oversized one refused, a public address refused.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { checkCrash, CRASH_MOST, isHomeAddress, keepCrash } from "../src/shared/crashes.js";

const dir = mkdtempSync(join(tmpdir(), "crashes-"));
const crashes = join(dir, "crashes");
const server = makeServer({ ...DEFAULTS, database: join(dir, "c.sqlite") });
let hub = "";

const GOOD = { app: "DAEMONS", build: "412", version: "1.4.0", when: "2027-01-02T10:00:00Z", kind: "TypeError",
               message: "what someone typed", stack: "TypeError: x\n    at render (index.bundle:1:2)\n    at App (index.bundle:3:4)" };
const kept = () => existsSync(crashes) ? readdirSync(crashes).filter((f) => f.endsWith(".json")) : [];
async function post(b: unknown, raw?: string, headers: Record<string, string> = {}) {
  const r = await fetch(hub + "/api/crash", { method: "POST", headers: { "content-type": "application/json", connection: "close", ...headers },
    body: raw ?? JSON.stringify(b) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}
async function from<T>(address: string, work: () => Promise<T>): Promise<T> {
  const at = (req: IncomingMessage) => { Object.defineProperty(req.socket, "remoteAddress", { value: address, configurable: true }); };
  server.prependListener("request", at);
  try { return await work(); } finally { server.off("request", at); }
}

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

describe("POST /api/crash", () => {
  it("keeps a good report as one file, in the form crashtriage.py reads", async () => {
    const r = await post(GOOD);
    expect(r.status).toBe(201);
    expect(kept()).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(crashes, kept()[0]), "utf8"))).toEqual(GOOD);
    expect(readdirSync(crashes).filter((f) => f.endsWith(".part"))).toEqual([]);
  });

  it("keeps a second report beside the first, never over it", async () => {
    expect((await from("192.168.1.50", () => post(GOOD))).status).toBe(201);
    expect((await from("100.101.5.6", () => post(GOOD))).status).toBe(201);
    expect(kept()).toHaveLength(3);
  });

  it("refuses a bad report", async () => {
    const before = kept().length;
    expect((await post(null, "not json")).status).toBe(400);
    expect((await post([GOOD])).status).toBe(400);
    expect((await post({ ...GOOD, stack: undefined })).status).toBe(400);
    expect((await post({ ...GOOD, when: "yesterday-ish" })).status).toBe(400);
    expect((await post({ ...GOOD, app: { name: "x" } })).status).toBe(400);
    expect((await post({ ...GOOD, id: "../../x" })).status).toBe(400);
    expect(kept()).toHaveLength(before);
  });

  it("refuses an oversized one", async () => {
    const before = kept().length;
    expect((await post({ ...GOOD, stack: "x".repeat(CRASH_MOST) })).status).toBe(413);
    expect((await post({ ...GOOD, message: "x".repeat(9 * 1024) })).status).toBe(400);
    expect(kept()).toHaveLength(before);
  });

  it("refuses a public address, a proxy, and GET", async () => {
    const before = kept().length;
    expect((await from("8.8.8.8", () => post(GOOD))).status).toBe(403);
    expect((await from("2001:db8::1", () => post(GOOD))).status).toBe(403);
    expect((await post(GOOD, undefined, { "x-forwarded-for": "203.0.113.9" })).status).toBe(403);
    expect((await fetch(hub + "/api/crash", { headers: { connection: "close" } })).status).toBe(405);
    expect(kept()).toHaveLength(before);
  });
});

describe("the pieces", () => {
  it("knows the home addresses", () => {
    for (const a of ["127.0.0.1", "::1", "::ffff:10.0.0.69", "172.20.1.1", "192.168.0.2", "100.64.0.1", "fd7a:115c:a1e0::1", "fe80::1"])
      expect(isHomeAddress(a), a).toBe(true);
    for (const a of [undefined, "", "8.8.8.8", "172.32.0.1", "100.128.0.1", "::ffff:1.1.1.1", "2001:db8::1"])
      expect(isHomeAddress(a), String(a)).toBe(false);
  });

  it("keeps only the fields it knows", () => {
    const c = checkCrash({ ...GOOD, device: "someone's phone" });
    expect(c.ok && Object.keys(c.crash).sort()).toEqual(Object.keys(GOOD).sort());
  });

  it("writes every report under its own name", () => {
    const d = join(dir, "many"), c = checkCrash(GOOD);
    if (!c.ok) throw new Error(c.error);
    const at = new Date("2027-01-02T00:00:00Z");
    const names = new Set(Array.from({ length: 20 }, () => keepCrash(d, c.crash, at)));
    expect(names.size).toBe(20);
    expect(readdirSync(d)).toHaveLength(20);
  });
});
