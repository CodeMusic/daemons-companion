// TEXTING's door on the hub (docs/TEXTING.md 3): the key in the address, who can be texted, a message through the
// switchboard to a stand-in Tiiny, and never through the relay. On a synthetic save, never the user's own.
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
import { WHERE_LINE } from "../src/damagotchi/textself.js";
import { buildSave } from "./build_save.js";

const dir = mkdtempSync(join(tmpdir(), "texting-api-"));
const savePath = join(dir, "copy.sav"), database = join(dir, "c.db");
writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7,
  slots: [{ counter: 1, party: [{ personality: 99, otId: 7, species: 1, nickname: "PIP", level: 5 }] }, { counter: 0, party: [] }] }));

// the stand-in Tiiny: answers every chat with "hello from the lake", and keeps what it was asked
const asked: any[] = [];
const tiiny = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c)).on("end", () => {
    if (req.url?.endsWith("/chat/completions")) asked.push(JSON.parse(b));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: [{ id: "fake" }] }
      : { choices: [{ message: { role: "assistant", content: "hello from the lake" } }] }));
  });
});
const server = makeServer({ ...DEFAULTS, database, savePath, edition: "CONTEXT" as const });
let base = "";

beforeAll(async () => {
  await new Promise<void>((r) => tiiny.listen(0, "127.0.0.1", () => r()));
  const s = new Store(database);
  s.setSetting("tiiny.url", `http://127.0.0.1:${(tiiny.address() as AddressInfo).port}/v1`);
  s.setSetting("tiiny.model", "fake");
  s.setSetting("tiiny.quick", "fake");
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); tiiny.close(); });

const post = (p: string, b: unknown, h: Record<string, string> = {}) =>
  fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) });

describe("the texting door", () => {
  it("is found only by its key, and never through the relay", async () => {
    const { path } = await post("/api/text/settings", { trainer: "+1 555 0100" }).then((r) => r.json());
    expect(path).toMatch(/^\/text\/[A-Za-z0-9_-]{16,}$/);
    expect((await fetch(`${base}/text/not-the-key-at-all-x/who`)).status).toBe(404);
    expect((await fetch(`${base}${path}/who`, { headers: { "x-companion-relay": "anything" } })).status).toBe(404);
    expect((await post("/api/text/settings", {}, { "x-companion-relay": "anything" })).status).toBe(403);
  });
  it("says who can be texted, from the save copy", async () => {
    const { path } = await fetch(`${base}/api/text/settings`).then((r) => r.json());
    const who = await fetch(`${base}${path}/who`).then((r) => r.json());
    expect(who.daemons).toEqual([expect.objectContaining({ name: "pip", nickname: "PIP", kind: "party" })]);
  });
  it("carries a message to the daemon brought in, and its answer back word for word", async () => {
    const { path } = await fetch(`${base}/api/text/settings`).then((r) => r.json());
    const msg = (text: string) => post(`${path}/message`, { from: "+1 555 0100", text }).then((r) => r.json());
    expect(await msg("what's up?")).toEqual({ route: "daemons" });
    expect(await msg("talk to pip")).toMatchObject({ note: "PIP is here." });
    expect(await msg("what did you do today?")).toMatchObject({ route: "here", guest: false,
      answers: [{ daemon: "pip", nickname: "PIP", kind: "party", answer: "hello from the lake" }] });
    const system = asked.at(-1).messages[0].content as string;
    expect(system).toContain("You are PIP");
    expect(system).toContain(WHERE_LINE.party);
    expect(asked.at(-1).model).toBe("fake");
  });
  it("refuses a message without a sender or words", async () => {
    const { path } = await fetch(`${base}/api/text/settings`).then((r) => r.json());
    expect((await post(`${path}/message`, { text: "hi" })).status).toBe(400);
  });
  it("cannot write, read or forget the app's own conversation (C-795)", async () => {
    const { path } = await fetch(`${base}/api/text/settings`).then((r) => r.json()), s = new Store(database), texts = new Texts(s);
    const kept = () => (s.db.prepare("SELECT said FROM texts ORDER BY id").all() as { said: string }[]).map((r) => r.said);
    s.db.exec("DELETE FROM texts");
    texts.keep(99, "app", "app", "in the app", "yes");
    texts.keep(99, "+1 555 0100", "+1 555 0100", "by text", "yes");
    for (const from of ["app", " APP "]) {
      expect((await post(`${path}/forget`, { daemon: "pip", from })).status).toBe(400);
      expect((await post(`${path}/message`, { from, text: "hi" })).status).toBe(400);
    }
    expect(kept()).toEqual(["in the app", "by text"]);
    await post(`${path}/message`, { from: "+1 555 0100", chat: "app", text: "talk to pip" });
    await post(`${path}/message`, { from: "+1 555 0100", chat: "app", text: "what did I say?" });
    expect(JSON.stringify(asked.at(-1).messages)).not.toContain("in the app");
    expect(await post(`${path}/forget`, { daemon: "pip", from: "+1 555 0100" }).then((r) => r.json())).toEqual({ forgot: 2 });
    texts.keep(99, "+1 555 0101", "+1 555 0101", "another's", "yes");
    expect(await post(`${path}/forget`, { daemon: "pip" }).then((r) => r.json())).toEqual({ forgot: 1 });
    expect(kept()).toEqual(["in the app"]);
    expect(await post("/api/chat/forget", { daemon: 99 }).then((r) => r.json())).toMatchObject({ forgot: 1 });
    expect(kept()).toEqual([]);
  });
});
