// C-749: what a daemon sends in a text -- its song as a WAV, its voice as an m4a, its sprite at x4.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeM4a, speechAnswer, instrumentFor, renderSong, scalePng } from "../src/machine/hermesmedia.js";
import { songOf } from "../src/damagotchi/ownsong.js";
import { songTimes } from "../src/shared/songmix.js";

const samples = (wav: Uint8Array) => (wav.length - 44) / 2;
const v = instrumentFor("CONTENT");

describe("renderSong", () => {
  it("renders a song whose length is songTimes' ms", () => {
    const wav = renderSong(3, 1, false, v), ms = songTimes(songOf(3)).ms;
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe("RIFF");
    const want = ms * 22.05, release = v.ins.release_ms * 22.05;
    expect(samples(wav)).toBeGreaterThanOrEqual(want);
    expect(samples(wav)).toBeLessThanOrEqual(want + release + 2200);   // the last note rings on past its end
  });
  it("renders share 0 differently from share 1", () => {
    expect(Buffer.from(renderSong(3, 0, false, v)).equals(Buffer.from(renderSong(3, 1, false, v)))).toBe(false);
  });
  it("sings on the flute for CONTEXT, the harp otherwise", () => {
    expect(instrumentFor("CONTEXT").ins.release_ms).not.toBe(instrumentFor("CONTENT").ins.release_ms);
    expect(instrumentFor(undefined)).toBe(instrumentFor("CONTENT"));
  });
});

describe("encodeM4a", () => {
  it("hands the WAV to the runner and returns what it wrote", async () => {
    const { readFileSync: rd, writeFileSync: wr } = await import("node:fs");
    let args: string[] = [];
    const out = await encodeM4a(new Uint8Array([1, 2, 3]), async (a, ins, outs) => { args = a; expect([...rd(ins.wav)]).toEqual([1, 2, 3]); wr(outs.m4a, new Uint8Array([9, 9])); });
    expect([...out!]).toEqual([9, 9]);
    expect(args).toContain("aac");
  });
  it("is null when the runner fails or writes nothing", async () => {
    expect(await encodeM4a(new Uint8Array([1]), async () => { throw new Error("no ffmpeg"); })).toBeNull();
    expect(await encodeM4a(new Uint8Array([1]), async (_a, _i, outs) => { (await import("node:fs")).writeFileSync(outs.m4a, new Uint8Array(0)); })).toBeNull();
  });
});

describe("scalePng", () => {
  it("makes each pixel 4 x 4, the palette kept", () => {
    const file = fileURLToPath(new URL("../data/art/", import.meta.url)) + "rovercub.png";
    const png = readFileSync(file), big = scalePng(png, 4);
    expect(big.readUInt32BE(16)).toBe(png.readUInt32BE(16) * 4);
    expect(big.readUInt32BE(20)).toBe(png.readUInt32BE(20) * 4);
  });
});

describe("speechAnswer", () => {
  const ok = async (_a: string[], _i: Record<string, string>, o: Record<string, string>) => { (await import("node:fs")).writeFileSync(o.m4a, new Uint8Array([7])); };
  const no = async () => { throw new Error("no ffmpeg"); };
  const mp3 = new Uint8Array([0x49, 0x44, 0x33, 3]), wav = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0]);
  it("encodes whatever the voice made, WAV or not, to audio/mp4", async () => {
    expect((await speechAnswer(mp3, ok))?.mime).toBe("audio/mp4");
    expect((await speechAnswer(wav, ok))?.mime).toBe("audio/mp4");
  });
  it("falls back to a WAV as audio/wav, and to nothing for a non-WAV", async () => {
    expect(await speechAnswer(wav, no)).toMatchObject({ mime: "audio/wav", bytes: wav });
    expect(await speechAnswer(mp3, no)).toBeNull();
  });
});
