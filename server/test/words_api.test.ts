// C-572: a body's daemon learns from what is said to it, and only there; its words are read with the body's own key. On a
// synthetic save, with a stand-in Tiiny.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "words-api-")), savePath = join(dir, "copy.sav");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7,
  slots: [{ counter: 1, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, away: true }] }, { counter: 0, party: [] }] }));
const systems: string[] = [];
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    if (req.url?.endsWith("/chat/completions")) systems.push(JSON.parse(b).messages[0].content);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: [{ id: "fake" }] } : { choices: [{ message: { content: "More ball, yes!" } }] }));
  });
});
const server = makeServer({ ...DEFAULTS, database: join(dir, "c.db"), savePath, edition: "CONTEXT" as const, talk: { url: "http://127.0.0.1:9/webhook", secretEnv: "NONE" } });
let base = "", key: Record<string, string> = {};
const call = (p: string, b?: object, h: Record<string, string> = {}) =>
  fetch(base + p, b ? { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) } : { headers: h });
const read = async (p: string, b?: object, h = key) => (await call(p, b, h)).json();
beforeAll(async () => {
  await new Promise<void>((r) => tiiny.listen(0, "127.0.0.1", () => r()));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await call("/api/talk/settings", { provider: "tiiny", tiiny: { url: `http://127.0.0.1:${(tiiny.address() as AddressInfo).port}/v1`, model: "fake", quick: "fake" } });
  const { code } = await read("/api/pair/code", {}, {});
  key = { authorization: `Bearer ${(await read("/api/pair", { code, name: "Rex", only: "body", device: "pidog-a1b2c3" }, {})).token}` };
});
afterAll(() => { server.close(); tiiny.close(); });

it("learns a word it is taught, says it is still learning, and keeps the line it said", async () => {
  expect((await read("/api/ai/talk", { text: "say ball", speak: false })).answer).toBe("More ball, yes!");
  expect(systems.at(-1)).toMatch(/still learning to speak.*pip, yes/);
  const w = await read("/api/self/words");
  expect(w.stage).toBe("words");
  expect(w.words).toContain("ball");
  expect(w.say[0]).toEqual({ line: "More ball, yes!", ready: false });
  expect((await read("/api/self")).text).toContain(w.line);
});
it("keeps a word it tried, or lets it go", async () => {
  expect((await read("/api/self/words", { word: "Lake", how: "tried" })).words).toContain("lake");
  expect((await read("/api/self/words", { word: "lake", how: "tried", keep: false })).words).not.toContain("lake");
  for (const b of [{ word: "two words", how: "shown" }, { word: "lake", how: "found" }, {}]) expect((await call("/api/self/words", b, key)).status).toBe(400);
});
it("gives out no sound that is not made, or not its own", async () => {
  for (const line of ["ball", "nothing of mine", "../../c.db"]) expect((await call(`/api/self/said?line=${encodeURIComponent(line)}`, undefined, key)).status).toBe(404);
});
it("speaks freely on anything else, and learns nothing there", async () => {
  const before = (await read("/api/self/words")).words;
  await read("/api/ai/talk", { text: "say lantern", speak: false }, {});
  expect(systems.at(-1)).not.toMatch(/learning to speak/);
  expect((await read("/api/self", undefined, {})).text).not.toMatch(/learning to speak/);
  expect((await read("/api/self/words")).words).toEqual(before);
});
