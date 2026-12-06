import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { mixWav, songVoicings, voicePart, wavPcm, type Instrument, type Voicing } from "../src/shared/songmix.js";
import { songOf } from "../src/damagotchi/ownsong.js";

describe("songmix", () => {
  it("lays a learned note clear and an unlearned one as its twinkle", () => {
    const sung = songVoicings(songOf(3), [1]).filter((v) => v.vel === 0.8);
    expect(sung.length).toBeGreaterThan(0);
    const learned: Voicing[] = [], unlearned: Voicing[] = [];
    const p = songOf(3)[0];
    voicePart(p, 1, 0, learned);
    voicePart(p, 0, 0, unlearned);
    expect(learned.filter((v) => v.vel === 0.8)).toHaveLength(p.notes.length);
    const twinkles = unlearned.filter((v) => v.vel === 0.55);
    expect(twinkles.length).toBeGreaterThanOrEqual(2 * 1);
    expect(unlearned.filter((v) => v.vel === 0.8)).toHaveLength(0);
  });

  it("matches the app's layout", () => {
    const snapshot = JSON.parse(readFileSync(new URL("./fixtures/songmix-species3-shares1.json", import.meta.url), "utf8"));
    expect(songVoicings(songOf(3), [1])).toEqual(snapshot);
  });

  it("mixes to a WAV", () => {
    const ins: Instrument = { sample_rate: 22050, root_midi: 60, loop_start: null, loop_end: null, attack_ms: 5, decay_ms: 20, sustain: 0.8, release_ms: 50 };
    const pcm = new Int16Array(2000).map((_, i) => Math.round(Math.sin(i / 10) * 12000));
    const bytes = mixWav([{ midi: 60, at: 0, ms: 100, vel: 0.8 }], [], pcm, ins);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(new DataView(bytes.buffer, bytes.byteOffset).getUint32(24, true)).toBe(22050);
    expect(wavPcm(bytes).length).toBeGreaterThan(0);
  });
});
