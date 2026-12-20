// C-475: a board flashed from a browser -- the hub's rules (hub/boards.py's, case for case), the builds it fetches, and the
// page's own order: the HELLO first, nothing written without a YES, the board's settings never written over.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import * as JOBS from "../src/site/jobs.js";
import { BUILDS, blob, decide, envFor, forgetManifest, keep, kept, learnNever, manifest, never, type Board, type Manifest } from "../src/site/boards.js";
// @ts-expect-error -- the page's own script, plain JavaScript
import { flasher } from "../admin/flash.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const hex = (how: string, b: Uint8Array) => createHash(how).update(b).digest("hex");
const bytes = Buffer.from("bootpartapp!"), cut = [[0, 4], [0x8000, 4], [0x10000, 4]];
const build = (env: string, chip = "ESP32-S3", flash = 16) => ({ chip, flash, baud: 921600, file: `firmware-${env}.bin`, size: 12, sha256: hex("sha256", bytes),
  parts: cut.map(([at, size], i) => ({ at, size, md5: hex("md5", bytes.subarray(i * 4, i * 4 + 4)) })) });
const M: Manifest = { commit: "abcdef1", boards: { "t-embed": build("t-embed"), "t-watch-ultra": build("t-watch-ultra"), "t-deck": build("t-deck"),
                      "t-glass": build("t-glass", "ESP32-S3", 4), "m5-core": build("m5-core", "ESP32", 4) } };
const on = (mac: string, said: string | null = null, more: Partial<Board> = {}): Board => ({ mac, said, chip: "ESP32-S3", flash: 16, native: true, ...more });

describe("what may be written to a board (C-475)", () => {
  const N = ["24EC4A52AF30"], K = { AABBCCDDEEFF: { env: "t-deck" } };
  it("keeps boards.py's rules", () => {
    const cases: [Board, string | null, string | null, RegExp | null][] = [
      [on("24:ec:4a:52:af:30"), null, null, /NEVER_FLASH/],
      [on("24:ec:4a:52:af:30", "t-embed-cc1101-36f484"), "t-embed", null, /NEVER_FLASH/],
      [on("68:9d:d2:f3:51:d4", "t-watch-ultra-f351d4"), null, "t-watch-ultra", null],
      [on("68:9d:d2:f3:51:d4", "t-watch-ultra-f351d4"), "t-embed", null, /not t-embed/],
      [on("01:02:03:04:05:06"), null, null, /name which board/],
      [on("01:02:03:04:05:06"), "t-deck", "t-deck", null],
      [on("aa:bb:cc:dd:ee:ff"), null, "t-deck", null],
      [on("aa:bb:cc:dd:ee:ff"), "t-embed", null, /last flashed here as t-deck/],
      [on("01:02:03:04:05:06"), "rm -rf", null, /no build called/],
      [on("01:02:03:04:05:06", "m5go-606748", { chip: "ESP32", native: false }), null, "m5-core", null],
      [on("01:02:03:04:05:06", "mystery-123456"), null, null, /no build here is for/],
    ];
    for (const [b, asked, env, why] of cases) {
      const d = decide(b, asked, M, N, K);
      if (env) expect(d).toEqual({ env }); else expect((d as { error: string }).error).toMatch(why!);
    }
  });
  it("refuses what a browser alone could get wrong", () => {
    const no = (b: Board, asked: string | null, n: string[] | null) => (decide(b, asked, M, n, {}) as { error: string }).error;
    expect(no(on("01:02:03:04:05:06", "t-embed"), null, null)).toMatch(/has not heard/);           // no list: nothing is written
    expect(no(on("?"), "t-embed", [])).toMatch(/MAC/);
    expect(no(on("01:02:03:04:05:06", "t-embed", { chip: "ESP32" }), null, [])).toMatch(/is for an ESP32-S3/);
    expect(no(on("01:02:03:04:05:06", null, { flash: 4 }), "t-embed", [])).toMatch(/16 MB/);
    expect(no(on("01:02:03:04:05:06", "m5go", { chip: "ESP32", native: false }), null, ["5523000123"])).toMatch(/USB chip's serial/);
    expect(no(on("01:02:03:04:05:06", "m5-dial-0a0b0c"), null, [])).toMatch(/no m5-dial build for a browser/);
    expect(decide(on("01:02:03:04:05:06", null, { flash: 4 }), null, M, [], {})).toMatchObject({ choose: ["t-glass"] });   // only what fits it
  });
  it("names the same builds as boards.py, and the workflow makes every one but the Dial's and the Tab5's", () => {
    const py = JSON.parse(execFileSync("python3", ["-c", `import json,sys; sys.path.insert(0, "hub"); import boards
ids = "t-embed-cc1101-36f484 t-display-amoled-d373b4 t-display-pro-8770a8 m5-cardputer-adv-e80a9c t-deck-plus-0a0b0c m5-stickc-plus-80cfdc m5go-606748 m5-fire m5-tab5-fb02fe xiao-0a0b0c".split()
print(json.dumps([sorted(boards.ENVS), {i: boards.env_for(i) for i in ids}]))`], { cwd: root, encoding: "utf8" }));
    expect([...BUILDS].sort()).toEqual(py[0]);
    for (const [id, env] of Object.entries(py[1])) expect(envFor(id)).toBe(env);
    const made = readFileSync(join(root, ".github/workflows/firmware.yml"), "utf8").match(/env: \[([^\]]+)\]/)![1].split(",").map((x) => x.trim());
    expect([...made, "m5-dial", "m5-tab5"].sort()).toEqual(py[0]);
  });
  it("packs a build without touching the board's settings", () => {
    expect(() => execFileSync("python3", [join(root, "firmware/esp32/browser_image.py"), "selftest"], { stdio: "pipe" })).not.toThrow();
  });
  it("learns NEVER_FLASH from a look, and keeps what it knew when a look does not say", () => {
    const s = new Store(":memory:");
    expect(never(s)).toBeNull();
    expect(learnNever(s, 'BOARDS []\nNEVER ["24:EC:4A:52:AF:30"]\n')).toBe(true);
    for (const bad of ["BOARDS []", "NEVER nothing", "NEVER {}", "NEVER [1]"]) expect(learnNever(s, bad)).toBe(false);
    expect(never(s)).toEqual(["24EC4A52AF30"]);
    keep(s, "aa:bb:cc:dd:ee:ff", "t-deck", "t-deck");
    expect(kept(s)).toMatchObject({ AABBCCDDEEFF: { env: "t-deck" } });
  });
});

describe("the builds, from the release (C-475)", () => {
  beforeEach(() => forgetManifest());
  it("fetches a build once, checked, and refuses one that is not the manifest's", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fw-"));
    const get = vi.fn(async () => new Response(new Uint8Array(bytes))) as unknown as typeof fetch;
    expect((await blob(dir, M, "t-embed", get)).equals(bytes)).toBe(true);
    await blob(dir, M, "t-embed", get);
    expect(get).toHaveBeenCalledTimes(1);
    expect(readdirSync(dir)).toEqual([`${M.boards["t-embed"].sha256}.bin`]);
    const other = mkdtempSync(join(tmpdir(), "fw-"));
    await expect(blob(other, M, "t-embed", (async () => new Response("something else")) as unknown as typeof fetch)).rejects.toThrow(/still be uploading/);
    expect(readdirSync(other)).toEqual([]);
  });
  it("takes only a manifest that reads whole", async () => {
    const say = (x: unknown) => (async () => new Response(JSON.stringify(x))) as unknown as typeof fetch;
    await expect(manifest(say({ commit: "abcdef1", boards: { x: { ...build("x"), file: "../../etc/passwd" } } }))).rejects.toThrow(/does not read/);
    await expect(manifest(say({ commit: "abcdef1", boards: { x: { ...build("x"), size: 13 } } }))).rejects.toThrow(/does not read/);
    expect((await manifest(say(M))).commit).toBe("abcdef1");
  });
});

describe("the hub's requests (C-475)", () => {
  const server = makeServer({ ...DEFAULTS, database: join(mkdtempSync(join(tmpdir(), "hub-")), "c.sqlite"), savePath: null });
  const real = globalThis.fetch; let base = "";
  const post = async (path: string, body: unknown, headers = {}) => {
    const r = await real(`${base}/api/engine/${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    return { status: r.status, body: Buffer.from(await r.arrayBuffer()) };
  };
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r())); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    forgetManifest();
    vi.stubGlobal("fetch", async (u: string) => String(u).endsWith("manifest.json") ? new Response(JSON.stringify(M)) : new Response(new Uint8Array(bytes)));
  });
  afterAll(() => { vi.unstubAllGlobals(); server.close(); });
  it("gives a build only to a board it may be written to, once THE HANDS have said which never are", async () => {
    const board = on("01:02:03:04:05:06", "t-embed-0a0b0c");
    expect(JSON.parse((await post("boards/ask", { board })).body.toString()).error).toMatch(/press LOOK/);
    expect((await post("boards/build", { board })).status).toBe(403);
    const job = JSON.parse((await post("jobs", { name: "boards-look" })).body.toString()) as JOBS.Job;
    await post("next", {});
    await post("report", { id: job.id, output: 'BOARDS []\nNEVER ["24:EC:4A:52:AF:30"]\n' });
    await post("report", { id: job.id, output: "", exit: 0 });
    expect(JSON.parse((await post("boards/ask", { board })).body.toString())).toMatchObject({ env: "t-embed", commit: "abcdef1", build: { size: 12 } });
    expect((await post("boards/build", { board })).body.equals(bytes)).toBe(true);
    expect((await post("boards/build", { board: on("24:EC:4A:52:AF:30") , env: "t-embed" })).status).toBe(403);
    expect((await post("boards/ask", { board: { mac: "x" } })).status).toBe(400);
    expect((await post("boards/ask", { board }, { "x-companion-relay": "x" })).status).toBe(403);
  });
});

describe("the page's own order (C-475)", () => {
  // a board: its port says HELLO, and its chip answers esptool-js's calls; `log` is what was done to it, in order
  function bench({ said = "t-embed-0a0b0c" as string | null, macs = ["01:02:03:04:05:06"], answer = { env: "t-embed", commit: "abcdef1", build: M.boards["t-embed"] } as any, sent = bytes } = {}) {
    const log: string[] = [], writes: any[] = []; let open = false, sessions = 0;
    const port = {
      readable: null as any, getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }), setSignals: async () => {},
      open: async () => {
        if (open) throw new Error("already open");
        open = true;
        port.readable = new ReadableStream({ start(c) { if (said) c.enqueue(new TextEncoder().encode(`boot: ready\r\nHELLO daemons-companion ${said} 4 x\r\n`)); } });
      },
      close: async () => { open = false; },
    };
    class Transport { async disconnect() { open = false; } async setDTR() {} async setRTS() {} }
    class ESPLoader {
      chip: any; mac = "";
      async main() { if (open) throw new Error("the port is held"); open = true; this.mac = macs[Math.min(sessions++, macs.length - 1)];
                     this.chip = { CHIP_NAME: "ESP32-S3", readMac: async () => this.mac }; log.push("read"); }
      async detectFlashSize() { return "16MB"; }
      async writeReg(at: number) { if (at === 0x60008098) log.push("restart"); }
      async writeFlash(o: any) {
        o.fileArray.forEach((p: any, i: number) => { writes.push({ at: p.address, data: Buffer.from(p.data).toString(), md5: o.calculateMD5Hash(p.data) }); o.reportProgress(i, 1, 1); });
        expect(o.eraseAll).toBe(false); log.push("write");
      }
    }
    const f = flasher({ serial: { requestPort: async () => port, getPorts: async () => [port] }, load: async () => ({ ESPLoader, Transport }), draw() {}, pause: async () => {},
      ask: async (path: string, b: any) => { log.push(path); return path === "boards/ask" ? (typeof answer === "function" ? answer(b) : answer) : {}; },
      build: async () => new Uint8Array(sent) });
    return { f, log, writes, isOpen: () => open };
  }
  it("asks, reads and restarts the board, and writes only after a YES", async () => {
    const { f, log, writes, isOpen } = bench();
    await f.flash();                                                  // no board yet: nothing happens
    await f.connect();
    expect(f.state).toMatchObject({ step: "offer", board: { mac: "01:02:03:04:05:06", chip: "ESP32-S3", flash: 16, native: true, said: "t-embed-0a0b0c" } });
    expect(log).toEqual(["read", "restart", "boards/ask"]);
    expect([writes.length, isOpen()]).toEqual([0, false]);
    await f.flash();
    expect(f.state).toMatchObject({ step: "done", done: 1 });
    expect(log.slice(3)).toEqual(["read", "write", "restart", "boards/flashed"]);
    expect(writes.map((w) => [w.at, w.data])).toEqual([[0, "boot"], [0x8000, "part"], [0x10000, "app!"]]);
    expect(writes.map((w) => w.md5)).toEqual(M.boards["t-embed"].parts.map((p) => p.md5));
    expect(isOpen()).toBe(false);
  });
  it("writes nothing to a board the hub refuses, or to another that answers in its place", async () => {
    const no = bench({ answer: { error: "refused: NEVER_FLASH" } });
    await no.f.connect(); await no.f.flash();
    expect(no.f.state).toMatchObject({ step: "failed", error: "refused: NEVER_FLASH" });
    expect(no.log).toEqual(["read", "restart", "boards/ask"]);
    const swapped = bench({ macs: ["01:02:03:04:05:06", "0a:0b:0c:0d:0e:0f"] });
    await swapped.f.connect(); await swapped.f.flash();
    expect(swapped.f.state.error).toMatch(/another board/);
    expect(swapped.writes).toEqual([]);
    expect(swapped.log.at(-1)).toBe("restart");
  });
  it("does not touch the board when the build that came is not the one offered", async () => {
    const { f, log } = bench({ sent: Buffer.from("bootpartAPP!") });
    await f.connect(); await f.flash();
    expect(f.state.error).toMatch(/not the one offered/);
    expect(log).toEqual(["read", "restart", "boards/ask"]);
  });
  it("asks which board a silent one is", async () => {
    const { f, log } = bench({ said: null, answer: (b: any) => b.env ? { env: b.env, commit: "abcdef1", build: M.boards["t-embed"] } : { error: "name it", choose: ["t-embed"] } });
    vi.useFakeTimers();
    const went = f.connect(); await vi.advanceTimersByTimeAsync(9000); await went;
    vi.useRealTimers();
    expect(f.state).toMatchObject({ step: "choose", choose: ["t-embed"] });
    await f.name("t-embed");
    expect(f.state.step).toBe("offer");
    expect(log).not.toContain("write");
  });
  it("comes with the esptool-js it was written for", async () => {
    // @ts-expect-error -- a vendored bundle
    const js = await import("../admin/vendor/esptool-js.js");
    for (const m of ["main", "detectFlashSize", "writeReg", "writeFlash"]) expect(typeof js.ESPLoader.prototype[m]).toBe("function");
    for (const m of ["disconnect", "setDTR", "setRTS"]) expect(typeof js.Transport.prototype[m]).toBe("function");
    expect(readFileSync(join(root, "server/admin/sw.js"), "utf8")).toContain('"flash.js"');
  });
});
