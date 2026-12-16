// d-Suite stage 4.1 (DAEMONS docs/superpowers/plans/2026-12-14-d-suite.md): MANIFOLD, the company's files, an owner of
// their own on THE HOARD. MANIFOLD's key lists, reads, puts, versions and deletes MANIFOLD's files and is refused every
// household file; a household key (a keeper's too) is refused every MANIFOLD file. Synthetic files only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Hoard } from "../src/hoard/hoard.js";
import { canCarry, canRead, canRemove, MANIFOLD, sameSide, type Who } from "../src/hoard/rules.js";

const tmp = mkdtempSync(join(tmpdir(), "hoardmanifold-test-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const ada: Who = { key: "kada000000001", name: "Ada" };
const bytes = (t: string) => Readable.from([Buffer.from(t)]);

function ledger() {
  const store = new Store(":memory:"), H = new Hoard(store, join(mkdtempSync(join(tmp, "hub-")), "hoard"));
  H.setHere({ dir: mkdtempSync(join(tmp, "drive-")), bytes: 50e6, kind: "extend" });
  const key = H.newCompanyKey(), company = H.companyFor(key)!;
  return { H, key, company };
}

describe("MANIFOLD on THE HOARD (d-Suite 4.1)", () => {
  it("its key is its own: shown once, and the one before stops opening anything", () => {
    const { H, key, company } = ledger();
    expect(company).toEqual({ key: MANIFOLD, name: "MANIFOLD", company: true });
    expect(H.companyFor("some-phone-token")).toBeNull();
    expect(H.keeper(company)).toBeNull();                    // never a keeper, even before any are named
    H.newCompanyKey();
    expect(H.companyFor(key)).toBeNull();
  });

  it("MANIFOLD's key lists, reads, puts, versions and deletes MANIFOLD's files, and never a household file", async () => {
    const { H, company } = ledger();
    const mine = (await H.take(bytes("ada's letter"), { name: "letter.txt", share: "household" }, ada)).file;
    const house = (await H.take(bytes("the household's"), { name: "house.txt", place: "household" }, ada)).file;
    const v1 = (await H.take(bytes("first"), { name: "plan.txt", place: "household", share: "household" }, company)).file;
    expect(v1).toMatchObject({ place: MANIFOLD });           // whatever it asked for, it is MANIFOLD's
    const v2 = (await H.take(bytes("second"), { name: "plan.txt" }, company)).file;
    expect(H.list(company).map((f) => f.id)).toEqual([v2.id]);
    expect(H.file(v2.id, company).size).toBe(6);
    expect(H.versions(v2.id, company).map((v) => v.id)).toEqual([v1.id]);
    for (const id of [mine.id, house.id]) {
      expect(() => H.file(id, company)).toThrow(/not shared with you/);
      expect(() => H.remove(id, company)).toThrow(/only the one/);
      expect(() => H.carry(id, "own", "copy", company)).toThrow();
    }
    H.remove(v2.id, company);
    expect(H.list(company)).toEqual([]);
    expect(H.deleted(company).map((f) => f.id)).toEqual([v2.id]);
    expect(H.restore(v2.id, company).file.id).toBe(v2.id);
  });

  it("a household key, a keeper's too, is refused every MANIFOLD file", async () => {
    const { H, company } = ledger();
    const f = (await H.take(bytes("the company's"), { name: "c.txt" }, company)).file;
    const keeper = H.keeper(ada)!;                           // no keepers named: Ada is one
    for (const who of [ada, keeper, { key: "here", name: "this machine" }]) {
      expect(H.list(who).map((x) => x.id)).not.toContain(f.id);
      expect(() => H.file(f.id, who)).toThrow(/not shared with you/);
      expect(() => H.remove(f.id, who)).toThrow(/only the one/);
      expect(() => H.carry(f.id, "household", "move", who)).toThrow();
    }
    H.remove(f.id, company);
    expect(() => H.restore(f.id, keeper)).toThrow(/only its owner/);
    expect(H.lately(ada).map((x) => x.id)).not.toContain(f.id);
  });

  it("the rules: one wall, asked first", () => {
    const file = { owner: MANIFOLD, place: MANIFOLD } as any, theirs = { owner: "kada000000001", place: "household", share: "household", until: null, once: false, taken: null } as any;
    const company: Who = { key: MANIFOLD, name: "MANIFOLD", company: true };
    expect([sameSide(file, company), sameSide(file, ada), sameSide(theirs, company), sameSide(theirs, ada)]).toEqual([true, false, false, true]);
    expect(canRead(theirs, company, 0)).toBe(false);
    expect(canRemove(file, { ...ada, keeper: true })).toBe(false);
    expect(canCarry(file, company, "own")).toBe(false);
  });
});

// ---------------------------------------------------------------- the requests, on a real hub
const store = new Store(":memory:");
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
const A = "manifold-a-key-0123456789abcdef";
let hub = "", M = "";
const as = (key: string): Record<string, string> => ({ authorization: `Bearer ${key}` });
beforeAll(async () => {
  store.addPhone(A, "Ada's phone");
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  hub = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (p: string, b: unknown) => fetch(hub + p, { method: "POST", headers: { ...as(A), "content-type": "application/json" }, body: JSON.stringify(b) });
  await post("/api/engine/hoard/offer", { dir: mkdtempSync(join(tmp, "srv-")), gb: 0.05, kind: "extend" });
  M = (await (await post("/api/engine/hoard/manifold-key", {})).json()).key;
});
afterAll(() => { server.close(); });
describe("MANIFOLD's key, asked of the hub (d-Suite 4.1)", () => {
  it("opens THE HOARD's files of MANIFOLD and no other door", async () => {
    expect(M).toMatch(/^mf_/);
    const up = await (await fetch(`${hub}/api/hoard/upload?name=deck.txt`, { method: "POST", headers: { ...as(M), "content-type": "application/octet-stream" }, body: new TextEncoder().encode("slides") })).json();
    expect(up.file).toMatchObject({ name: "deck.txt", place: MANIFOLD });
    const theirs = (await (await fetch(`${hub}/api/hoard/files`, { headers: as(A) })).json()).files;
    expect(theirs.map((f: { id: string }) => f.id)).not.toContain(up.file.id);
    expect((await (await fetch(`${hub}/api/hoard/files`, { headers: as(M) })).json()).files.map((f: { id: string }) => f.id)).toEqual([up.file.id]);
    expect((await fetch(`${hub}/api/engine/hoard`, { headers: as(M) })).status).toBe(403);
    expect((await fetch(`${hub}/api/goals`, { headers: as(M) })).status).toBe(403);
  });
  it("opens them from another machine too, and no other door", async ({ skip }) => {
    const ip = Object.values(networkInterfaces()).flat().find((i) => i && !i.internal && i.family === "IPv4")?.address;
    if (!ip) return skip();
    const net = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, store);
    await new Promise<void>((r) => net.listen(0, ip, () => r()));
    const at = `http://${ip}:${(net.address() as AddressInfo).port}`;
    try {
      expect((await fetch(`${at}/api/hoard/files`, { headers: as(M) })).status).toBe(200);
      expect((await fetch(`${at}/api/hoard/files`, { headers: as("mf_not-the-key") })).status).toBe(403);
      for (const p of ["/api/engine/hoard", "/api/goals"]) expect((await fetch(at + p, { headers: as(M) })).status).toBe(403);
    } finally { net.close(); }
  });
});
