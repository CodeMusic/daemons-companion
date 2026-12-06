// C-697 (THE EARS): an Omi pendant's notifications made whole packets, kept as a capture, and made audio the hub reads --
// Opus through a real libopus encoder and back through ffmpeg; and one meeting when two devices heard the same stretch.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { CODEC, Reassembler, captureOf, mediaOfCapture, oggOpus, opusSamples48k, pcmOfMulaw, readCapture } from "../src/shared/omi.js";
import { endMeeting, markSame, meetingOf, overlapOf, startMeeting } from "../src/lifemanagement/meetings.js";
import { Store } from "../src/shared/db.js";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { CAN_CONVERT } from "../src/machine/voice.js";

const note = (n: number, i: number, body: number[]) => new Uint8Array([n & 0xff, n >> 8, i, ...body]);

describe("the pendant's notifications", () => {
  it("makes packets whole: index 0 begins one, the next index of its number continues it, a stray is dropped", () => {
    const r = new Reassembler();
    r.push(note(65535, 0, [1, 2]));
    r.push(note(65535, 1, [3]));                      // continues 65535
    r.push(note(0, 0, [4]));                          // wrapped
    r.push(note(0, 2, [9]));                          // index 1 was lost: dropped
    r.push(note(1, 1, [9]));                          // a continuation of nothing: dropped
    r.push(note(2, 0, []));                           // a header alone: nothing
    expect(r.frames.map((f) => [...f])).toEqual([[1, 2, 3], [4]]);
    expect(r.lost).toBe(2);
  });
  it("keeps a capture and reads it back, a torn last frame let go", () => {
    const cap = captureOf(CODEC.OPUS_16K, [new Uint8Array([1, 2, 3]), new Uint8Array(0), new Uint8Array([4])]);
    const back = readCapture(cap)!;
    expect(back.codec).toBe(20);
    expect(back.frames.map((f) => [...f])).toEqual([[1, 2, 3], [4]]);
    expect(readCapture(cap.subarray(0, cap.length - 1))!.frames).toHaveLength(1);
    expect(readCapture(new Uint8Array([1, 2, 3, 4, 5, 6]))).toBeNull();
  });
  it("reads an Opus packet's length from its first byte", () => {
    expect(opusSamples48k(new Uint8Array([(16 + 2) << 3]))).toBe(480);       // CELT 10 ms
    expect(opusSamples48k(new Uint8Array([(16 + 3) << 3 | 1]))).toBe(1920);  // CELT 20 ms, two frames
    expect(opusSamples48k(new Uint8Array([(1 << 3) | 3, 3]))).toBe(2880);    // SILK 20 ms, three frames
    expect(opusSamples48k(new Uint8Array([]))).toBe(0);
  });
  it("decodes mu-law the G.711 way", () => {
    const pcm = pcmOfMulaw(new Uint8Array([0xff, 0x7f, 0x00, 0x80]));
    const v = (i: number) => (pcm[i * 2] | (pcm[i * 2 + 1] << 8)) << 16 >> 16;
    expect([v(0), v(1), v(2), v(3)]).toEqual([0, 0, -32124, 32124]);
  });
  it("makes PCM a WAV at its own rate", () => {
    const m = mediaOfCapture(captureOf(CODEC.PCM16_8K, [new Uint8Array(1600), new Uint8Array(1600)]))!;
    expect(m.ext).toBe("wav");
    expect(m.seconds).toBeCloseTo(0.2);
    expect(Buffer.from(m.data).readUInt32LE(24)).toBe(8000);
  });
});

// Ogg pages back into packets, the stream's own two headers dropped
function oggPackets(b: Buffer): Uint8Array[] {
  const out: Uint8Array[] = []; let at = 0, cur: number[] = [];
  while (at + 27 <= b.length && b.toString("latin1", at, at + 4) === "OggS") {
    const n = b[at + 26], lacing = [...b.subarray(at + 27, at + 27 + n)];
    let p = at + 27 + n;
    for (const l of lacing) { cur.push(...b.subarray(p, p + l)); p += l; if (l < 255) { out.push(Uint8Array.from(cur)); cur = []; } }
    at = p;
  }
  return out.slice(2);
}
const hasLibopus = (() => { try { return execFileSync("ffmpeg", ["-hide_banner", "-encoders"]).toString().includes("libopus"); } catch { return false; } })();

describe.skipIf(!hasLibopus)("Opus, as the pendant sends it", () => {
  // 20 is the DevKit's codec, 21 the Omi CV1's (20 ms frames, "opus_fs320"): both are Ogg Opus to the hub
  it.each([[10, CODEC.OPUS_16K], [20, CODEC.OPUS_16K], [20, CODEC.OPUS_FS320]])("comes back from %i ms packets (codec %i) as the same length of audio", (ms, codec) => {
    const dir = mkdtempSync(join(tmpdir(), "omi-"));
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=16000:duration=3",
                            "-ac", "1", "-c:a", "libopus", "-b:a", "24k", "-frame_duration", String(ms), join(dir, "a.ogg")]);
    const packets = oggPackets(readFileSync(join(dir, "a.ogg")));
    expect(packets.length).toBeGreaterThan(100);
    // as notifications, each packet split in two to stand for a small MTU, then made whole again
    const r = new Reassembler();
    packets.forEach((p, n) => { const h = Math.ceil(p.length / 2); r.push(note(n, 0, [...p.subarray(0, h)])); if (p.length > h) r.push(note(n, 1, [...p.subarray(h)])); });
    const media = mediaOfCapture(captureOf(codec, r.frames))!;
    expect(media.ext).toBe("ogg");
    expect(media.seconds).toBeCloseTo(3, 1);
    writeFileSync(join(dir, "b.ogg"), media.data);
    const pcm = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", join(dir, "b.ogg"), "-f", "s16le", "-ac", "1", "-ar", "16000", "pipe:1"]);
    expect(pcm.length / 32000).toBeCloseTo(3, 1);
    let loud = 0; for (let i = 0; i < pcm.length; i += 2) loud = Math.max(loud, Math.abs(pcm.readInt16LE(i)));
    expect(loud).toBeGreaterThan(3000);                                   // the tone, not silence
  });
  it("writes nothing for packets it cannot read", () => {
    expect(mediaOfCapture(captureOf(CODEC.OPUS_16K, [new Uint8Array(0)]))).toBeNull();
    expect(oggOpus([]).samples48k).toBe(0);
  });
});

describe("one meeting when two devices heard the same stretch", () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 1, h, m));
  it("measures the overlap against the shorter", () => {
    const span = (a: Date, b: Date) => ({ startedAt: a.toISOString(), endedAt: b.toISOString() });
    expect(overlapOf(span(at(10), at(11)), span(at(10, 10), at(10, 40)))).toBe(1);
    expect(overlapOf(span(at(10), at(11)), span(at(10, 45), at(11, 45)))).toBe(0.25);
    expect(overlapOf(span(at(10), at(11)), { startedAt: at(10).toISOString(), endedAt: null })).toBe(0);
  });
  it("marks the later one the same as the first, and leaves a different hour alone", () => {
    const store = new Store(":memory:");
    const watch = startMeeting(store, "t-watch-ultra-f351d4", "SPARKY", at(10));
    endMeeting(store, watch.id, 1, at(11));
    const omi = startMeeting(store, "phone", "SPARKY", at(10, 2), "omi");
    endMeeting(store, omi.id, 1, at(10, 58));
    expect(markSame(store, omi.id)!.sameAs).toBe(watch.id);
    expect(meetingOf(store, watch.id)!.sameAs).toBeUndefined();
    const later = startMeeting(store, "phone", "SPARKY", at(14), "phone");
    endMeeting(store, later.id, 1, at(15));
    expect(markSame(store, later.id)!.sameAs).toBeUndefined();
  });
  it("marks the one begun later even when it arrived first", () => {
    const store = new Store(":memory:");
    const omi = startMeeting(store, "phone", "SPARKY", at(9, 5), "omi");
    endMeeting(store, omi.id, 1, at(10));
    const watch = startMeeting(store, "t-watch-ultra-f351d4", "SPARKY", at(9));
    endMeeting(store, watch.id, 1, at(10));
    markSame(store, watch.id);
    expect(meetingOf(store, omi.id)!.sameAs).toBe(watch.id);
    expect(meetingOf(store, watch.id)!.sameAs).toBeUndefined();
  });
  it("moves what was folded under one that turns out to be second", () => {
    const store = new Store(":memory:");
    const phone = startMeeting(store, "phone", "SPARKY", at(9, 10), "phone");
    endMeeting(store, phone.id, 1, at(10));
    const omi = startMeeting(store, "phone", "SPARKY", at(9, 12), "omi");
    endMeeting(store, omi.id, 1, at(10));
    expect(markSame(store, omi.id)!.sameAs).toBe(phone.id);
    const watch = startMeeting(store, "t-watch-ultra-f351d4", "SPARKY", at(9));
    endMeeting(store, watch.id, 1, at(10));
    markSame(store, watch.id);
    expect([phone, omi, watch].map((m) => meetingOf(store, m.id)!.sameAs)).toEqual([watch.id, watch.id, undefined]);
  });
});

let server: Server, base = "";
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "omiimport-"));
  server = makeServer({ ...DEFAULTS, database: join(dir, "c.db"), savePath: null } as any);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());

describe.skipIf(!CAN_CONVERT)("POST /api/meeting/import?from=omi", () => {
  it("takes a pendant's capture down the same road", async () => {
    const frames = Array.from({ length: 100 * 40 }, () => new Uint8Array(160));   // forty seconds of 8 kHz PCM
    const r = await fetch(`${base}/api/meeting/import?from=omi&at=${Date.parse("2026-11-30T10:00:00Z")}`,
      { method: "POST", body: new Uint8Array(captureOf(CODEC.PCM16_8K, frames)) });
    expect(r.status).toBe(200);
    const { id } = await r.json();
    let m: any;
    for (let i = 0; i < 50 && m?.state !== "failed"; i++) {
      m = (await (await fetch(`${base}/api/meeting/list`)).json()).meetings.find((x: any) => x.id === id);
      await new Promise((ok) => setTimeout(ok, 100));
    }
    expect(m).toMatchObject({ from: "omi", startedAt: "2026-11-30T10:00:00.000Z" });
    expect(m.parts).toHaveLength(2);
  });
  it("says so when a capture holds nothing it can read", async () => {
    const cap = captureOf(CODEC.PCM16_16K, Array.from({ length: 40 }, () => new Uint8Array(320)));
    cap[5] = 99;                                                          // a codec the pendant never sends
    const r = await fetch(`${base}/api/meeting/import?from=omi`, { method: "POST", body: new Uint8Array(cap) });
    expect(r.status).toBe(422);
  });
});
