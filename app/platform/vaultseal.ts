// C-477: THE VAULT's seal on the phone -- ChaCha20-Poly1305 in pure JS (@noble/ciphers), the construction the hub seals
// with in Node's crypto (server/src/sealing.ts): a 12-byte nonce and the 16-byte tag after the ciphertext, so either side
// opens what the other sealed (server/test/phone_vault.test.ts proves it both ways). Nothing from Expo here, so the
// server's tests can run it; the random a seal needs is brought by the caller (vault.ts: expo-crypto's).
import { chacha20poly1305 } from "@noble/ciphers/chacha";
import { fromBase64, local, syncSealed, type Cipher, type Praxis, type Random, type Reach } from "@daemons/praxis";
import { hubPeer } from "../../server/src/shared/praxissync";

export const phoneChacha: Cipher = {
  nonceBytes: 12,
  seal: (key, nonce, plain, ad) => chacha20poly1305(key, nonce, ad).encrypt(plain),
  open: (key, nonce, sealed, ad) => { try { return chacha20poly1305(key, nonce, ad).decrypt(sealed); } catch { return null; } },
};

/** what the hub gives a paired phone (GET /api/backup/keys, backup.ts forPhone): the vault, the household's token there,
 *  each space's key and their generation */
export interface VaultKeys { vault: string; token: string; generation: number; keys: Record<string, string> }
/** the reaches the vault keeps, as the hub's backup does (BACKED): THIS PHONE never leaves the phone */
export const SEALED_REACHES: readonly Reach[] = ["home", "shared"];

/** the phone's copy and the vault, exchanged sealed: what the copy made away from home sent, what the hub sent the vault
 *  taken back -- only the spaces it holds keys of, events only (no blob is fetched to the phone) */
export async function exchangeWithVault(px: Praxis, k: VaultKeys, random: Random, f: typeof fetch = fetch) {
  const keys = new Map(Object.entries(k.keys).flatMap(([s, b]) => { const key = fromBase64(b); return key ? [[s, key] as const] : []; }));
  const r = await syncSealed(local(px), hubPeer(k.vault, k.token, f), { keys, cipher: phoneChacha, random },
                             { reaches: SEALED_REACHES, blobs: false });
  return { sent: r.toB, taken: r.toA, unread: r.unread };
}
