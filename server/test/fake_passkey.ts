// A passkey on a phone, made in a test (as hoardsite.test.ts and accounts.test.ts make one): P-256, attestation "none"
import { createHash, generateKeyPairSync, sign } from "node:crypto";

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
export function fakePasskey(rp: string, origin: string) {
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
