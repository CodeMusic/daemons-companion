// C-818: tiiny_read.sh reads how the Tiiny is over SSH into a file, and the gate gives it -- here a stand-in ssh, LiteLLM
// and Tiiny, never the real ones
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const GATE = join(__dirname, "..", "..", "seer", "tiiny-voice", "tiiny_voice_stream.py");
const READ = join(__dirname, "..", "..", "seer", "tiiny-voice", "tiiny_read.sh");
const WELL = "temp 55000\ntemp 57400\nmem 24885248\nup 54022.77\ndisk / 4009984\ndisk /data 672620544\nunits_ok\n";
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

const dir = mkdtempSync(join(tmpdir(), "gate-")), says = join(dir, "says"), asked = join(dir, "asked"), file = join(dir, "health.txt");
let modelsUp = true;
const lite = createServer((q, r) => { r.statusCode = q.headers.authorization === "Bearer good" ? 200 : 401; r.end("{}"); });
const tiiny = createServer((q, r) => {
  if (modelsUp && q.url === "/api/v1/models/") return r.end(JSON.stringify({ models: [{ model_id: "Qwen/Voice" }] }));
  if (!modelsUp || q.url !== "/api/v1/models/npu/status") { r.statusCode = 500; return r.end("{}"); }
  r.end(JSON.stringify({ npu_used: 8, models: [{ model_id: "Qwen/Voice", npu_usage: 8, status: "running" }] }));
});
const gates: ChildProcess[] = [];
let litePort = 0, logged = "";
async function gate(native: string | null = "http://127.0.0.1:9", config = join(dir, "litellm.yaml")): Promise<string> {
  const probe = createServer(), port = await listen(probe);
  await new Promise((r) => probe.close(r));
  const p = spawn("python3", [GATE], { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TIINY_VOICE_PORT: String(port),
    TIINY_VOICE_LITELLM: `http://127.0.0.1:${litePort}`, TIINY_VOICE_CONFIG: config, TIINY_HEALTH_FILE: file,
    ...(native === null ? {} : { TIINY_NATIVE: native }) } });   // its other name may not resolve: what is loaded is asked by the name its voice uses
  gates.push(p);
  p.stderr?.on("data", (b: Buffer) => { logged += b.toString(); });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${url}/health`)).ok) return url; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 50)); }
  throw new Error("the gate did not start");
}
const read = (url: string, key = "good") => fetch(`${url}/tiiny/health`, { headers: { authorization: `Bearer ${key}` } });

beforeAll(async () => {
  litePort = await listen(lite);
  const t = await listen(tiiny);
  writeFileSync(join(dir, "litellm.yaml"), `model_list:\n  - model_name: tiiny-voice\n    litellm_params:\n      model: openai/v\n      api_base: http://127.0.0.1:${t}/v1\n      api_key: k\n`);
  writeFileSync(join(dir, "ssh"), `#!/bin/sh\necho "$@" >> "${asked}"\ncat >/dev/null\n[ -s "${says}" ] || { echo "connect to host tiiny: No route to host" >&2; exit 255; }\ncat "${says}"\n`);
  chmodSync(join(dir, "ssh"), 0o755);
});
afterAll(() => { gates.forEach((g) => g.kill()); lite.close(); tiiny.close(); rmSync(dir, { recursive: true, force: true }); });

const readOnce = () => spawnSync("/bin/sh", [READ, "--once"], { encoding: "utf8",
  env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TIINY_SSH: "tiiny", TIINY_HEALTH_FILE: file } });

describe("C-818: tiiny_read.sh", () => {
  it("writes what the Tiiny says, asking without a password", () => {
    rmSync(file, { force: true }); writeFileSync(says, WELL); writeFileSync(asked, "");
    expect(readOnce().status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(WELL);
    expect(readFileSync(asked, "utf8")).toContain("BatchMode=yes");
  });
  it("keeps the last reading and says why when the Tiiny cannot be reached", () => {
    writeFileSync(file, WELL); writeFileSync(says, "");
    const r = readOnce();
    expect(r.stdout).toContain("no reading of the Tiiny: connect to host tiiny: No route to host");
    expect(readFileSync(file, "utf8")).toBe(WELL);
    expect(existsSync(`${file}.tmp`) || existsSync(`${file}.err`)).toBe(false);
  });
});

describe("C-818: GET /tiiny/health", () => {
  it("gives the hottest part, what is free, what is loaded, and when it was read", async () => {
    writeFileSync(file, WELL);
    const url = await gate(), r = await read(url);
    expect(r.status).toBe(200);
    const v = await r.json();
    expect(v).toMatchObject({ tempC: 57, memFreeMB: 24302, upS: 54022, rootFreeMB: 3916, dataFreeMB: 656856, failed: [], loaded: [{ id: "Qwen/Voice", npu: 8 }] });
    expect(Math.abs(Date.now() - Date.parse(v.at))).toBeLessThan(10_000);
  }, 20_000);
  it("asks for a key", async () => {
    writeFileSync(file, WELL);
    expect((await read(await gate(), "bad")).status).toBe(401);
  }, 20_000);
  it("names a failed service", async () => {
    writeFileSync(file, WELL + "failed kb.service\n");
    expect((await (await read(await gate())).json()).failed).toEqual(["kb.service"]);
  }, 20_000);
  it("gives no reading for a partial, old or missing one", async () => {
    const url = await gate();
    for (const part of ["", "temp 57000\n", WELL.replace("units_ok\n", ""), WELL.replace("mem 24885248", "mem lots")]) {
      writeFileSync(file, part);
      expect((await read(url)).status, JSON.stringify(part)).toBe(502);
    }
    writeFileSync(file, WELL);
    const old = Date.now() / 1000 - 180;
    utimesSync(file, old, old);
    expect((await read(url)).status).toBe(502);
    rmSync(file);
    expect((await read(url)).status).toBe(502);
    writeFileSync(file, WELL);
    expect((await read(url)).status).toBe(200);
  }, 20_000);
  it("still reads when the Tiiny's models cannot be asked", async () => {
    writeFileSync(file, WELL); modelsUp = false;
    expect((await (await read(await gate())).json()).loaded).toBeNull();
    modelsUp = true;
  }, 20_000);
});

describe("the Tiiny's own routes", () => {
  it("are asked by the name its voice uses, unless TIINY_NATIVE names another", async () => {
    const url = await gate(null);
    const r = await fetch(`${url}/tiiny/models`, { headers: { authorization: "Bearer good" } });
    expect(r.status).toBe(200);
    expect((await r.json()).models[0].model_id).toBe("Qwen/Voice");
  }, 20_000);
});

describe("C-830: the gate says in its log why the Tiiny's voice failed", () => {
  it("names the failure and how long it took, and answers 502", async () => {
    const closed = join(dir, "closed.yaml");
    writeFileSync(closed, "model_list:\n  - model_name: tiiny-voice\n    litellm_params:\n      model: openai/v\n      api_base: http://127.0.0.1:9/v1\n      api_key: k\n");
    const url = await gate(undefined, closed);
    logged = "";
    const r = await fetch(`${url}/v1/audio/speech`, { method: "POST", headers: { authorization: "Bearer good", "content-type": "application/json" },
      body: JSON.stringify({ model: "tiiny-voice", input: "Hello.", stream: true, response_format: "pcm" }) });
    expect(r.status).toBe(502);
    await new Promise((ok) => setTimeout(ok, 100));
    expect(logged).toMatch(/the Tiiny failed before it answered after \d+\.\d s: ConnectionRefusedError/);
  }, 20_000);
});
