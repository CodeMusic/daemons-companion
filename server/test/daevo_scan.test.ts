import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { FACTS_MOST, type Held } from "../src/daevo/library.js";
import { FOUND_FFPROBE, everyMinutes, hubFor, keepScanning, probe, scanOnce, walk } from "../src/daevo/scan.js";
import { FOUND_FFMPEG } from "../src/machine/voice.js";

// statSync is the real one unless a test says otherwise
vi.mock("node:fs", async (original) => {
  const real = await original<typeof import("node:fs")>();
  return { ...real, statSync: vi.fn(real.statSync) };
});
const { statSync: realStat } = await vi.importActual<typeof import("node:fs")>("node:fs");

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
  it("lets nothing go when the folder is lost while files are read", async () => {
    const dir = folder({ "a.mkv": "aa", "b.mkv": "bb", "c.mkv": "cc", "d.mkv": "dd" }), lines: string[] = [];
    const { hub, calls } = hubOf(["a.mkv", "b.mkv", "c.mkv", "d.mkv"].map((path) => ({ path, size: 1, mtime: 1 })));
    let first = true;
    const r = await scanOnce({ dir, hub, log: (l) => lines.push(l), probe: async () => {
      if (!first) return null;
      first = false; rmSync(dir, { recursive: true });
      return FACTS;
    } });
    expect(calls.flatMap((c) => c.gone)).toEqual([]);
    expect(calls.flatMap((c) => c.add)).toHaveLength(1);
    expect(r).toMatchObject({ added: 1, gone: 0, failed: 0 });
    expect(lines).toEqual([]);   // not called unreadable
  });
  it("still lets go of a file that is there and cannot be read, but not of one that went as it was read", async () => {
    const dir = folder({ "bad.mkv": "zz", "went.mkv": "ww" });
    const { hub, calls } = hubOf(["bad.mkv", "went.mkv"].map((path) => ({ path, size: 1, mtime: 1 })));
    const r = await scanOnce({ dir, hub, probe: async (f) => { if (f.endsWith("went.mkv")) rmSync(f); return null; } });
    expect(calls.flatMap((c) => c.gone)).toEqual(["bad.mkv"]);
    expect(r).toMatchObject({ gone: 1, failed: 1, skipped: null });
  });
  it("keeps a file that was listed and then is not there to look at", async () => {
    const dir = folder({ "a.mkv": "a", "x.mkv": "x" }), skipped: string[] = [];
    const { hub, calls } = hubOf(["a.mkv", "x.mkv", "deleted.mkv"].map((path) => ({ path, size: 1, mtime: 1_000_000 })));
    vi.mocked(statSync).mockImplementation(((path: any, options: any) => {
      if (String(path).endsWith("x.mkv")) throw Object.assign(new Error("gone"), { code: "ENOENT" });
      return realStat(path, options);
    }) as typeof statSync);
    try {
      walk(dir, skipped);
      await scanOnce({ dir, hub, probe: async () => FACTS });
    } finally { vi.mocked(statSync).mockImplementation(realStat); }
    expect(skipped).toEqual(["x.mkv"]);
    expect(calls.flatMap((c) => c.gone)).toEqual(["deleted.mkv"]);
  });
  it("lets nothing go when the folder is on another device than it was", async () => {
    const dir = folder({ "a.mkv": "a", "new.mkv": "n" }), lines: string[] = [];
    const { hub, calls } = hubOf([{ path: "a.mkv", size: 1, mtime: 1_000_000 }, { path: "old.mkv", size: 1, mtime: 1 }]);
    let moved = false;
    vi.mocked(statSync).mockImplementation(((path: any, options: any) => {
      const s = realStat(path, options)!;
      return moved && path === dir ? { ...s, dev: Number(s.dev) + 1 } : s;
    }) as typeof statSync);
    let r;
    try { r = await scanOnce({ dir, hub, log: (l) => lines.push(l), probe: async () => { moved = true; return FACTS; } }); }
    finally { vi.mocked(statSync).mockImplementation(realStat); }
    expect(calls.flatMap((c) => c.gone)).toEqual([]);
    expect(calls.flatMap((c) => c.add).map((v) => v.path)).toEqual(["new.mkv"]);
    expect(r).toEqual({ seen: 2, added: 1, gone: 0, failed: 0, skipped: "the folder was lost during the scan, so nothing was let go" });
    expect(lines).toEqual(["daevo: the folder was lost during the scan, so nothing was let go"]);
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
  it("lets nothing go from a sub-folder it cannot read", async () => {
    const dir = folder({ "a.mkv": "a", "Locked/x.mkv": "x", "Show/e1.mkv": "e" }), locked = join(dir, "Locked");
    const { hub, calls } = hubOf(["a.mkv", "Locked/x.mkv", "Locked/deeper/y.mkv", "Locked-2/z.mkv", "Show/deleted.mkv"].map((path) => ({ path, size: 1, mtime: 1_000_000 })));
    if (process.getuid?.() === 0) return;   // root reads it anyway
    const skipped: string[] = [];
    chmodSync(locked, 0o000);
    try {
      walk(dir, skipped);
      await scanOnce({ dir, hub, probe: async () => FACTS });
    } finally { chmodSync(locked, 0o755); }
    expect(skipped).toEqual(["Locked"]);
    expect(calls.flatMap((c) => c.gone).sort()).toEqual(["Locked-2/z.mkv", "Show/deleted.mkv"]);
    expect(calls.flatMap((c) => c.add).map((v) => v.path)).toEqual(["Show/e1.mkv"]);
  });
  it("lets nothing go that it can list but not look at", async () => {
    const dir = folder({ "a.mkv": "a", "Shut/x.mkv": "x" }), shut = join(dir, "Shut");
    const { hub, calls } = hubOf([{ path: "a.mkv", size: 1, mtime: 1_000_000 }, { path: "Shut/x.mkv", size: 1, mtime: 1_000_000 }]);
    if (process.getuid?.() === 0) return;
    chmodSync(shut, 0o444);
    try { await scanOnce({ dir, hub, probe: async () => FACTS }); } finally { chmodSync(shut, 0o755); }
    expect(calls).toEqual([]);
  });
  it("lets nothing go from a folder past the depth limit", async () => {
    const deep = "1/2/3/4/5/6/7/8/9", dir = folder({ "a.mkv": "a", [`${deep}/out.mkv`]: "b" }), skipped: string[] = [];
    const { hub, calls } = hubOf([{ path: "a.mkv", size: 1, mtime: 1_000_000 }, { path: `${deep}/out.mkv`, size: 1, mtime: 1_000_000 }, { path: "1/deleted.mkv", size: 1, mtime: 1 }]);
    walk(dir, skipped);
    await scanOnce({ dir, hub, probe: async () => FACTS });
    expect(skipped).toEqual([deep]);
    expect(calls.flatMap((c) => c.gone)).toEqual(["1/deleted.mkv"]);
  });
  it("offers each fifty as soon as it is read", async () => {
    const dir = folder(Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`${i}.mkv`, "x"])));
    const { hub, calls } = hubOf([]), had: number[] = [];
    await scanOnce({ dir, hub, probe: async () => { had.push(calls.flatMap((c) => c.add).length); return FACTS; } });
    expect([had[49], had[50], had[100]]).toEqual([0, 50, 100]);
  });
  it("stops where an offer fails, and says so to its caller", async () => {
    const dir = folder(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${i}.mkv`, "x"])));
    const look = vi.fn(async () => FACTS);
    const hub = { held: async () => [], offer: async () => { throw new Error("no hub"); } };
    await expect(scanOnce({ dir, hub, probe: look })).rejects.toThrow("no hub");
    expect(look).toHaveBeenCalledTimes(50);
  });
  it("does not offer facts too big for the hub, and counts the file as failed", async () => {
    const dir = folder({ "big.mkv": "bb", "good.mkv": "g" }), lines: string[] = [];
    const { hub, calls } = hubOf([{ path: "big.mkv", size: 1, mtime: 1 }]);
    const big = { ...FACTS, container: "x".repeat(FACTS_MOST) };
    const r = await scanOnce({ dir, hub, probe: async (f) => (f.endsWith("big.mkv") ? big : FACTS), log: (l) => lines.push(l) });
    expect(r).toEqual({ seen: 2, added: 1, gone: 1, failed: 1, skipped: null });
    expect(calls.flatMap((c) => c.add).map((v) => v.path)).toEqual(["good.mkv"]);
    expect(calls.flatMap((c) => c.gone)).toEqual(["big.mkv"]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("big.mkv");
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
  it("reads the frame of the first video that is not an attached picture", async () => {
    const dir = folder({ "a.mkv": "a" }), fake = join(dir, "ffprobe"), asked = join(dir, "asked");
    writeFileSync(fake, `#!/bin/sh\necho "$*" >> '${asked}'\necho '{"streams":[{"codec_type":"video","codec_name":"hevc","width":2,"height":2}],"format":{}}'\n`);
    chmodSync(fake, 0o755);
    await probe(join(dir, "a.mkv"), fake);
    const [streams, frame] = readFileSync(asked, "utf8").trim().split("\n");
    expect(streams).not.toContain("-select_streams");
    expect(frame).toContain(`-select_streams V:0 -read_intervals %+#1 -show_frames -show_entries frame=side_data_list ${join(dir, "a.mkv")}`);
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

describe("the worker's scanning", () => {
  it("reads the minutes between scans", () => {
    expect([undefined, "", "abc", "2", "5", "45"].map(everyMinutes)).toEqual([30, 30, 30, 5, 5, 45]);
    expect(["0", "-3", "Infinity"].map(everyMinutes)).toEqual([30, 30, 30]);
    expect(everyMinutes("999999") * 60_000).toBeLessThan(2 ** 31);   // longer and a timer fires at once
  });
  it("asks the hub for what it holds and offers to it, as this node", async () => {
    const asked: { url: string; method: string; auth: string; body: any }[] = [];
    const fake = (async (url: any, init: any) => { asked.push({ url: String(url), method: init?.method ?? "GET", auth: init?.headers?.authorization, body: init?.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ held: [{ path: "a.mkv", size: 1, mtime: 2 }] }), { status: 200 }); }) as typeof fetch;
    const hub = hubFor({ hub: "http://hub:4730", key: "k", node: "den mac", name: "Den", fetch: fake });
    expect(await hub.held()).toEqual([{ path: "a.mkv", size: 1, mtime: 2 }]);
    await hub.offer([{ path: "b.mkv" }], ["c.mkv"]);
    expect(asked[0]).toMatchObject({ url: "http://hub:4730/api/daevo/library/held?node=den%20mac", method: "GET", auth: "Bearer k" });
    expect(asked[1]).toMatchObject({ url: "http://hub:4730/api/daevo/library/offer", method: "POST", body: { node: "den mac", name: "Den", add: [{ path: "b.mkv" }], gone: ["c.mkv"] } });
  });
  it("throws when the hub refuses", async () => {
    const hub = hubFor({ hub: "http://hub:4730", key: "k", node: "den", name: "Den", fetch: (async () => new Response("{}", { status: 403 })) as typeof fetch });
    await expect(hub.held()).rejects.toThrow("403");
    await expect(hub.offer([], ["a.mkv"])).rejects.toThrow("403");
  });
  it("is not made without a node id", () => {
    for (const node of ["", undefined as any])
      expect(() => hubFor({ hub: "http://hub:4730", key: "k", node, name: "Den" })).toThrow("node");
  });
  it("scans nothing without ffprobe, and says so once", async () => {
    const lines: string[] = [], held = vi.fn(async () => []);
    await keepScanning({ dir: folder({ "a.mkv": "a" }), hub: { held, offer: async () => {} }, minutes: 5, ffprobe: undefined, log: (l) => lines.push(l) });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("ffprobe");
    expect(held).not.toHaveBeenCalled();
  });
  it("scans after ten seconds, then at the interval, and goes on past a scan that throws", async () => {
    const lines: string[] = [], dir = folder({ "a.mkv": "a" });
    const held = vi.fn(async (): Promise<Held[]> => []).mockRejectedValueOnce(new Error("no hub"));
    vi.useFakeTimers();
    try {
      void keepScanning({ dir, hub: { held, offer: async () => {} }, minutes: 5, ffprobe: "ffprobe", probe: async () => FACTS, log: (l) => lines.push(l) });
      await vi.advanceTimersByTimeAsync(9_999);
      expect(held).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(lines).toEqual([expect.stringContaining("no hub")]);
      await vi.advanceTimersByTimeAsync(5 * 60_000 - 1);
      expect(held).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(held).toHaveBeenCalledTimes(2);
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain("added 1");
    } finally { vi.useRealTimers(); }
  });
  it("never has two scans at once", async () => {
    const held = vi.fn(() => new Promise<Held[]>(() => {}));
    vi.useFakeTimers();
    try {
      void keepScanning({ dir: folder({ "a.mkv": "a" }), hub: { held, offer: async () => {} }, minutes: 5, ffprobe: "ffprobe", log: () => {} });
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(held).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  it("says why a scan was skipped, in one line", async () => {
    const lines: string[] = [];
    vi.useFakeTimers();
    try {
      void keepScanning({ dir: "/no/such/folder/anywhere", hub: { held: async () => [], offer: async () => {} }, minutes: 5, ffprobe: "ffprobe", log: (l) => lines.push(l) });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(lines).toEqual([expect.stringContaining("the folder cannot be read")]);
    } finally { vi.useRealTimers(); }
  });
});
