// CALLOW SCHOOL stage 4: /api/ai/school -- a teacher's words in the house style, read into what the site keeps. A fake
// local cloud stands in for the Tiiny: what it is handed carries the recipe, and what it answers comes back read.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null, talk: { url: "http://10.255.255.1:5678/webhook", secretEnv: "NONE" } });
let port = 0;
beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r())); port = (server.address() as AddressInfo).port; });
afterAll(() => server.close());
const post = (p: string, body: unknown = {}) =>
  fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("CALLOW SCHOOL's teacher", () => {
  it("asks for a daemon and a known ask, and closes the chat during an exam", async () => {
    expect((await post("/api/ai/school", { species: 255 })).status).toBe(400);
    expect((await post("/api/ai/school", { species: 255, ask: "gossip" })).status).toBe(400);
    expect((await post("/api/ai/school", { species: 255, ask: "syllabus" })).status).toBe(400);
    expect((await post("/api/ai/school", { species: 255, ask: "chat", exam: true })).status).toBe(409);
  });

  it("hands the thinker the house recipe, and reads its answer", async () => {
    const asked: { messages: { role: string; content: string }[] }[] = [];
    let reply = "";
    const cloud = createServer((req, res) => {
      let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
        if (req.url?.endsWith("/chat/completions")) asked.push(JSON.parse(b));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(req.url?.endsWith("/models") ? { data: [{ id: "big" }] } : { choices: [{ message: { content: reply } }] }));
      });
    });
    await new Promise<void>((r) => cloud.listen(0, "127.0.0.1", () => r()));
    const set = (tiiny: object) => post("/api/talk/settings", { tiiny });
    try {
      await set({ url: `http://127.0.0.1:${(cloud.address() as AddressInfo).port}/v1`, model: "big", quick: "big" });
      reply = "MODULE: Roots\nLESSON: Taproots\nMODULE: Leaves\nLESSON: Green";
      const s = await (await post("/api/ai/school", { species: 255, ask: "syllabus", subject: "trees" })).json();
      expect(s.plan.map((m: { title: string }) => m.title)).toEqual(["Roots", "Leaves"]);
      expect(asked[0].messages[0].content).toContain("Say you are unsure rather than name a source you are not sure of.");
      reply = "Roots drink [1]. Bark guards [7].\nPROPOSE LESSON: Water";
      const c = await (await post("/api/ai/school", { species: 255, ask: "chat", said: "Why roots?",
        briefing: { course: "Trees", module: "Roots", covered: [], syllabus: [{ title: "Roots", done: false }], lessons: [{ title: "Taproots", text: "They drink." }] } })).json();
      expect(c).toMatchObject({ answer: "Roots drink [1]. Bark guards.", lesson: "Water" });
      reply = "RIGHT";
      expect((await (await post("/api/ai/school", { species: 255, ask: "mark", question: "Name one", key: "taproot", given: "a tap root" })).json()).right).toBe(true);
      reply = "no idea";
      expect((await (await post("/api/ai/school", { species: 255, ask: "mark", question: "Name one", key: "taproot", given: "x" })).json()).error).toMatch(/could not be read/);
      // the user, 2026-12-16: a lesson's diagram, asked alone, and the rung it came from
      reply = "DIAGRAM: flow | Growth\nSTEP: Seed\nSTEP: Sprout\nSTEP: Tree";
      const d = await (await post("/api/ai/school", { species: 255, ask: "diagram", course: "Trees", module: "Roots", lesson: "Growing" })).json();
      expect(d).toMatchObject({ diagram: { kind: "flow", steps: ["Seed", "Sprout", "Tree"] }, provider: "tiiny:big", rung: "tiiny" });
    } finally { await set({ url: "", model: "", quick: "" }); cloud.close(); }
  }, 30_000);
});
