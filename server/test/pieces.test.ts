// C-627: a long encode cut into pieces -- the seams are not heard, the sound keeps step, and a piece handed back is the only one made twice
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { mp3Frames, mp3InPieces, mp3Piece, piecesFor } from "../src/machine/pieces.js";
import { argvFor, ProcMesh, runFfmpeg, safeArgs } from "../src/machine/procmesh.js";
import { FOUND_FFMPEG } from "../src/machine/voice.js";
import { joinLastArgs, joinPieceArgs, runsOf, soundFor } from "../src/hoard/render.js";
import type { FF } from "../src/machine/sleepexport.js";

const dir = mkdtempSync(join(tmpdir(), "pieces-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const here: FF = (args, ins, outs) => runFfmpeg(argvFor(args, { ...Object.fromEntries(Object.entries(ins).map(([k, v]) => [`in:${k}`, v])),
                                                               ...Object.fromEntries(Object.entries(outs).map(([k, v]) => [`out:${k}`, v])) }));
const ffmpeg = (...a: string[]) => execFileSync(FOUND_FFMPEG!, ["-v", "error", "-y", ...a], { maxBuffer: 1 << 28 });
const pcm = (f: string) => { const b = ffmpeg("-i", f, "-vn", "-f", "s16le", "-ac", "1", "-ar", "44100", "-"); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const S = 60;
const recipe = ["-stream_loop", "-1", "-i", "@in:piece", "-filter_complex", `[0:a]atrim=0:${S},aformat=sample_rates=44100:channel_layouts=stereo,afade=t=out:st=40:d=20[o]`,
                "-map", "[o]", "-c:a", "libmp3lame", "-b:a", "128k", "-compression_level", "7", "-f", "mp3", "@out:mp3"];
const frame = (fill: number) => { const b = new Uint8Array(417).fill(fill); b.set([0xff, 0xfb, 0x90, 0x00]); return b; };   // 128 kbit/s, 44.1 kHz

describe("cutting", () => {
  it("cuts only what is long, and asks only for files THE MESH may name", () => {
    expect([5_000, 60_000, 150_000, 240_000, 9e9].map(piecesFor)).toEqual([1, 1, 3, 4, 12]);
    for (let i = 0; i < 3; i++) expect(safeArgs(mp3Piece(recipe, S, i, 3).args)).toBe(true);
    for (const a of [joinPieceArgs(2, 0, true), joinPieceArgs(2, 99, false), joinLastArgs("none"), joinLastArgs("under"), joinLastArgs("song")]) expect(safeArgs(a)).toBe(true);
    expect(() => mp3Piece(["-i", "@in:x", "@out:mp3"], S, 0, 2)).toThrow(/cut/);
  });
  it("reads an MP3's frames, and refuses what is not one", () => {
    expect(mp3Frames(Buffer.concat([frame(1), frame(2)])).map((f) => [f.length, f[9]])).toEqual([[417, 1], [417, 2]]);
    expect(() => mp3Frames(Buffer.from("ID3 something"))).toThrow(/plain MP3/);
  });
  it("puts whole scenes in runs, the leftover with the last", () => {
    expect(runsOf([5, 5], 60_000)).toEqual([{ from: 0, to: 2, seconds: 10 }]);
    expect(runsOf([25, 10, 12, 5], 60_000)).toEqual([{ from: 0, to: 1, seconds: 25 }, { from: 1, to: 4, seconds: 27 }]);
    expect(runsOf([20, 20], 60_000).map((r) => [r.from, r.to])).toEqual([[0, 1], [1, 2]]);
  });
  it("makes a piece's sound exactly as long as its frames", () => {
    expect(soundFor(new Uint8Array(10).fill(7), 12).length).toBe(44100 * 2);
    expect(soundFor(new Uint8Array(99_999), 1).length).toBe(3675 * 2);
  });
  it("leaves nothing behind when a piece fails or comes short", async () => {
    const out = join(dir, "bad.mp3");
    await expect(mp3InPieces(async () => { throw new Error("no node"); }, recipe, {}, out, S, { title: "x", expectMs: 180_000 })).rejects.toThrow("no node");
    await expect(mp3InPieces(async (_a, _i, o) => writeFileSync(o.mp3, frame(1)), recipe, {}, out, S, { title: "x", expectMs: 180_000 })).rejects.toThrow(/short/);
    expect(readdirSync(dir).filter((f) => f.startsWith("bad.mp3"))).toEqual([]);
  });
});

describe("a piece handed back (C-627)", () => {
  it("goes to another node, and the pieces already made are not made again", async () => {
    const mesh = new ProcMesh(null, { speed: 0.1 }), out = join(dir, "moved.mp3"), made: string[] = [];
    const a = () => mesh.heard({ id: "a", caps: ["ffmpeg"], cores: 128, speed: 90 }), b = () => mesh.heard({ id: "b", caps: ["ffmpeg"], cores: 128, speed: 50 });
    a(); b();
    const per = mp3Piece(recipe, S, 0, 3).frames!;
    const finish = (node: string, j: { id: string; title: string }, frames: number) => {
      writeFileSync(mesh.outputPart(j.id, node, "mp3")!, Buffer.concat(Array.from({ length: frames }, () => frame(node === "a" ? 1 : 2))));
      made.push(`${node}: ${j.title}`); mesh.done(j.id, node, true);
    };
    const next = async (node: string) => { for (let i = 0; i < 200; i++) { const j = mesh.take(node); if (j) return j; await new Promise((ok) => setTimeout(ok, 2)); } throw new Error(`${node} was given nothing`); };
    const whole = mp3InPieces((x, i, o, w) => mesh.ffmpeg(x, i, o, w), recipe, {}, out, S, { title: "n", expectMs: 180_000 });
    finish("a", await next("a"), per + 4);
    const second = await next("a");
    expect(mesh.couldMove(second.id, "a")).toBe(true);
    mesh.done(second.id, "a", false, "handed back: its owner's use reached 86%", true);
    finish("b", await next("b"), per + 12);
    finish("a", await next("a"), per + 8);
    await whole;
    expect(made).toEqual(["a: n (1 of 3)", "b: n (2 of 3)", "a: n (3 of 3)"]);
    expect(mp3Frames(readFileSync(out)).map((f) => f[9]).filter((x, i, all) => x !== all[i - 1])).toEqual([1, 2, 1]);
    expect(mesh.nodes.get("a")!.history).toEqual([true, true]);                       // the hand-back is not held against it
  });
  it("a node that ends a piece late does not touch the one it makes next", async () => {
    vi.useFakeTimers();
    try {
      const mesh = new ProcMesh(null, { speed: 0.1 }), out = join(dir, "late.mp3"), per = mp3Piece(recipe, S, 0, 3).frames!;
      const both = () => { mesh.heard({ id: "a", caps: ["ffmpeg"], cores: 128, speed: 90 }); mesh.heard({ id: "b", caps: ["ffmpeg"], cores: 128, speed: 50 }); };
      const send = (node: string, id: string, frames: number) => writeFileSync(mesh.outputPart(id, node, "mp3")!, Buffer.concat(Array.from({ length: frames }, () => frame(1))));
      both();
      const whole = mp3InPieces((x, i, o, w) => mesh.ffmpeg(x, i, o, w), recipe, {}, out, S, { title: "n", expectMs: 180_000 });
      const ended = whole.then(() => "made", (e: Error) => e.message);
      const first = mesh.take("a")!;
      for (let t = 0; t < 8; t++) { await vi.advanceTimersByTimeAsync(5_000); both(); }                               // a is slow: b is given piece 1 too
      expect(mesh.take("b")?.id).toBe(first.id);
      send("a", first.id, per + 4); mesh.done(first.id, "a", true);
      await vi.advanceTimersByTimeAsync(1);
      const held = mesh.take("a");
      if (held) mesh.done(held.id, "a", false, "handed back", true);
      const second = mesh.take("b")!;
      expect(second.title).toBe("n (2 of 3)");
      send("b", second.id, per + 12);
      mesh.done(first.id, "b", true);                                                  // piece 1, late
      mesh.done(second.id, "b", true);
      await vi.advanceTimersByTimeAsync(1);
      const third = mesh.take("a") ?? mesh.take("b");
      expect(third?.title).toBe("n (3 of 3)");
      const by = third!.given.find((g) => g.taken)!.node;
      send(by, third!.id, per + 8); mesh.done(third!.id, by, true);
      expect(await ended).toBe("made");
      expect(readdirSync(dir).filter((f) => f.startsWith("late.mp3"))).toEqual(["late.mp3"]);
    } finally { vi.useRealTimers(); }
  });
});

describe.skipIf(!FOUND_FFMPEG)("with real ffmpeg", () => {
  it("joins an MP3's pieces with nothing to hear at the seams", async () => {
    const piece = join(dir, "piece.m4a"), whole = join(dir, "whole.mp3"), cut = join(dir, "cut.mp3");
    ffmpeg("-f", "lavfi", "-i", "aevalsrc=0.3*sin(2*PI*220*t)+0.2*sin(2*PI*(330+40*sin(t))*t):s=44100:d=17", "-c:a", "aac", piece);
    const f = recipe.lastIndexOf("-f");
    await here([...recipe.slice(0, f), "-reservoir", "0", ...recipe.slice(f)], { piece }, { mp3: whole }, { title: "whole" });
    await mp3InPieces(here, recipe, { piece }, cut, S, { title: "cut", expectMs: 180_000 });
    const leans = mp3Frames(readFileSync(cut)).filter((x) => (x[4] << 1) | (x[5] >> 7)).length;   // how far back a frame's data begins
    expect(leans).toBe(0);                                                             // none needs the frame before it
    const A = pcm(whole), B = pcm(cut), per = mp3Piece(recipe, S, 0, 3).frames! * 1152;
    expect(Math.abs(B.length / 44100 - S)).toBeLessThan(0.2);
    // the two may start a decoder's delay apart (the whole has a header that says it)
    const off = (d: number, at: number) => { let m = 0; for (let i = at - 2500; i < at + 2500; i++) m = Math.max(m, Math.abs(A[i] - B[i + d])); return m; };
    const delay = [0, 1105, 1152].sort((x, y) => off(x, 300_000) - off(y, 300_000))[0];
    for (const seam of [per, 2 * per]) expect(off(delay, seam)).toBeLessThan(400);     // of 32767, under a tone of about 16000
  }, 60_000);

  it("joins a video's runs: every frame once, evenly, and the sound in step with the picture", async () => {
    // each scene is white and loud for its first second, then black and silent: the two must change together
    const scenes = [4.3, 3.1, 5.7, 2.9, 3.6].map((s, i) => {
      const p = join(dir, `scene${i}.mp4`);
      ffmpeg("-f", "lavfi", "-i", `color=white:size=64x64:rate=12:duration=1,tpad=stop_duration=${s - 1}:color=black`, "-f", "lavfi", "-i", `sine=frequency=500:duration=1:sample_rate=44100,apad=whole_dur=${s}`,
             "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "12", "-c:a", "aac", "-ac", "1", p);
      return p;
    });
    let frames = 0; const picture: Buffer[] = [], said: Uint8Array[] = [];
    for (const [from, to] of [[0, 2], [2, 3], [3, 5]]) {
      const o = { video: join(dir, "r.ts"), count: join(dir, "r.count"), said: join(dir, "r.said") };
      await here(joinPieceArgs(to - from, frames, true), Object.fromEntries(scenes.slice(from, to).map((p, k) => [`scene${k}`, p])), o, { title: "run" });
      const n = readFileSync(o.count).length;
      picture.push(readFileSync(o.video)); said.push(soundFor(readFileSync(o.said), n)); frames += n;
    }
    const video = join(dir, "all.ts"), sound = join(dir, "all.pcm"), out = join(dir, "all.mp4"), music = join(dir, "music.m4a");
    writeFileSync(video, Buffer.concat(picture)); writeFileSync(sound, Buffer.concat(said));
    ffmpeg("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", "40", "-c:a", "aac", music);
    await here(joinLastArgs("under"), { video, said: sound, music }, { video: out }, { title: "last" });
    const grey = ffmpeg("-i", out, "-an", "-fps_mode", "passthrough", "-vf", "scale=1:1,format=gray", "-f", "rawvideo", "-");
    expect(grey.length).toBe(frames);
    expect(Math.abs(frames / 12 - 19.6)).toBeLessThan(0.5);
    const shown = String(ffmpeg("-i", out, "-an", "-c", "copy", "-f", "framecrc", "-")).split("\n").filter((l) => /^0,/.test(l)).map((l) => Number(l.split(",")[2])).sort((x, y) => x - y);
    const gaps = new Set(shown.slice(1).map((p, i) => p - shown[i]));
    expect([shown.length, gaps.size]).toEqual([frames, 1]);
    const heard = pcm(out), loud = (t: number) => { let m = 0; for (let i = Math.round(t * 44100); i < Math.round((t + 0.01) * 44100); i++) m = Math.max(m, Math.abs(heard[i] ?? 0)); return m > 300; };
    const lit = [...grey].flatMap((g, i) => (g > 128 && (i === 0 || grey[i - 1] <= 128) ? [i / 12] : []));
    expect(lit.length).toBe(5);
    for (const t of lit.slice(1)) { let on = t - 0.5; while (on < t + 0.5 && !loud(on)) on += 0.01; expect(Math.abs(on - t)).toBeLessThan(0.1); }
    for (const m of ["none", "song"] as const) {
      await here(joinLastArgs(m), { video, ...(m === "none" ? { said: sound } : { music }) }, { video: out }, { title: m });
      expect(readFileSync(out).subarray(4, 8).toString("latin1")).toBe("ftyp");
    }
  }, 60_000);
});
