// BRAIN: none -- media for the Hermes plugin (C-749): the hub's only (it runs ffmpeg and reads files).
// What a daemon sends in a text: its sprite at x4, its voice as an m4a, and its own song rendered as the phone plays it.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { decodeIndexedPng } from "../art.js";
import { crc32 } from "../paint.js";
import { songOf } from "../damagotchi/ownsong.js";
import { mixWav, songVoicings, wavPcm, type Instrument } from "../shared/songmix.js";
import type { How } from "../psyche/songstyle.js";   // T-831

/** The hub's ffmpeg: THE MESH's, with its files named @in:<name> / @out:<name>. */
export type Ffmpeg = (args: string[], inputs: Record<string, string>, outputs: Record<string, string>, o: { title: string; expectMs?: number }) => Promise<void>;

/** A WAV's bytes as an AAC m4a, or null when ffmpeg could not (the route then answers the WAV). */
export async function encodeM4a(wav: Uint8Array, ffmpeg: Ffmpeg): Promise<Uint8Array | null> {
  const dir = mkdtempSync(join(tmpdir(), "hermes-m4a-"));
  try {
    const from = join(dir, "in.wav"), to = join(dir, "out.m4a");
    writeFileSync(from, wav);
    await ffmpeg(["-i", "@in:wav", "-vn", "-c:a", "aac", "-b:a", "64k", "-f", "mp4", "@out:m4a"], { wav: from }, { m4a: to },
                 { title: "a daemon's voice for Hermes", expectMs: 15_000 });
    const out = readFileSync(to);
    return out.length ? new Uint8Array(out) : null;
  } catch { return null; }
  finally { rmSync(dir, { recursive: true, force: true }); }
}

/** A voice's audio as Hermes gets it: an m4a, else (the encode failed) the WAV itself; null for anything else, so the mime is always one of the two. */
export async function speechAnswer(raw: Uint8Array, ffmpeg: Ffmpeg): Promise<{ mime: "audio/mp4" | "audio/wav"; bytes: Uint8Array } | null> {
  const m4a = await encodeM4a(raw, ffmpeg);
  if (m4a) return { mime: "audio/mp4", bytes: m4a };
  return String.fromCharCode(...raw.subarray(0, 4)) === "RIFF" ? { mime: "audio/wav", bytes: raw } : null;
}

/** An indexed PNG, each pixel made k x k, nearest-neighbour: the palette and its transparency kept as they were. */
export function scalePng(png: Buffer, k: number): Buffer {
  const { w, h, palette, px } = decodeIndexedPng(png);
  let trns: Buffer | null = null;
  for (let at = 8; at < png.length;) {
    const len = png.readUInt32BE(at), type = png.toString("latin1", at + 4, at + 8);
    if (type === "tRNS") trns = png.subarray(at + 8, at + 8 + len);
    at += 12 + len;
  }
  const W = w * k, H = h * k, raw = Buffer.alloc((W + 1) * H);
  for (let y = 0; y < H; y++) {
    const row = y * (W + 1);                                   // filter byte 0
    for (let x = 0; x < W; x++) raw[row + 1 + x] = px[Math.floor(y / k) * w + Math.floor(x / k)];
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, "latin1"); Buffer.from(data).copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 3;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", Buffer.from(palette.flat())),
                        ...(trns ? [chunk("tRNS", trns)] : []), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", new Uint8Array(0))]);
}

export interface Voice { pcm: Int16Array; ins: Instrument }
const SOUNDS = fileURLToPath(new URL("../../data/sounds/", import.meta.url));
const voices = new Map<string, Voice>();
/** The game's own instrument for a save's edition: the harp, the flute for CONTEXT (as the app's voiceFor picks), read once. */
export function instrumentFor(edition: string | null | undefined): Voice {
  const sounds = JSON.parse(readFileSync(join(SOUNDS, "instruments.json"), "utf8")) as Record<string, Instrument & { file: string; edition: string }>;
  const name = ["harp", "flute"].find((n) => sounds[n]?.edition === edition) ?? "harp";
  let v = voices.get(name);
  if (!v) { v = { pcm: wavPcm(new Uint8Array(readFileSync(join(SOUNDS, sounds[name].file)))), ins: sounds[name] }; voices.set(name, v); }
  return v;
}

/** A daemon's whole song as a WAV: every part of it, the earlier ones whole and the last at `share`. */
export function renderSong(species: number, share: number, shiny: boolean, instrument: Voice, how?: How | null): Uint8Array {
  const parts = songOf(species, shiny), shares = parts.map((_, i) => (i < parts.length - 1 ? 1 : share));
  return mixWav(songVoicings(parts, shares, how), [], instrument.pcm, instrument.ins);   // T-831: performed, when a How is given
}
