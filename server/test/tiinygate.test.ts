// C-818: seer's gate reads how the Tiiny is over SSH -- here a stand-in ssh, LiteLLM and Tiiny, never the real ones
import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const GATE = join(__dirname, "..", "..", "seer", "tiiny-voice", "tiiny_voice_stream.py");
const WELL = "temp 55000\ntemp 57400\nmem 24885248\nup 54022.77\ndisk / 4009984\ndisk /data 672620544\nunits_ok\n";
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

const dir = mkdtempSync(join(tmpdir(), "gate-")), says = join(dir, "says"), asked = join(dir, "asked");
let modelsUp = true;
const lite = createServer((q, r) => { r.statusCode = q.headers.authorization === "Bearer good" ? 200 : 401; r.end("{}"); });
const tiiny = createServer((q, r) => {
  if (!modelsUp || q.url !== "/api/v1/models/npu/status") { r.statusCode = 500; return r.end("{}"); }
  r.end(JSON.stringify({ npu_used: 8, models: [{ model_id: "Qwen/Voice", npu_usage: 8, status: "running" }] }));
});
const gates: ChildProcess[] = [];
let litePort = 0;
// a gate of its own for each test, since a reading is kept for half a minute
async function gate(): Promise<string> {
  const probe = createServer(), port = await listen(probe);
  await new Promise((r) => probe.close(r));
  const p = spawn("python3", [GATE], { stdio: "ignore", env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TIINY_VOICE_PORT: String(port),
    TIINY_VOICE_LITELLM: `http://127.0.0.1:${litePort}`, TIINY_VOICE_CONFIG: join(dir, "litellm.yaml"), TIINY_SSH: "tiiny",
    TIINY_NATIVE: "http://127.0.0.1:9" } });   // its other name may not resolve: what is loaded is asked by the name its voice uses
  gates.push(p);
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${url}/health`)).ok) return url; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 50)); }
  throw new Error("the gate did not start");
}
const read = (url: string, key = "good") => fetch(`${url}/tiiny/health`, { headers: { authorization: `Bearer ${key}` } });

beforeAll(async () => {
  litePort = await listen(lite);
  const t = await listen(tiiny);
  writeFileSync(join(dir, "litellm.yaml"), `model_list:\n  - model_name: tiiny-voice\n    litellm_params:\n      model: openai/v\n      api_base: http://127.0.0.1:${t}/v1\n      api_key: k\n`);
  writeFileSync(join(dir, "ssh"), `#!/bin/sh\necho "$@" >> "${asked}"\ncat >/dev/null\ncat "${says}"\n`);
  chmodSync(join(dir, "ssh"), 0o755);
});
afterAll(() => { gates.forEach((g) => g.kill()); lite.close(); tiiny.close(); rmSync(dir, { recursive: true, force: true }); });

describe("C-818: GET /tiiny/health", () => {
  it("gives the hottest part, what is free, and what is loaded; and asks once in half a minute", async () => {
    writeFileSync(says, WELL); writeFileSync(asked, "");
    const url = await gate(), r = await read(url);
    expect(r.status).toBe(200);
    const v = await r.json();
    expect(v).toMatchObject({ tempC: 57, memFreeMB: 24302, upS: 54022, rootFreeMB: 3916, dataFreeMB: 656856, failed: [], loaded: [{ id: "Qwen/Voice", npu: 8 }] });
    expect(Math.abs(Date.now() - Date.parse(v.at))).toBeLessThan(10_000);
    expect((await (await read(url)).json()).at).toBe(v.at);
    expect(readFileSync(asked, "utf8").trim().split("\n")).toHaveLength(1);
    expect(readFileSync(asked, "utf8")).toContain("BatchMode=yes");   // never waits for a password
  }, 20_000);
  it("asks for a key", async () => {
    writeFileSync(says, WELL);
    expect((await read(await gate(), "bad")).status).toBe(401);
  }, 20_000);
  it("names a failed service", async () => {
    writeFileSync(says, WELL + "failed kb.service\n");
    expect((await (await read(await gate())).json()).failed).toEqual(["kb.service"]);
  }, 20_000);
  it("gives no reading for a partial one, and does not keep the failure", async () => {
    const url = await gate();
    for (const part of ["", "temp 57000\n", WELL.replace("units_ok\n", ""), WELL.replace("mem 24885248", "mem lots")]) {
      writeFileSync(says, part);
      expect((await read(url)).status, JSON.stringify(part)).toBe(502);
    }
    writeFileSync(says, WELL);
    expect((await read(url)).status).toBe(200);
  }, 20_000);
  it("still reads when the Tiiny's models cannot be asked", async () => {
    writeFileSync(says, WELL); modelsUp = false;
    expect((await (await read(await gate())).json()).loaded).toBeNull();
    modelsUp = true;
  }, 20_000);
});
