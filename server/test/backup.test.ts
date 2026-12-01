// C-434: THE VAULT and the hub's BACKUP -- every HOME and SHARED space kept sealed at a vault that holds no key, a recovery
// code shown once, and a new hub that gets everything back from the code alone. All on scratch databases.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, mkdtempSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fromBase64, keyringName, sealedName } from "@daemons/praxis";
import { Backup, backupFile, freshHub, PROVE_EVERY_MS, QUIET_MS, restore, restoreBeside, restoredDir, takeRestored } from "../src/backup.js";
import { blobsBeside } from "../src/shared/blobstore.js";
import { Store } from "../src/shared/db.js";
import { LIFE } from "../src/lifemanagement/goals.js";
import { RESEARCH } from "../src/lifemanagement/research.js";
import { hubPeer } from "../src/shared/praxissync.js";
import { readCode, recoveryCode, wrappingKey } from "../src/sealing.js";
import { makeVault, tokenFor } from "../src/vault.js";

const dir = mkdtempSync(join(tmpdir(), "c434-"));
const vaultDir = join(dir, "vault");
const TOKEN = "a-scratch-household-token";
const vault = makeVault(vaultDir);
writeFileSync(join(vaultDir, "vault.json"), JSON.stringify({ households: { scratch: { token: tokenFor(TOKEN), since: "2026-11-22T00:00:00Z" } } }));
let url = "";
beforeAll(async () => {
  await new Promise<void>((r) => vault.listen(0, "127.0.0.1", () => r()));
  url = `http://127.0.0.1:${(vault.address() as AddressInfo).port}`;
});
afterAll(() => vault.close());

// a recovery code's key is scrypt's (N = 2^15): slow by design, and slower on a machine busy with builds
const SLOW = 30_000;
const plan = (...steps: string[]) => ({ subitems: [{ title: "", steps }] });
const shut = (...s: Store[]) => { for (const x of s) (x.db as unknown as { close(): void }).close(); };
/** every byte the vault keeps, as one string: what anyone holding its disk could read */
const everything = (d: string): string => readdirSync(d, { withFileTypes: true })
  .map((e) => (e.isDirectory() ? everything(join(d, e.name)) : readFileSync(join(d, e.name)).toString("latin1"))).join("\n");

describe("the recovery code", () => {
  it("is 140 bits in seven groups of four, read as Crockford's base32 reads it", () => {
    const c = recoveryCode();
    expect(c).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(recoveryCode()).not.toBe(c);
    expect(readCode(c.toLowerCase().replace(/-/g, " "))).toBe(c);
    expect(readCode("O1IL-0000-0000-0000-0000-0000-0000")).toBe("0111-0000-0000-0000-0000-0000-0000");
    expect(readCode("too short")).toBeNull();
    expect(Buffer.from(wrappingKey(c)).equals(Buffer.from(wrappingKey(c.toLowerCase())))).toBe(true);
    expect(() => wrappingKey("nope")).toThrow();
  }, SLOW);
});

describe("where the vault is", () => {
  it("comes from config.json, or from the hub's settings once set on the site, checked", async () => {
    const { setVault, vaultOf } = await import("../src/backup.js");
    const s = new Store(":memory:");
    expect(vaultOf(s)).toBeNull();
    expect(() => setVault(s, "roverbyteseer:4760", TOKEN)).toThrow(/address/);
    expect(() => setVault(s, "http://roverbyteseer:4760", "short")).toThrow(/token/);
    setVault(s, "http://roverbyteseer:4760/", TOKEN);
    expect(vaultOf(s)).toEqual({ url: "http://roverbyteseer:4760", token: TOKEN });
    // read at each use, so a vault set after the server started is the one the backup turns on with
    let now: { url: string; token: string } | null = null;
    const b = new Backup(s, blobsBeside(":memory:"), null, () => now);
    expect(b.status().vault).toBeNull();
    now = vaultOf(s);
    expect(b.status().vault).toBe("http://roverbyteseer:4760");
  });
});

describe("C-434: the backup to THE VAULT", () => {
  const hubDb = join(dir, "hub", "companion.sqlite");
  let code = "";

  it("refuses a caller without a household's token, and keeps nothing it could read", async () => {
    expect((await fetch(`${url}/api/praxis/have`, { method: "POST", body: "{}" })).status).toBe(401);
    expect((await fetch(`${url}/vault/status`)).status).toBe(200);
    // an open event sent by mistake is refused, never kept
    const store = new Store(":memory:");
    store.addGoal("An open secret", plan("Tell no one"));
    const open = store.life.px.missing({});
    const r = await hubPeer(url, TOKEN).receive(open);
    expect(r).toMatchObject({ applied: 0, rejected: open.length });
    expect(await hubPeer(url, TOKEN).have()).toEqual({});
  });

  it("is off until turned on, then shows the code once and keeps every HOME space sealed", async () => {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "hub"), { recursive: true });
    const hub = new Store(hubDb);
    const g = hub.addGoal("Clear the garden", plan("Pull the weeds", "Turn the soil", "Rake the leaves"));
    hub.completeStep(g.subitems[0].steps[0].id);
    hub.completeStep(g.subitems[0].steps[1].id);
    const nothing = new Backup(hub, blobsBeside(hubDb), backupFile(hubDb), null);
    expect(nothing.status()).toMatchObject({ on: false, vault: null });
    await expect(nothing.turnOn()).rejects.toThrow(/no vault/);

    const backup = new Backup(hub, blobsBeside(hubDb), backupFile(hubDb), { url, token: TOKEN });
    expect(backup.status()).toMatchObject({ on: false, vault: url });
    code = await backup.turnOn();
    expect(readCode(code)).toBe(code);
    const s = backup.status();
    expect(s).toMatchObject({ on: true, spaces: 1, unread: 0 });
    expect(s.sent).toBe(hub.life.px.missing({}).length);
    await expect(backup.turnOn()).rejects.toThrow(/on already/);

    // backup.json beside the database, this machine's alone; the code is in it nowhere
    const file = backupFile(hubDb)!;
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, "utf8")).not.toContain(code);
    expect(readFileSync(file, "utf8")).not.toContain(code.replace(/-/g, ""));

    // the vault holds the hub's events, and nothing on its disk says what they are
    expect(await hubPeer(url, TOKEN).have()).toEqual(hub.life.px.have(Object.keys(await hubPeer(url, TOKEN).have())));
    const disk = everything(vaultDir);
    for (const w of ["Clear the garden", "Pull the weeds", "garden", "Rake", "LIFE", "goal"]) expect(disk).not.toContain(w);
    expect(disk).not.toContain(code);

    // safe to repeat; a step ticked later goes at the next run
    expect(await backup.run()).toMatchObject({ sent: 0, taken: 0 });
    hub.completeStep(g.subitems[0].steps[2].id);
    expect((await backup.run()).sent).toBeGreaterThan(0);
    shut(hub);
  }, SLOW);

  it("gives a new hub everything back from the code alone, and that hub carries the backup on", async () => {
    const before = new Store(hubDb);
    const goals = before.goals(), arete = before.life.arete(new Date()).held;
    expect(arete).toBeGreaterThanOrEqual(20);                  // the goal was finished: its ARETE is part of what comes back

    const freshDb = join(dir, "fresh", "companion.sqlite");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "fresh"), { recursive: true });
    await expect(restore({ database: freshDb, vault: { url, token: TOKEN }, code: recoveryCode() })).rejects.toThrow(/no keyring/);
    const r = await restore({ database: freshDb, vault: { url, token: TOKEN }, code: code.toLowerCase() });
    expect(r).toMatchObject({ spaces: 1, generation: 0 });
    expect(r.events).toBe(before.life.px.missing({}).length);

    const fresh = new Store(freshDb);
    expect(fresh.goals()).toEqual(goals);
    expect(fresh.life.arete(new Date()).held).toBe(arete);
    expect(fresh.life.px.space(fresh.life.life)!.keeper).toBe(fresh.life.px.replica);   // it numbers what comes next
    const next = fresh.addGoal("Plant the bulbs", plan("Dig"));
    expect(next.id).toBe(goals[goals.length - 1].id + 1);

    // and it backs up as the old hub did, under the same keys
    expect(existsSync(backupFile(freshDb)!)).toBe(true);
    const carried = new Backup(fresh, blobsBeside(freshDb), backupFile(freshDb), { url, token: TOKEN });
    expect((await carried.run())).toMatchObject({ on: true, unread: 0 });
    expect(carried.status().sent).toBeGreaterThan(0);
    // into a database that holds events already, never
    await expect(restore({ database: freshDb, vault: { url, token: TOKEN }, code })).rejects.toThrow(/new database only/);
    shut(before, fresh);
  }, SLOW);

  it("keeps a new space's key in the next generation of the keyring", async () => {
    const hub = new Store(hubDb);
    const backup = new Backup(hub, blobsBeside(hubDb), backupFile(hubDb), { url, token: TOKEN });
    const form = LIFE;
    hub.life.px.makeSpace({ title: "Shared with a friend", form, reach: "shared" });
    hub.life.px.makeSpace({ title: "This phone's", form, reach: "phone" });
    expect(await backup.run()).toMatchObject({ spaces: 2, unread: 0 });
    const kept = JSON.parse(readFileSync(backupFile(hubDb)!, "utf8"));
    expect(kept.generation).toBe(1);
    const again = join(dir, "again", "companion.sqlite");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "again"), { recursive: true });
    expect(await restore({ database: again, vault: { url, token: TOKEN }, code })).toMatchObject({ spaces: 2, generation: 1 });
    shut(hub);
  }, SLOW);
});

// C-662: a backup is only as good as a restore -- the hub proves what the vault keeps opens and matches, in memory, once a
// week and on PROVE NOW. Its own household at the same scratch vault, so the C-434 tests above are untouched.
describe("C-662: the backup proved", () => {
  const TOKEN2 = "a-second-scratch-household";
  const proveDb = join(dir, "proved", "companion.sqlite");
  const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
  let t = Date.parse("2026-11-30T12:00:00Z");
  /** the vault's file for a sealed name, found on its disk */
  const atVault = (name: string) => join(vaultDir, "households", "second-blobs", name.slice(0, 2), name);

  beforeAll(() => {
    const book = JSON.parse(readFileSync(join(vaultDir, "vault.json"), "utf8"));
    book.households.second = { token: tokenFor(TOKEN2), since: "2026-11-30T00:00:00Z" };
    writeFileSync(join(vaultDir, "vault.json"), JSON.stringify(book));
    mkdirSync(join(dir, "proved"), { recursive: true });
  });

  it("is off until the backup is on, then proves every space's events and files open, and keeps the proof", async () => {
    const hub = new Store(proveDb, { now: () => t });
    const g = hub.addGoal("Mend the gate", plan("Find the hinge", "Oil it"));
    hub.completeStep(g.subitems[0].steps[0].id);
    // a space that names a file: a study's source, its bytes held beside the database
    const blobs = blobsBeside(proveDb), bytes = new TextEncoder().encode("a page about hinges"), h = sha(bytes);
    blobs.put(h, bytes);
    const study = hub.life.px.makeSpace({ title: "Hinges", form: RESEARCH, reach: "home" });
    hub.life.px.make(study, "source", { title: "a page", blob: h, mime: "text/plain", size: bytes.length });

    const backup = new Backup(hub, blobs, backupFile(proveDb), { url, token: TOKEN2 });
    await expect(backup.prove()).rejects.toThrow(/off/);
    expect(backup.status().proved).toBeUndefined();
    await backup.turnOn();
    expect(backup.status().proved).toBeNull();
    expect(backup.due).toBe(true);

    const p = await backup.prove();
    expect(p).toMatchObject({ ok: true, spaces: 2, files: 1, opened: 1, wrong: [] });
    expect(p.events).toBe(hub.life.px.missing({}, { reaches: ["home", "shared"] }).length);
    expect(backup.status().proved).toEqual(p);
    expect(backup.due).toBe(false);
    // a hub started again reads the proof back; nothing of it went to the vault but what the backup sends anyway
    expect(new Backup(hub, blobs, backupFile(proveDb), { url, token: TOKEN2 }).status().proved).toEqual(p);

    // a step ticked since: the proof brings the vault up to now first, and still holds
    hub.completeStep(g.subitems[0].steps[1].id);
    expect(await backup.prove()).toMatchObject({ ok: true, wrong: [] });
    expect(backup.proofs()).toHaveLength(2);
    shut(hub);
  }, SLOW);

  it("is due again a week on, and tick() proves it then", async () => {
    const hub = new Store(proveDb, { now: () => t });
    const backup = new Backup(hub, blobsBeside(proveDb), backupFile(proveDb), { url, token: TOKEN2 });
    await backup.tick();
    expect(backup.proofs()).toHaveLength(2);                   // not due: nothing proved
    t += PROVE_EVERY_MS;
    expect(backup.due).toBe(true);
    await backup.tick();
    expect(backup.proofs()).toHaveLength(3);
    expect(backup.proofs()[0]).toMatchObject({ ok: true, at: new Date(t).toISOString() });
    shut(hub);
  }, SLOW);

  it("says so when a file at the vault will not open, and when the keyring will not", async () => {
    const hub = new Store(proveDb, { now: () => t });
    const backup = new Backup(hub, blobsBeside(proveDb), backupFile(proveDb), { url, token: TOKEN2 });
    const kept = JSON.parse(readFileSync(backupFile(proveDb)!, "utf8"));
    const study = hub.life.px.spaces().find((s) => s.title === "Hinges")!.id;
    const file = atVault(sealedName(fromBase64(kept.keys[study])!, hub.life.px.blobs([study])[0]));
    const good = readFileSync(file);
    writeFileSync(file, Buffer.concat([good.subarray(0, good.length - 1), Buffer.from([good[good.length - 1] ^ 1])]));
    expect(await backup.prove()).toMatchObject({ ok: false, files: 1, opened: 0, wrong: ["a file fetched back from the vault did not open"] });
    writeFileSync(file, good);
    expect((await backup.prove()).ok).toBe(true);

    const ring = atVault(keyringName(fromBase64(kept.wrapping)!, kept.generation));
    const r = readFileSync(ring);
    writeFileSync(ring, Buffer.from(r).fill(0, 20, 30));
    expect(await backup.prove()).toMatchObject({ ok: false, wrong: ["the keyring at the vault does not open"] });
    writeFileSync(ring, r);
    expect((await backup.prove()).ok).toBe(true);
    expect(backup.proofs()).toHaveLength(7);
    shut(hub);
  }, SLOW);

  it("C-693: tells TODAY when the last proof did not open everything, and when the hub has not reached the vault for a day", async () => {
    const hub = new Store(proveDb, { now: () => t });
    const backup = new Backup(hub, blobsBeside(proveDb), backupFile(proveDb), { url, token: TOKEN2 });
    expect((await backup.prove()).ok).toBe(true);
    expect(backup.notice()).toBeNull();
    // a proof that did not open: told, with what did not, until a proof opens again
    const kept = JSON.parse(readFileSync(backupFile(proveDb)!, "utf8"));
    const ring = atVault(keyringName(fromBase64(kept.wrapping)!, kept.generation)), r = readFileSync(ring);
    writeFileSync(ring, Buffer.from(r).fill(0, 20, 30));
    await backup.prove();
    expect(backup.notice()).toMatchObject({ kind: "proof", wrong: ["the keyring at the vault does not open"] });
    writeFileSync(ring, r);
    await backup.prove();
    expect(backup.notice()).toBeNull();
    // the vault out of reach: quiet for a day is told, from the last good exchange, kept across a restart
    const cut = new Backup(hub, blobsBeside(proveDb), backupFile(proveDb), { url, token: TOKEN2 },
                           (() => Promise.reject(new Error("fetch failed"))) as unknown as typeof fetch);
    const good = t;
    t += QUIET_MS - 60_000;
    await cut.run();
    expect(cut.notice()).toBeNull();                            // not a day yet
    t += 120_000;
    await cut.run();
    expect(cut.notice()).toEqual({ kind: "quiet", since: new Date(good).toISOString(), error: "fetch failed" });
    expect(JSON.stringify(cut.notice())).not.toContain(url);    // no address on TODAY
    // reached again: the notice goes by itself
    await backup.run();
    expect(backup.notice()).toBeNull();
    // and off, nothing is ever told
    expect(new Backup(new Store(":memory:"), blobsBeside(":memory:"), null, null).notice()).toBeNull();
    shut(hub);
  }, SLOW);

  it("keeps the last twelve proofs, newest first", async () => {
    const hub = new Store(proveDb, { now: () => t });
    const backup = new Backup(hub, blobsBeside(proveDb), backupFile(proveDb), { url, token: TOKEN2 });
    for (let i = 0; i < 6; i++) { t += 1000; await backup.prove(); }
    const all = backup.proofs();
    expect(all).toHaveLength(12);
    expect(all[0].at > all[11].at).toBe(true);
    shut(hub);
  }, SLOW);
});

// C-672: a new hub, everything back from THE VAULT with the recovery code, asked for on the site -- restored beside the
// database and taken as the server starts again, the database it replaces kept aside. Its own household at the scratch vault.
describe("C-672: a restore asked for on the site", () => {
  const TOKEN3 = "a-third-scratch-household";
  const fromDb = join(dir, "c672-old", "companion.sqlite"), newDb = join(dir, "c672-new", "companion.sqlite");
  const vault3 = () => ({ url, token: TOKEN3 });
  let code = "";

  beforeAll(async () => {
    const book = JSON.parse(readFileSync(join(vaultDir, "vault.json"), "utf8"));
    book.households.third = { token: tokenFor(TOKEN3), since: "2026-11-30T00:00:00Z" };
    writeFileSync(join(vaultDir, "vault.json"), JSON.stringify(book));
    mkdirSync(dirname(fromDb), { recursive: true });
    mkdirSync(dirname(newDb), { recursive: true });
    const old = new Store(fromDb);
    const g = old.addGoal("Paint the shed", plan("Sand it", "Prime it"));
    old.completeStep(g.subitems[0].steps[0].id);
    expect(freshHub(old)).toBe(false);
    code = await new Backup(old, blobsBeside(fromDb), backupFile(fromDb), vault3()).turnOn();
    shut(old);
  }, SLOW);

  it("is offered only on a hub that holds nothing of the household's yet", () => {
    const s = new Store(newDb);
    expect(freshHub(s)).toBe(true);                             // its own LIFE space, made as it started, and nothing in it
    expect(new Backup(s, blobsBeside(newDb), backupFile(newDb), vault3()).status()).toMatchObject({ on: false, fresh: true });
    shut(s);
  });

  it("restores beside the database, never over it, and drops a wrong code without a trace", async () => {
    await expect(restoreBeside({ database: newDb, vault: vault3(), code: recoveryCode() })).rejects.toThrow(/no keyring/);
    expect(existsSync(restoredDir(newDb))).toBe(false);
    const r = await restoreBeside({ database: newDb, vault: vault3(), code, carry: { host: "0.0.0.0" } });
    expect(r).toMatchObject({ spaces: 1, generation: 0, carry: { host: "0.0.0.0" } });
    expect(r.events).toBeGreaterThan(0);
    const s = new Store(newDb);                                 // the hub as it runs meanwhile: untouched
    expect(s.goals()).toEqual([]);
    expect(existsSync(backupFile(newDb)!)).toBe(false);
    shut(s);
  }, SLOW);

  it("takes the database's place as the server starts again, the old one kept aside, and the backup carries on", async () => {
    const old = new Store(fromDb), goals = old.goals();
    const t = takeRestored(newDb)!;
    expect(t).toMatchObject({ spaces: 1, carry: { host: "0.0.0.0" } });
    expect(existsSync(t.aside!)).toBe(true);
    expect(existsSync(restoredDir(newDb))).toBe(false);
    expect(takeRestored(newDb)).toBeNull();                     // once
    const s = new Store(newDb);
    expect(s.goals()).toEqual(goals);
    expect(freshHub(s)).toBe(false);
    const b = new Backup(s, blobsBeside(newDb), backupFile(newDb), null);
    expect(b.status()).toMatchObject({ on: true, vault: url });
    expect(await b.run()).toMatchObject({ unread: 0 });
    expect((await b.prove()).ok).toBe(true);
    shut(old, s);
  }, SLOW);

  it("is refused on the site without a vault, with a bad code or on a hub that holds anything; on a new hub it restores beside it and asks to start again", async () => {
    const { makeServer, lifecycle } = await import("../src/api.js");
    const { DEFAULTS } = await import("../src/shared/config.js");
    const db = join(dir, "c672-route", "companion.sqlite");
    mkdirSync(dirname(db), { recursive: true });
    const store = new Store(db);
    const server = makeServer({ ...DEFAULTS, database: db, savePath: null, watchSave: false }, store);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (p: string, b: unknown, h: Record<string, string> = {}) =>
      fetch(`${at}${p}`, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });
    let restarts = 0;
    const was = lifecycle.restart;
    lifecycle.restart = () => { restarts++; };
    try {
      expect(await (await fetch(`${at}/api/settings/backup`)).json()).toMatchObject({ on: false, fresh: true });
      expect((await post("/api/settings/backup/restore", { code })).status).toBe(409);                        // no vault yet
      expect((await post("/api/settings/backup/vault", { url, token: TOKEN3 })).status).toBe(200);
      expect((await post("/api/settings/backup/restore", { code: "not a code" })).status).toBe(400);
      expect((await post("/api/settings/backup/restore", { code: recoveryCode() })).status).toBe(409);        // not this household's
      expect((await post("/api/settings/backup/restore", { code }, { "x-companion-relay": "a guess" })).status).toBe(403);   // never through the relay
      expect(existsSync(restoredDir(db))).toBe(false);
      expect(restarts).toBe(0);
      const r = await post("/api/settings/backup/restore", { code: code.toLowerCase() });
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ restarting: true, restored: { spaces: 1 } });
      expect(restarts).toBe(1);
      expect(store.goals()).toEqual([]);                        // the running hub untouched until it starts again
    } finally {
      lifecycle.restart = was;
      server.close();
      shut(store);
    }
    expect(takeRestored(db)!.spaces).toBe(1);
    const back = new Store(db);
    expect(back.goals().map((g) => g.title)).toEqual(["Paint the shed"]);
    // and a hub that holds something of its own is never offered it
    const other = new Store(join(dir, "c672-old", "companion.sqlite"));
    expect(new Backup(other, blobsBeside(fromDb), backupFile(fromDb), vault3()).status().fresh).toBeUndefined();   // on: not asked
    expect(freshHub(other)).toBe(false);
    shut(back, other);
  }, 4 * SLOW);                                                 // a whole server, and three codes through scrypt

  it("drops a restore cut short, touching nothing", () => {
    const db = join(dir, "c672-cut", "companion.sqlite");
    mkdirSync(join(restoredDir(db)), { recursive: true });
    writeFileSync(join(restoredDir(db), "companion.sqlite"), "half");
    const s = new Store(db);
    s.addGoal("Still here", plan("Yes"));
    shut(s);
    expect(takeRestored(db)).toBeNull();
    expect(existsSync(restoredDir(db))).toBe(false);
    expect(new Store(db).goals().map((g) => g.title)).toEqual(["Still here"]);
  });
});

