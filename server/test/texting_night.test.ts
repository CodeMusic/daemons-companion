// TEXTING (docs/TEXTING.md 3.3): the hub's own night reads the day's texts. The server is made as the hub makes it, a
// stand-in Tiiny answers, and the night's first run -- scheduled four minutes after the start -- is called at once.
// On a synthetic save, never the user's own.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { Texts } from "../src/shared/texts.js";
import { memoryDue } from "../src/psyche/memory.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "texting-night-"));
const savePath = join(dir, "copy.sav"), database = join(dir, "c.db");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7,
  slots: [{ counter: 1, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5, away: true }] }, { counter: 0, party: [] }] }));

// the stand-in Tiiny: a list of models when asked, YESTERDAY when the night asks, a word otherwise; keeps every chat
const asked: any[] = [];
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    const j = b ? JSON.parse(b) : null;
    if (j) asked.push(j);
    const night = j?.messages?.[0]?.content?.includes("YESTERDAY");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: [{ id: "fake" }] }
      : { choices: [{ message: { role: "assistant", content: night ? "YESTERDAY: You told your trainer you slept like a stone." : "OK" } }] }));
  });
});

// the night is scheduled four minutes after the start; caught here, to be run at once
const FOUR = 4 * 60_000, later: (() => void)[] = [];
const realTimeout = globalThis.setTimeout;
let server: ReturnType<typeof makeServer>;
let base = "";

beforeAll(async () => {
  await new Promise<void>((r) => tiiny.listen(0, "127.0.0.1", () => r()));
  const s = new Store(database), t = new Texts(s), due = memoryDue(null, new Date())!;
  s.setSetting("tiiny.url", `http://127.0.0.1:${(tiiny.address() as AddressInfo).port}/v1`);
  s.setSetting("tiiny.model", "fake");
  s.setSetting("tiiny.quick", "fake");
  t.trust("+1 555 0100");
  const inDay = new Date(due.from.getTime() + 3600_000);
  t.keep(99, "+1 555 0100", "+1 555 0100", "did you sleep?", "like a stone on the lake", false, inDay);
  t.keep(99, "friend@example.com", "friend@example.com", "a guest's secret", "hello", true, inDay);
  globalThis.setTimeout = ((fn: () => void, ms?: number, ...a: unknown[]) => {
    if (ms === FOUR) later.push(fn);
    return realTimeout(fn, ms, ...a);
  }) as typeof setTimeout;
  try { server = makeServer({ ...DEFAULTS, database, savePath, edition: "CONTEXT" as const }); }
  finally { globalThis.setTimeout = realTimeout; }
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await fetch(`${base}/api/talk/check`, { method: "POST" });   // the Tiiny seen answering
});
afterAll(() => { server.close(); tiiny.close(); });

describe("the night reads the day's texts", () => {
  it("hands the night the trainer's texts with its daemon, and a guest's only as a count", async () => {
    expect(later.length).toBeGreaterThan(0);
    for (const f of later) try { f(); } catch { /* another four-minute job */ }
    const deadline = Date.now() + 10_000;
    let night: any;
    while (!(night = asked.find((j) => j.messages?.[0]?.content?.includes("YESTERDAY"))) && Date.now() < deadline)
      await new Promise((r) => realTimeout(r, 50));
    expect(night).toBeTruthy();
    const material = night.messages.at(-1).content as string;
    expect(material).toContain(`Your trainer wrote to you by text once: they wrote "did you sleep?" and you answered "like a stone on the lake"`);
    expect(material).toContain("Someone who is not your trainer wrote to you once.");
    expect(material).not.toContain("a guest's secret");
  });
});
