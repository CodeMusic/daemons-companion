// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-697 (the user, 2026-11-28: "wheither it is an existing daemon device, your phone, an omni ai buildboard or the
// official one, I'd like to integrate into the DAEMONS network"): THE EARS -- an Omi pendant (Based Hardware's open
// wearable, MIT) heard over Bluetooth, its meeting sent to the hub like the phone's own recording. This is the wire
// protocol only, never a radio: the phone's transport is app/platform/omi.ts, and the hub turns a capture into audio
// ffmpeg reads (api.ts, POST /api/meeting/import?from=omi). Read from Omi's own docs (docs.omi.me, Protocol) and source
// (app/lib/services/devices/models.dart, omi/firmware/omi/src/lib/core/transport.c), 2026-12-01.
//
// The pendant notifies its microphone on one characteristic: each notification is a 3-byte header -- the packet number
// (16 bits, little-endian, wrapping) and its index within the packet -- then the audio. A packet too big for the link's
// MTU goes as several notifications under one number, index 0, 1, 2...; with a large MTU each packet is one. Its codec
// is read once from a second characteristic: Opus at 16 kHz since its firmware 1.0.3 (each packet one Opus packet) --
// 20 on the DevKit (10 ms frames), 21 on the Omi you buy, its CV1 (20 ms frames, "opus_fs320"; Omi's sdks/device/
// PROTOCOL.md, read 2026-12-06) -- or PCM / mu-law on older firmware. Nothing here assumes how long an Opus packet is: its own first byte says (RFC 6716).

export const NAME = "Omi";
export const AUDIO_SERVICE = "19b10000-e8f2-537e-4f6c-d104768a1214";
export const AUDIO_DATA = "19b10001-e8f2-537e-4f6c-d104768a1214";    // notify: the microphone
export const AUDIO_CODEC = "19b10002-e8f2-537e-4f6c-d104768a1214";   // read: one byte, a CODEC below
export const BATTERY_SERVICE = "0000180f-0000-1000-8000-00805f9b34fb";
export const BATTERY_LEVEL = "00002a19-0000-1000-8000-00805f9b34fb";
// the CV1's settings service: a capture mute kept across disconnects (0 hearing, 1 muted), undone by a double-tap on the
// pendant or by Omi's own app; read only, so this never changes what the wearer chose
export const SETTINGS_SERVICE = "19b10010-e8f2-537e-4f6c-d104768a1214";
export const CAPTURE_MUTE = "19b10015-e8f2-537e-4f6c-d104768a1214";

export const CODEC = { PCM16_16K: 0, PCM16_8K: 1, MULAW_16K: 10, MULAW_8K: 11, OPUS_16K: 20, OPUS_FS320: 21 } as const;
export type Codec = (typeof CODEC)[keyof typeof CODEC];
export const isCodec = (n: number): n is Codec => (Object.values(CODEC) as number[]).includes(n);
export const isOpus = (c: Codec) => c === CODEC.OPUS_16K || c === CODEC.OPUS_FS320;
export const rateOf = (c: Codec) => (c === CODEC.PCM16_8K || c === CODEC.MULAW_8K ? 8000 : 16000);

/** Notifications in, whole packets out: a notification at index 0 begins a packet; a later index of the same number
 *  continues it. A continuation whose start was lost is dropped, so a frame is never half another's. */
export class Reassembler {
  readonly frames: Uint8Array[] = [];
  private at: { n: number; i: number } | null = null;
  lost = 0;                                                     // notifications dropped as continuations of nothing
  push(note: Uint8Array) {
    if (note.length <= 3) return;
    const n = note[0] | (note[1] << 8), i = note[2], body = note.subarray(3);
    if (i === 0) { this.frames.push(Uint8Array.from(body)); this.at = { n, i }; return; }
    if (this.at && this.at.n === n && this.at.i === i - 1) {
      const last = this.frames[this.frames.length - 1], joined = new Uint8Array(last.length + body.length);
      joined.set(last); joined.set(body, last.length);
      this.frames[this.frames.length - 1] = joined; this.at = { n, i };
      return;
    }
    this.lost++; this.at = null;
  }
}

// ---- a capture: what the phone sends -- "OMIC", a version, the codec, then each frame as a 16-bit length and itself --
const MAGIC = [0x4f, 0x4d, 0x49, 0x43];                         // "OMIC"
export function captureOf(codec: Codec, frames: Uint8Array[]): Uint8Array {
  const kept = frames.filter((f) => f.length > 0 && f.length < 65536);
  const out = new Uint8Array(6 + kept.reduce((s, f) => s + 2 + f.length, 0));
  out.set(MAGIC); out[4] = 1; out[5] = codec;
  let at = 6;
  for (const f of kept) { out[at] = f.length & 0xff; out[at + 1] = f.length >> 8; out.set(f, at + 2); at += 2 + f.length; }
  return out;
}
export const isCapture = (b: Uint8Array) => b.length >= 6 && MAGIC.every((x, i) => b[i] === x);
export function readCapture(b: Uint8Array): { codec: Codec; frames: Uint8Array[] } | null {
  if (!isCapture(b) || b[4] !== 1 || !isCodec(b[5])) return null;
  const frames: Uint8Array[] = [];
  for (let at = 6; at + 2 <= b.length;) {
    const len = b[at] | (b[at + 1] << 8);
    if (at + 2 + len > b.length) break;                          // a torn last frame (the link dropped mid-write)
    frames.push(b.subarray(at + 2, at + 2 + len)); at += 2 + len;
  }
  return { codec: b[5] as Codec, frames };
}

/** A capture as a file ffmpeg reads: a WAV for PCM and mu-law, an Ogg Opus stream for Opus. null when it is not one. */
export function mediaOfCapture(b: Uint8Array): { data: Uint8Array; ext: "wav" | "ogg"; seconds: number } | null {
  const c = readCapture(b);
  if (!c || !c.frames.length) return null;
  if (isOpus(c.codec)) {                                        // either frame length: each packet's TOC byte says how long it is
    const ogg = oggOpus(c.frames);
    if (!ogg.samples48k) return null;
    return { data: ogg.data, ext: "ogg", seconds: ogg.samples48k / 48000 };
  }
  const rate = rateOf(c.codec);
  const pcm = c.codec === CODEC.MULAW_16K || c.codec === CODEC.MULAW_8K ? pcmOfMulaw(concat(c.frames)) : concat(c.frames);
  return { data: wavFile(pcm, rate), ext: "wav", seconds: pcm.length / 2 / rate };
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
const ascii = (s: string) => Array.from(s, (ch) => ch.charCodeAt(0));

/** G.711 mu-law bytes as 16-bit little-endian PCM. */
export function pcmOfMulaw(mu: Uint8Array): Uint8Array {
  const out = new Uint8Array(mu.length * 2);
  for (let i = 0; i < mu.length; i++) {
    const u = ~mu[i] & 0xff, t = (((u & 0x0f) << 3) + 0x84) << ((u & 0x70) >> 4);
    const v = u & 0x80 ? 0x84 - t : t - 0x84;
    out[i * 2] = v & 0xff; out[i * 2 + 1] = (v >> 8) & 0xff;
  }
  return out;
}
/** 16-bit mono PCM as a WAV file. */
export function wavFile(pcm: Uint8Array, rate: number): Uint8Array {
  const head = [...ascii("RIFF"), ...u32(36 + pcm.length), ...ascii("WAVE"), ...ascii("fmt "), ...u32(16), ...u16(1), ...u16(1),
                ...u32(rate), ...u32(rate * 2), ...u16(2), ...u16(16), ...ascii("data"), ...u32(pcm.length)];
  const out = new Uint8Array(44 + pcm.length);
  out.set(head); out.set(pcm, 44);
  return out;
}

/** How many 48 kHz samples one Opus packet holds, read from its TOC byte (RFC 6716 3.1); 0 when it is malformed. */
export function opusSamples48k(p: Uint8Array): number {
  if (!p.length) return 0;
  const config = p[0] >> 3, code = p[0] & 3;
  const ms10 = config < 12 ? [100, 200, 400, 600][config % 4] : config < 16 ? [100, 200][config % 2] : [25, 50, 100, 200][config % 4];
  const count = code === 0 ? 1 : code < 3 ? 2 : p.length > 1 ? p[1] & 0x3f : 0;
  return (ms10 * 48 / 10) * count;                              // tenths of a millisecond, at 48 samples a millisecond
}

// ---- Ogg Opus (RFC 7845): OpusHead, OpusTags, then the packets, at most 255 to a page -------------------------------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; t[i] = r >>> 0; }
  return t;
})();
const crcOf = (b: Uint8Array) => { let c = 0; for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 0xff]) >>> 0; return c; };
function page(packets: Uint8Array[], granule: number, serial: number, seq: number, flags: number): Uint8Array {
  const lacing: number[] = [];
  for (const p of packets) { let n = p.length; while (n >= 255) { lacing.push(255); n -= 255; } lacing.push(n); }
  const body = concat(packets), head = new Uint8Array(27 + lacing.length);
  head.set([...ascii("OggS"), 0, flags]);
  const g = Math.max(0, granule);                               // 64-bit, little-endian; meetings never pass 2^53
  for (let i = 0; i < 8; i++) head[6 + i] = Math.floor(g / 2 ** (8 * i)) & 0xff;
  head.set(u32(serial), 14); head.set(u32(seq), 18);
  head[26] = lacing.length; head.set(lacing, 27);
  const out = concat([head, body]);
  out.set(u32(crcOf(out)), 22);
  return out;
}
export function oggOpus(frames: Uint8Array[], serial = 0x0da1e5): { data: Uint8Array; samples48k: number } {
  const opusHead = new Uint8Array([...ascii("OpusHead"), 1, 1, ...u16(0), ...u32(16000), ...u16(0), 0]);
  const tags = new Uint8Array([...ascii("OpusTags"), ...u32(7), ...ascii("DAEMONS"), ...u32(0)]);
  const good = frames.filter((f) => opusSamples48k(f) > 0);
  const pages = [page([opusHead], 0, serial, 0, 0x02), page([tags], 0, serial, 1, good.length ? 0 : 0x04)];
  let granule = 0, seq = 2, held: Uint8Array[] = [], segs = 0;
  good.forEach((f, i) => {
    const need = Math.floor(f.length / 255) + 1;
    if (held.length && segs + need > 255) { pages.push(page(held, granule, serial, seq++, 0)); held = []; segs = 0; }
    held.push(f); segs += need; granule += opusSamples48k(f);
    if (i === good.length - 1) pages.push(page(held, granule, serial, seq++, 0x04));
  });
  return { data: concat(pages), samples48k: granule };
}
