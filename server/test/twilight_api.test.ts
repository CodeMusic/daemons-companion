// C-562: a TWILIGHT drift asked of a mind through REVERIE's MAKE -- told where to begin; and when what it says is no
// drift, TWILIGHT itself is chosen, never another. On a synthetic save, with a stand-in Tiiny.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "twilight-api-")), savePath = join(dir, "copy.sav");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7,
  slots: [{ counter: 1, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, away: true }] }, { counter: 0, party: [] }] }));
const asks: string[] = [];
let says = "";
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    if (req.url?.endsWith("/chat/completions")) asks.push(JSON.parse(b).messages.at(-1).content);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: [{ id: "fake" }] } : { choices: [{ message: { content: says } }] }));
  });
});
const server = makeServer({ ...DEFAULTS, database: join(dir, "c.db"), savePath, edition: "CONTEXT" as const, talk: { url: "http://127.0.0.1:9/webhook", secretEnv: "NONE" } });
let base = "";
const read = async (p: string, b?: object) =>
  (await fetch(base + p, b ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) } : {})).json();
beforeAll(async () => {
  await new Promise<void>((r) => tiiny.listen(0, "127.0.0.1", () => r()));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await read("/api/talk/settings", { provider: "tiiny", tiiny: { url: `http://127.0.0.1:${(tiiny.address() as AddressInfo).port}/v1`, model: "fake", quick: "fake" } });
});
afterAll(() => { server.close(); tiiny.close(); });

it("chooses TWILIGHT when the mind's answer is no drift", async () => {
  says = "I would rather not.";
  const m = await read("/api/reverie/make", { side: "you", kind: "sleep", twilight: 14 });
  expect(m).toMatchObject({ chosen: "twilight", wrote: false });
  expect(asks.at(-1)).toMatch(/begin at 14 Hz/);
  expect((await read("/api/drifts")).chosen).toBe("twilight");
});
it("keeps the drift a mind writes, and never asks it to begin outside the bounds", async () => {
  says = '{"name":"LOW LANTERN","line":"Down by lamplight.","minutes":20,"scenes":[{"atSec":0,"beatHz":18},{"atSec":600,"beatHz":7},{"atSec":1200,"beatHz":10}]}';
  const m = await read("/api/reverie/make", { side: "you", kind: "sleep", twilight: 900 });
  expect(m).toMatchObject({ wrote: true, name: "LOW LANTERN" });
  expect(m.chosen).toMatch(/^made-/);
  expect(asks.at(-1)).toMatch(/begin at 18 Hz/);
});
it("asked for no TWILIGHT, a sleep drift falls back as it always did", async () => {
  says = "no";
  expect((await read("/api/reverie/make", { side: "you", kind: "sleep" })).chosen).toBe("the-long-fall");
  expect(asks.at(-1)).not.toMatch(/begin at/);
});
