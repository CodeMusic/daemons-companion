// C-781, C-571: a talk kept at home never reaches n8n as one the cloud may answer, and a body's key cannot choose a paid mind.
// A stand-in Tiiny that fails, and a stand-in n8n that keeps what it was sent.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "home-talk-")), savePath = join(dir, "copy.sav");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7,
  slots: [{ counter: 1, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, away: true }] }, { counter: 0, party: [] }] }));
const sent: any[] = [];
const n8n = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    if (req.url?.includes("daemon/talk")) sent.push(JSON.parse(b));
    const tiiny = req.url?.startsWith("/v1");
    res.writeHead(tiiny && !req.url!.endsWith("/models") ? 503 : 200, { "content-type": "application/json" });
    res.end(JSON.stringify(tiiny ? { data: [{ id: "fake" }] } : { answer: "Hello.", provider: "local" }));
  });
});
let server: ReturnType<typeof makeServer>, base = "";
const read = async (p: string, b: object, h: Record<string, string> = {}) =>
  (await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) })).json();
beforeAll(async () => {
  process.env.HOME_TALK_SECRET = "x";
  await new Promise<void>((r) => n8n.listen(0, "127.0.0.1", () => r()));
  const there = `http://127.0.0.1:${(n8n.address() as AddressInfo).port}`;
  server = makeServer({ ...DEFAULTS, database: join(dir, "c.db"), savePath, edition: "CONTEXT" as const, talk: { url: `${there}/webhook`, secretEnv: "HOME_TALK_SECRET" } });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await read("/api/talk/settings", { provider: "tiiny", tiiny: { url: `${there}/v1`, model: "fake", quick: "fake" } });
});
afterAll(() => { server.close(); n8n.close(); });

it("kept at home, n8n is asked for its own model only, whatever failed first", async () => {
  for (const provider of ["tiiny", "module", "auto", "openrouter"]) {
    sent.length = 0;
    await read("/api/ai/talk", { text: "my secret", speak: false, ring: "home", provider });
    expect(sent.length, provider).toBeGreaterThan(0);
    expect(sent.map((s) => s.provider).every((p) => p === "local"), provider).toBe(true);
  }
  sent.length = 0;
  await read("/api/ai/talk", { text: "hello", speak: false });
  expect(sent[0].provider).toBe("auto");
});
it("a body's key cannot choose the paid mind", async () => {
  const { code } = await read("/api/pair/code", {});
  const key = { authorization: `Bearer ${(await read("/api/pair", { code, name: "Rex", only: "body", device: "pidog-a1b2c3" })).token}` };
  sent.length = 0;
  await read("/api/ai/talk", { text: "hi", speak: false, provider: "openrouter" }, key);
  expect(sent.map((s) => s.provider)).not.toContain("openrouter");
  expect(sent.length).toBeGreaterThan(0);
});
