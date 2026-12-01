// C-477: THE VAULT on the phone (docs/PROJECTS.md 5). Paired, the phone takes the household's keys from its hub (GET
// /api/backup/keys, at home or on the tailnet, once the backup is on) and keeps them sealed in its documents (vault.json)
// under a key of its own in the keychain, never in the clear. Then, when the hub cannot be reached, its own copy (C-666,
// local.ts) exchanges with the vault itself (vaultseal.ts): what it ticked away is sent sealed, and what the hub sent the
// vault is taken back -- so the copy keeps in step away from home, and the hub, at its next minute with the vault, gives
// the daemon its share. THIS PHONE spaces never go (only HOME and SHARED have keys). A seal needs a strong random:
// expo-crypto's, a native module -- a build without it keeps the copy, but never seals.
import * as SecureStore from "expo-secure-store";
import { File, Paths } from "expo-file-system";
import { fromBase64, newKey, toBase64, type Praxis, type Random } from "@daemons/praxis";
import { exchangeWithVault, phoneChacha, type VaultKeys } from "./vaultseal";

const random: Random | null = (() => {
  try { const c = require("expo-crypto"); return (b: Uint8Array) => { c.getRandomValues(b); }; } catch { return null; }
})();
const KEEP = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const OWN = "vault-keys-key", file = () => new File(Paths.document, "vault.json");
const AD = new TextEncoder().encode("daemons-vault-keys-1");
/** how often the keys are asked for again at home: a new space gets its key at the hub, the next generation */
export const KEYS_EVERY_MS = 60 * 60_000;

let kept: (VaultKeys & { at: number }) | null | undefined;   // undefined: not read yet
let takenAt = 0;

async function ownKey(make: boolean): Promise<Uint8Array | null> {
  const was = await SecureStore.getItemAsync(OWN, KEEP);
  if (was) return fromBase64(was);
  if (!make || !random) return null;
  const k = newKey(random);
  await SecureStore.setItemAsync(OWN, toBase64(k), KEEP);
  return k;
}
async function read(): Promise<(VaultKeys & { at: number }) | null> {
  if (kept !== undefined) return kept;
  try {
    const f = file();
    if (!f.exists) return (kept = null);
    const { nonce, sealed } = JSON.parse(await f.text()), key = await ownKey(false);
    const plain = key && phoneChacha.open(key, fromBase64(nonce)!, fromBase64(sealed)!, AD);
    return (kept = plain ? JSON.parse(new TextDecoder().decode(plain)) : null);
  } catch { return (kept = null); }
}
async function write(k: (VaultKeys & { at: number }) | null) {
  const f = file();
  if (!k) { if (f.exists) f.delete(); kept = null; return; }
  const key = await ownKey(true);
  if (!key || !random) return;
  const nonce = new Uint8Array(phoneChacha.nonceBytes);
  random(nonce);
  const sealed = phoneChacha.seal(key, nonce, new TextEncoder().encode(JSON.stringify(k)), AD);
  if (!f.exists) f.create();
  f.write(JSON.stringify({ nonce: toBase64(nonce), sealed: toBase64(sealed) }));
  kept = k;
}

/** at home: the household's keys from the hub, at most once an hour -- or forgotten, when its backup is off */
export async function takeKeys(base: string, token: string, f: typeof fetch = fetch): Promise<boolean> {
  if (!random || Date.now() - takenAt < KEYS_EVERY_MS) return !!(await read());
  const r = await f(`${base.replace(/\/+$/, "")}/api/backup/keys`, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) return !!(await read());                  // a hub older than this answers 404: keep what was kept
  const j = await r.json() as ({ on: false } | ({ on: true } & VaultKeys));
  takenAt = Date.now();
  if (!j.on) { await write(null); return false; }
  const was = await read();
  if (!was || was.generation !== j.generation || was.vault !== j.vault || was.token !== j.token)
    await write({ vault: j.vault, token: j.token, generation: j.generation, keys: j.keys, at: Date.now() });
  return true;
}

/** away from the hub: the copy and the vault, exchanged sealed -- or null with no keys, or no strong random */
export async function exchangeAway(px: Praxis, f: typeof fetch = fetch) {
  const k = await read();
  return k && random ? exchangeWithVault(px, k, random, f) : null;
}

/** paired again: the household's keys go with the copy (local.ts dropCopy) */
export async function forgetKeys() {
  await write(null).catch(() => {});
  await SecureStore.deleteItemAsync(OWN, KEEP).catch(() => {});
  takenAt = 0;
}
