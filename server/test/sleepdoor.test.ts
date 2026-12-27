// C-843: the music door makes a song by the Tiiny model the hub names, and never loads ACE-Step over the night set --
// here a stand-in LiteLLM and gate, never the real ones
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DOOR = join(__dirname, "..", "..", "seer", "sleep-sounds", "sleep_sounds.py");
const ACE = "ACE-Step/AceStep-XL-Turbo", SONGGEN = "tencent/SongGeneration-v2-large";
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

// a second of silence, as the Tiiny answers: a WAV in base64
const wav = (() => {
  const n = 8000, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  return b.toString("base64");
})();

const status: Record<string, string> = {};
const asked: string[] = [], made: { model: string; config: any }[] = [];
let busy = 0;   // the Tiiny answers 429 this many times first
const lite = createServer((q, r) => { r.statusCode = q.headers.authorization === "Bearer good" ? 200 : 401; r.end("{}"); });
const gate = createServer((q, r) => {
  let body = "";
  q.on("data", (c) => { body += c; });
  q.on("end", () => {
    asked.push(`${q.method} ${q.url}`);
    if (q.url === "/tiiny/models") return r.end(JSON.stringify({ data: Object.entries(status).map(([id, s]) => ({ id, status: s })) }));
    if (q.url === "/v1/music/generate" && busy > 0) { busy--; r.statusCode = 429; return r.end(JSON.stringify({ error: { message: "busy" } })); }
    if (q.url === "/v1/music/generate") { made.push(JSON.parse(body)); return r.end(JSON.stringify({ audio_data: wav, success: true })); }
    r.end("{}");
  });
});
let door: ChildProcess, url = "";
const ask = (b: object) => fetch(`${url}/v1/sleep/make`, { method: "POST", headers: { authorization: "Bearer good", "content-type": "application/json" }, body: JSON.stringify(b) });
async function done(job: string): Promise<{ state: string; error?: string; where?: string }> {
  for (let i = 0; i < 200; i++) {
    const j = await (await fetch(`${url}/v1/sleep/job/${job}`, { headers: { authorization: "Bearer good" } })).json() as { state: string };
    if (j.state === "done" || j.state === "failed") return j;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("the job did not end");
}

beforeAll(async () => {
  const litePort = await listen(lite), gatePort = await listen(gate);
  const probe = createServer(), port = await listen(probe);
  await new Promise((r) => probe.close(r));
  door = spawn("python3", [DOOR], { stdio: "ignore", env: { ...process.env, SLEEP_SOUNDS_PORT: String(port),
    SLEEP_SOUNDS_LITELLM: `http://127.0.0.1:${litePort}`, SLEEP_SOUNDS_GATE: `http://127.0.0.1:${gatePort}`,
    SLEEP_SOUNDS_ACE: "http://127.0.0.1:9", SLEEP_SOUNDS_BUSY_RETRY_S: "0.05", SLEEP_SOUNDS_OUT: mkdtempSync(join(tmpdir(), "door-")) } });
  url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { await fetch(`${url}/v1/sleep/job/x`); return; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 50)); }
  throw new Error("the door did not start");
});
afterAll(() => { door?.kill(); lite.close(); gate.close(); });

describe("C-843: the music door by night", () => {
  it("makes a song by SongGeneration when the hub names it, its tempo and key in the caption", async () => {
    Object.assign(status, { [ACE]: "downloaded", [SONGGEN]: "running" });
    const { job } = await (await ask({ song: true, caption: "warm folk", lyrics: "[verse]\nhi", seconds: 60, bpm: 96, keyscale: "G major", tiiny: SONGGEN, here: false })).json() as { job: string };
    expect(await done(job)).toMatchObject({ state: "done", where: "the Tiiny's night model" });
    expect(made.at(-1)).toEqual({ model: SONGGEN, config: { lyrics: "[verse]\nhi", caption: "warm folk, 96 bpm, G major", seconds_total: 60 } });
  });
  it("waits out a busy Tiiny, and makes a sleep piece by SongGeneration when the hub names it", async () => {
    Object.assign(status, { [ACE]: "downloaded", [SONGGEN]: "running" });
    busy = 2;
    const { job } = await (await ask({ caption: "rain", seconds: 120, bpm: 60, keyscale: "D major", tiiny: SONGGEN, here: false })).json() as { job: string };
    expect(await done(job)).toMatchObject({ state: "done", where: "the Tiiny's night model" });
    expect(busy).toBe(0);
    expect(made.at(-1)).toEqual({ model: SONGGEN, config: { lyrics: "[Instrumental]", caption: "rain, 60 bpm, D major", seconds_total: 120, generation_type: "bgm" } });
  });
  it("C-849: softens an ambient piece's voice under the mix when asked", async () => {
    Object.assign(status, { [ACE]: "downloaded", [SONGGEN]: "running" });
    const { job } = await (await ask({ caption: "snow", seconds: 120, bpm: 56, keyscale: "C major", tiiny: SONGGEN, here: false, under: true })).json() as { job: string };
    expect(await done(job)).toMatchObject({ state: "done", under: true });
  });
  it("fails a night song when SongGeneration is not loaded, and loads nothing", async () => {
    Object.assign(status, { [ACE]: "running", [SONGGEN]: "downloaded" });
    const n = made.length;
    const { job } = await (await ask({ song: true, caption: "folk", lyrics: "[verse]\nhi", tiiny: SONGGEN })).json() as { job: string };
    expect(await done(job)).toMatchObject({ state: "failed", error: expect.stringMatching(/not loaded/) });
    expect(made.length).toBe(n);
    expect(asked.some((a) => /\/start$/.test(a))).toBe(false);
  });
  it("never loads ACE-Step while SongGeneration runs: a sleep piece then goes to this machine's own", async () => {
    Object.assign(status, { [ACE]: "downloaded", [SONGGEN]: "running" });
    const n = made.length;
    const { job } = await (await ask({ caption: "rain", seconds: 60 })).json() as { job: string };
    expect(await done(job)).toMatchObject({ state: "failed", error: "ACE-Step did not take it" });   // no ACE-Step here in the test
    expect(made.length).toBe(n);
    expect(asked.some((a) => /\/start$/.test(a))).toBe(false);
  });
});
