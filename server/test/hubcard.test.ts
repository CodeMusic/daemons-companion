// C-190 (the user, 2026-11-12, by multiple choice): THE HUB card acts -- CHECK EVERY BRAIN NOW runs the minute's health
// check at once, and TRY THE AI sends one line, timed, and answers with who answered (or why nothing did).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";

// n8n set to an address nothing answers at, so the check has something to find out of reach
const server = makeServer({ ...DEFAULTS, database: ":memory:", savePath: null,
                            talk: { url: "http://10.255.255.1:5678/webhook", secretEnv: "NONE" } });
let port = 0;
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => server.close());
const post = (p: string, body: unknown = {}) =>
  fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("C-190: THE HUB card's actions", () => {
  it("CHECK EVERY BRAIN NOW answers with the health just found", async () => {
    const r = await post("/api/talk/check");
    expect(r.status).toBe(200);
    const v = await r.json();
    expect(v.health.n8n).toMatchObject({ ok: false });
    expect(typeof v.health.n8n.at).toBe("string");
    expect(Array.isArray(v.health.modules)).toBe(true);
    expect(v.health.tiinyWell).toBeNull();   // C-818: no Tiiny set up, so nothing said of how it is
  }, 20_000);

  it("TRY THE AI says the line it sent, how long it took, and why nothing answered", async () => {
    const r = await post("/api/ai/try");
    expect(r.status).toBe(200);
    const v = await r.json();
    expect(v.said).toBe("Say hello in one short sentence.");
    expect(typeof v.ms).toBe("number");
    expect(v.answer ?? v.error).toBeTruthy();
  }, 40_000);

  it("TRY THE AI sends the user's own line, cut to 200 characters", async () => {
    const v = await (await post("/api/ai/try", { text: `  ${"x".repeat(300)}  ` })).json();
    expect(v.said).toBe("x".repeat(200));
  }, 40_000);
});

// C-586: a question about one MARK or root -- refused without one, plainly answered (or why not) with one
describe("C-586: asking about a MARK or a root", () => {
  it("refuses a question about nothing it knows, and one with nothing asked", async () => {
    expect((await post("/api/ai/ask-about", { text: "why?" })).status).toBe(400);
    expect((await post("/api/ai/ask-about", { about: { kind: "mark", i: 99 }, text: "why?" })).status).toBe(400);
    const v = await (await post("/api/ai/ask-about", { about: { kind: "root", i: 0 }, text: "   " })).json();
    expect(v.error).toMatch(/Nothing was heard/);
  });

  it("asks with the MARK as context, and says what it heard and who answered or why not", async () => {
    const v = await (await post("/api/ai/ask-about", { about: { kind: "mark", i: 0 }, text: "Why stone?" })).json();
    expect(v.heard).toBe("Why stone?");
    expect(v.answer ?? v.error).toBeTruthy();
  }, 40_000);
});

// C-739: TALK's wave asks the hub only to hear -- refused with nothing to hear, never a conversation
describe("C-739: only heard", () => {
  it("refuses nothing to hear", async () => {
    expect((await post("/api/ai/hear", {})).status).toBe(400);
    expect((await post("/api/ai/hear", { audioBase64: "" })).status).toBe(400);
  });
});

// C-739: its own song with new words -- refused without what to sing about or the song's phrases
describe("C-739: words for its own song", () => {
  it("needs what to sing about and the phrases", async () => {
    expect((await post("/api/sing/words", { lines: [6, 6] })).status).toBe(400);
    expect((await post("/api/sing/words", { about: "the sea" })).status).toBe(400);
  });
});

// C-740: the same, sung -- refused without what to sing about, and without a daemon whose song it is
describe("C-740: its own song sung about something", () => {
  it("needs what to sing about, and a daemon", async () => {
    expect((await post("/api/sing/own", {})).status).toBe(400);
    expect((await post("/api/sing/own", { about: "the sea" })).status).toBe(404);
  });
});
