import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Held } from "../src/daevo/library.js";
import { FOUND_FFPROBE, probe, scanOnce, walk } from "../src/daevo/scan.js";
import { FOUND_FFMPEG } from "../src/machine/voice.js";

const made: string[] = [];
const folder = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "daevo-scan-")); made.push(dir);
  for (const [p, body] of Object.entries(files)) { mkdirSync(join(dir, p, ".."), { recursive: true }); writeFileSync(join(dir, p), body); utimesSync(join(dir, p), 1000, 1000); }
  return dir;
};
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const FACTS = { container: null, seconds: null, bitRate: null, audio: [], subs: [], video: { codec: "hevc" } } as any;
const hubOf = (held: Held[]) => { const calls: { add: any[]; gone: string[] }[] = [];
  return { calls, hub: { held: async () => held, offer: async (add: unknown[], gone: string[]) => { calls.push({ add: add as any[], gone }); } } }; };

describe("the scan of an offered folder", () => {
  it("walks video files only, by their path from the folder", () => {
    const dir = folder({ "a.mkv": "aa", "Show/Season 01/e1.mp4": "b", "notes.txt": "c", ".hidden/x.mkv": "d", ".y.mkv": "e" });
    symlinkSync(join(dir, "Show"), join(dir, "Link"));
    expect(walk(dir)!.sort((x, y) => x.path.localeCompare(y.path))).toEqual([{ path: "a.mkv", size: 2, mtime: 1_000_000 }, { path: "Show/Season 01/e1.mp4", size: 1, mtime: 1_000_000 }]);
    expect(walk(join(dir, "missing"))).toBeNull();
  });
  it("goes eight folders deep and no further", () => {
    const eight = "1/2/3/4/5/6/7/8";
    expect(walk(folder({ [`${eight}/in.mkv`]: "a", [`${eight}/9/out.mkv`]: "b" }))!.map((f) => f.path)).toEqual([`${eight}/in.mkv`]);
  });
  it("says a time before 1970 as 0, which the hub keeps", () => {
    const dir = folder({ "a.mkv": "a" });
    utimesSync(join(dir, "a.mkv"), new Date(-5000), new Date(-5000));
    expect(walk(dir)![0].mtime).toBe(0);
  });
  it("probes only what is new or changed, and offers it", async () => {
    const dir = folder({ "a.mkv": "aa", "b.mkv": "bb", "c.mkv": "cc" }), probed: string[] = [];
    const { hub, calls } = hubOf([{ path: "a.mkv", size: 2, mtime: 1_000_000 }, { path: "b.mkv", size: 9, mtime: 1_000_000 }, { path: "old.mkv", size: 1, mtime: 1 }]);
    const r = await scanOnce({ dir, hub, probe: async (f) => { probed.push(f); return FACTS; } });
    expect(probed.sort()).toEqual([join(dir, "b.mkv"), join(dir, "c.mkv")]);
    expect(r).toEqual({ seen: 3, added: 2, gone: 1, failed: 0, skipped: null });
    expect(calls.flatMap((c) => c.add).map((v) => v.path).sort()).toEqual(["b.mkv", "c.mkv"]);
    expect(calls.flatMap((c) => c.add)[0]).toMatchObject({ size: 2, mtime: 1_000_000, facts: FACTS });
    expect(calls.flatMap((c) => c.gone)).toEqual(["old.mkv"]);
  });
  it("sends nothing when the folder cannot be read, or is empty while the hub holds videos", async () => {
    const a = hubOf([{ path: "a.mkv", size: 2, mtime: 1 }]);
    expect((await scanOnce({ dir: "/no/such/folder/anywhere", hub: a.hub, probe: async () => FACTS })).skipped).toBe("the folder cannot be read");
    const b = hubOf([{ path: "a.mkv", size: 2, mtime: 1 }]);
    expect((await scanOnce({ dir: folder({ "notes.txt": "x" }), hub: b.hub, probe: async () => FACTS })).skipped).toBe("the folder is empty and the hub holds videos from it");
    expect([...a.calls, ...b.calls]).toEqual([]);
  });
  it("offers nothing and is not skipped when the folder and the hub are both empty", async () => {
    const { hub, calls } = hubOf([]);
    expect(await scanOnce({ dir: folder({}), hub, probe: async () => FACTS })).toEqual({ seen: 0, added: 0, gone: 0, failed: 0, skipped: null });
    expect(calls).toEqual([]);
  });
  it("goes on past a file it cannot read, and lets go of the copy the hub held", async () => {
    const dir = folder({ "bad.mkv": "zz", "new-bad.mkv": "y", "good.mkv": "gg" });
    const { hub, calls } = hubOf([{ path: "bad.mkv", size: 1, mtime: 1 }]);
    const r = await scanOnce({ dir, hub, probe: async (f) => (f.endsWith("good.mkv") ? FACTS : null) });
    expect(r).toEqual({ seen: 3, added: 1, gone: 1, failed: 2, skipped: null });
    expect(calls.flatMap((c) => c.gone)).toEqual(["bad.mkv"]);
  });
  it("offers in calls of fifty", async () => {
    const dir = folder(Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`${i}.mkv`, "x"])));
    const { hub, calls } = hubOf([]);
    await scanOnce({ dir, hub, probe: async () => FACTS });
    expect(calls.map((c) => c.add.length)).toEqual([50, 50, 20]);
  });
  it("lets go in calls of five hundred", async () => {
    const { hub, calls } = hubOf(Array.from({ length: 501 }, (_, i) => ({ path: `old${i}.mkv`, size: 1, mtime: 1 })));
    await scanOnce({ dir: folder({ "a.mkv": "a" }), hub, probe: async () => FACTS });
    expect(calls.map((c) => c.gone.length).filter(Boolean)).toEqual([500, 1]);
  });
  it("waits while the machine should rest", async () => {
    const dir = folder({ "a.mkv": "a" }), { hub } = hubOf([]);
    const r = await scanOnce({ dir, hub, probe: async () => FACTS, rest: () => false });
    expect(r.added).toBe(1);
  });
  it("probes only after the rest is over, asking again after fifteen seconds", async () => {
    const dir = folder({ "a.mkv": "a" }), { hub } = hubOf([]);
    const rest = vi.fn<() => boolean>().mockReturnValueOnce(true).mockReturnValue(false), look = vi.fn(async () => FACTS);
    vi.useFakeTimers();
    try {
      const scan = scanOnce({ dir, hub, probe: look, rest });
      await vi.advanceTimersByTimeAsync(14_999);
      expect(rest).toHaveBeenCalledTimes(1);
      expect(look).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(look).toHaveBeenCalledTimes(1);
      expect((await scan).added).toBe(1);
    } finally { vi.useRealTimers(); }
  });
  it("makes the facts from the streams alone when the frame cannot be read", async () => {
    const dir = folder({ "a.mkv": "a" }), fake = join(dir, "ffprobe");
    writeFileSync(fake, `#!/bin/sh\ncase "$*" in *-show_frames*) exit 1 ;; esac\necho '{"streams":[{"codec_type":"video","codec_name":"hevc","width":2,"height":2}],"format":{}}'\n`);
    chmodSync(fake, 0o755);
    expect((await probe(join(dir, "a.mkv"), fake))?.video.codec).toBe("hevc");
  });
  it.skipIf(!FOUND_FFPROBE || !FOUND_FFMPEG)("reads a real file's facts with ffprobe", async () => {
    const dir = folder({}), file = join(dir, "clip.mkv");
    execFileSync(FOUND_FFMPEG!, ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=24:duration=1", "-c:v", "mpeg4", file]);
    const f = (await probe(file))!;
    expect(f.video).toMatchObject({ codec: "mpeg4", width: 320, height: 240, fps: 24 });
    expect(f.container).toContain("matroska");
    writeFileSync(join(dir, "not.mkv"), "this is not a video");
    expect(await probe(join(dir, "not.mkv"))).toBeNull();
  });
});
