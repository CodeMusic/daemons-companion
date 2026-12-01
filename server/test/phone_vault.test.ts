// C-477: THE VAULT on the phone. The phone's pure-JS seal (app/platform/vaultseal.ts, @noble/ciphers) opens what the hub's
// Node one sealed and the other way; the hub gives a paired phone the household's keys (GET /api/backup/keys); and a
// paired phone's copy (C-666), away from home, exchanges with the vault itself -- what it ticked reaches the hub from
// there, the daemon is given its share once, and the vault's disk holds no word of it. Scratch databases only.
import { randomBytes, randomFillSync } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { local, Praxis, type Cipher } from "@daemons/praxis";
import { Backup, backupFile } from "../src/backup.js";
import { makeServer } from "../src/api.js";
import { blobsBeside } from "../src/shared/blobstore.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Store as StoreOn, type Db } from "../src/shared/store.js";
import { keepInStep } from "../src/shared/praxissync.js";
import { chacha } from "../src/sealing.js";
import { makeVault, tokenFor } from "../src/vault.js";

// the phone's file, run here as the phone runs it -- where the app's packages are installed (this Mac), else skipped
const NOBLE = fileURLToPath(new URL("../../app/node_modules/@noble/ciphers/chacha.js", import.meta.url));
const SEAL = new URL("../../app/platform/vaultseal.ts", import.meta.url).href;
type Seal = { phoneChacha: Cipher; exchangeWithVault: (px: Praxis, k: unknown, random: (b: Uint8Array) => void) => Promise<{ sent: number; taken: number; unread: number }> };
let phone: Seal | null = null;

const dir = mkdtempSync(join(tmpdir(), "c477-"));
const vaultDir = join(dir, "vault");
const TOKEN = "a-scratch-household-token";
const vault = makeVault(vaultDir);
writeFileSync(join(vaultDir, "vault.json"), JSON.stringify({ households: { scratch: { token: tokenFor(TOKEN), since: "2026-11-30T00:00:00Z" } } }));
let url = "";
beforeAll(async () => {
  if (existsSync(NOBLE)) phone = await import(/* @vite-ignore */ SEAL) as Seal;
  await new Promise<void>((r) => vault.listen(0, "127.0.0.1", () => r()));
  url = `http://127.0.0.1:${(vault.address() as AddressInfo).port}`;
});
afterAll(() => vault.close());

const SLOW = 30_000;   // turning a backup on runs scrypt (N = 2^15)
const plan = (...steps: string[]) => ({ subitems: [{ title: "", steps }] });
const everything = (d: string): string => readdirSync(d, { withFileTypes: true })
  .map((e) => (e.isDirectory() ? everything(join(d, e.name)) : readFileSync(join(d, e.name)).toString("latin1"))).join("\n");
const random = (b: Uint8Array) => { randomFillSync(b); };

describe.skipIf(!existsSync(NOBLE))("C-477: the phone's seal", () => {
  it("opens what Node's sealed and Node opens what it sealed; a touched box or other words beside it open to nothing", () => {
    const p = phone!.phoneChacha;
    expect(p.nonceBytes).toBe(chacha.nonceBytes);
    for (let i = 0; i < 20; i++) {
      const key = new Uint8Array(randomBytes(32)), nonce = new Uint8Array(randomBytes(12)), ad = new Uint8Array(randomBytes(i));
      const plain = new Uint8Array(randomBytes(i * 37));
      expect(Buffer.from(chacha.open(key, nonce, p.seal(key, nonce, plain, ad), ad)!)).toEqual(Buffer.from(plain));
      expect(Buffer.from(p.open(key, nonce, chacha.seal(key, nonce, plain, ad), ad)!)).toEqual(Buffer.from(plain));
      expect(Buffer.from(p.seal(key, nonce, plain, ad))).toEqual(Buffer.from(chacha.seal(key, nonce, plain, ad)));   // the same bytes
      const box = chacha.seal(key, nonce, plain, ad);
      box[box.length - 1] ^= 1;
      expect(p.open(key, nonce, box, ad)).toBeNull();
      expect(p.open(key, nonce, chacha.seal(key, nonce, plain, ad), new Uint8Array([...ad, 7]))).toBeNull();
    }
  });
});

describe.skipIf(!existsSync(NOBLE))("C-477: a paired phone's copy and THE VAULT", () => {
  it("away from home, sends what it ticked to the vault, and the hub takes it from there and gives the daemon its share once", async () => {
    const db = join(dir, "hub.db"), hub = new Store(db);
    const backup = new Backup(hub, blobsBeside(db), backupFile(db), { url, token: TOKEN });
    expect(backup.forPhone()).toEqual({ on: false });
    const g = hub.addGoal("Plant the garlic", plan("Buy the bulbs", "Dig the bed"));
    await backup.turnOn();
    const keys = backup.forPhone();
    expect(keys).toMatchObject({ on: true, vault: url, token: TOKEN });
    expect(Object.keys((keys as { keys: object }).keys)).toContain(hub.life.life);

    // the phone's copy, made at home
    const pdb = new DatabaseSync(":memory:") as unknown as Db;
    await keepInStep(new Praxis(pdb), local(hub.life.px));
    const copy = new StoreOn(pdb);
    const [s1, s2] = copy.goal(g.id)!.subitems[0].steps;

    // away: a step ticked on the copy, and the copy and the vault exchanged sealed
    copy.completeStep(s1.id);
    const arrived: unknown[] = [];
    backup.arrived = (f) => arrived.push(...f);
    expect((await phone!.exchangeWithVault(copy.life.px, keys, random)).sent).toBeGreaterThan(0);
    expect(everything(vaultDir)).not.toMatch(/garlic|bulbs|Dig the bed/);   // the vault holds no word of it

    // the hub's minute with the vault: it takes the tick, and the daemon is given its share, once
    await backup.run();
    expect(hub.goal(g.id)!.subitems[0].steps[0].done).toBe(true);
    expect(arrived).toEqual([{ kind: "step", number: s1.id }]);
    await backup.run();
    expect(arrived).toHaveLength(1);

    // and the other way: what the hub did reaches the copy through the vault, still away
    hub.completeStep(s2.id);
    await backup.run();
    expect((await phone!.exchangeWithVault(copy.life.px, keys, random)).taken).toBeGreaterThan(0);
    expect(copy.goal(g.id)!.subitems[0].steps.map((s) => s.done)).toEqual([true, true]);
    expect(arrived).toHaveLength(1);                                   // the hub's own finish is not an arrival
  }, SLOW);
});

describe("C-477: GET /api/backup/keys", () => {
  const hub = new Store(":memory:");
  const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null }, hub);
  let base = "";
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("answers this machine or a paired phone -- off while the backup is -- and never through the relay", async () => {
    expect(await (await fetch(`${base}/api/backup/keys`)).json()).toEqual({ on: false });
    expect((await fetch(`${base}/api/backup/keys`, { method: "POST" })).status).toBe(405);
    expect((await fetch(`${base}/api/backup/keys`, { headers: { "x-companion-relay": "a guess" } })).status).toBe(403);
  });
});
