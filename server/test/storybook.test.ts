// C-633: STORYBOOK -- the kinds, what the house's mind is asked for a story's plan and each page, the reading of its
// answers; and the hub telling a story end to end, a page and its picture at a time, against a stand-in mind and ComfyUI
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kindOf, pageAsk, pictureOf, readPage, readSeed, seedAsk, STORY_ASK_MOST, STORY_KINDS, STORY_PAGES, storyTitleOf, storyWhat } from "../src/library/storybook.js";
import { makeServer } from "../src/api.js";
import { DEFAULTS } from "../src/shared/config.js";
import { Store } from "../src/shared/db.js";
import { buildSave } from "./build_save.js";

describe("a story's plan and its pages", () => {
  it("has kinds, each with its own tone, and YOUR OWN words for one", () => {
    expect(STORY_KINDS.map((k) => k.id)).toEqual(expect.arrayContaining(["bedtime", "thriller"]));
    expect(new Set(STORY_KINDS.map((k) => k.id)).size).toBe(STORY_KINDS.length);
    expect(storyWhat("bedtime", "")).toContain("bedtime");
    expect(storyWhat("mystery", "a lost key")).toContain("about: a lost key");
    expect(storyWhat("own", "  a kite  that   flew ")).toBe("a kite that flew");
    expect(kindOf("nope")).toBeNull();
  });
  it("asks for the plan as the daemon of today, the persona giving way first", () => {
    const ask = seedAsk("You are SPARK.", "bedtime", "");
    expect(ask).toContain("You are SPARK.");
    expect(ask).toContain(`exactly ${STORY_PAGES} pages`);
    const long = seedAsk("x".repeat(5000), "own", "a kite on the wind");
    expect(long.length).toBeLessThanOrEqual(STORY_ASK_MOST);
    expect(long).toContain("a kite on the wind");
  });
  it("reads a plan from JSON, from numbered lines, or from nothing", () => {
    expect(readSeed('<think>hm</think>{"title":"The Kite","outline":["It rises.","It falls.","It flies home."]}', "bedtime", ""))
      .toEqual({ title: "The Kite", outline: ["It rises.", "It falls.", "It flies home."] });
    expect(readSeed("1. A seed.\n2) A sprout.\nPage 3: A tree.", "fable", "")).toEqual({ title: "A FABLE STORY", outline: ["A seed.", "A sprout.", "A tree."] });
    expect(readSeed(null, "own", "a kite").outline).toEqual(["a kite"]);
    expect(readSeed('{"title":"T","outline":["a","b","c","d","e","f","g","h"]}', "bedtime", "").outline).toHaveLength(STORY_PAGES);
    expect(storyTitleOf("own", "a kite, on the wind!")).toBe("A KITE ON THE WIND");
  });
  it("tells one page from the plan and the story so far, the last page ending it", () => {
    const seed = { title: "The Kite", outline: ["It rises.", "It falls.", "It flies home."] };
    const first = pageAsk("You are SPARK.", seed, "bedtime", "", [], 0);
    expect(first).toContain("Tell page 1 of 3: It rises.");
    expect(first).not.toContain("So far");
    const last = pageAsk("You are SPARK.", seed, "bedtime", "", ["Up it went.", "y".repeat(800)], 2);
    expect(last).toContain("Tell page 3 of 3: It flies home. It is the last page: end the story.");
    expect(last).toContain("So far: …");
    expect(pageAsk("z".repeat(5000), seed, "bedtime", "", [], 1).length).toBeLessThanOrEqual(STORY_ASK_MOST);
  });
  it("reads a page as its words and its picture, plain words standing for the page", () => {
    expect(readPage('{"text":"Up it went.","scene":"A kite over a hill."}', "It rises.")).toEqual({ text: "Up it went.", scene: "A kite over a hill." });
    expect(readPage("Up it went, into the blue.", "It rises.")).toEqual({ text: "Up it went, into the blue.", scene: "It rises." });
    expect(readPage("", "It rises.")).toEqual({ text: "It rises.", scene: "It rises." });
    expect(pictureOf("A kite.", "flowing watercolour", "blue behind")).toContain("picture book illustration, flowing watercolour. A kite. Its colours: blue behind.");
  });
});

describe("the hub's STORYBOOK (C-633)", () => {
  const dir = mkdtempSync(join(tmpdir(), "story-"));
  const savePath = join(dir, "copy.sav");
  writeFileSync(savePath, buildSave({ player: "ROVER", trainerId: 7, slots: [
    { counter: 1, party: [{ personality: 4242, otId: 7, species: 25, nickname: "SPARK", level: 9, away: true }] }, { counter: 0, party: [] }] }));
  const store = new Store(join(dir, "companion.sqlite"));
  const server = makeServer({ ...DEFAULTS, database: join(dir, "companion.sqlite"), savePath, edition: "CONTENT" as const }, store);
  const asked: { system: string; user: string }[] = [], painted: string[] = [];
  let base = "", fake: Server;
  beforeAll(async () => {
    fake = createServer((req, res) => {   // the Tiiny's mind, and ComfyUI, in one stand-in
      let raw = ""; req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        const u = req.url ?? "";
        if (u === "/v1/models") { res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ data: [{ id: "tiiny-9b" }] })); }
        if (u === "/v1/chat/completions") {
          const b = JSON.parse(raw), sys = b.messages[0].content as string, user = b.messages.at(-1).content as string;
          asked.push({ system: sys, user });
          const n = (user.match(/Tell page (\d+)/) ?? [])[1];
          const text = sys.includes("Plan the story") ? '{"title":"The Kite","outline":["It rises.","It flies home."]}'
                     : sys.includes("one page at a time") ? `{"text":"Page ${n} words.","scene":"A kite, page ${n}."}`
                     : "I woke to the sound of rain.";
          res.setHeader("content-type", "application/json");
          return res.end(JSON.stringify({ choices: [{ message: { content: text } }] }));
        }
        if (u === "/prompt") { painted.push(raw); res.setHeader("content-type", "application/json"); return res.end(JSON.stringify({ prompt_id: "pp" })); }
        if (u.startsWith("/history/")) { res.setHeader("content-type", "application/json");
          return res.end(JSON.stringify({ pp: { outputs: { "15": { images: [{ filename: "x.png", subfolder: "", type: "output" }] } } } })); }
        if (u.startsWith("/view?")) return res.end(Buffer.from([137, 80, 78, 71, 1, 2]));
        res.statusCode = 404; res.end();
      });
    });
    await new Promise<void>((r) => fake.listen(0, "127.0.0.1", () => r()));
    const at = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    store.setSetting("easel.host", at);
    await fetch(base + "/api/talk/settings", { method: "POST", headers: { "content-type": "application/json" },
                                                body: JSON.stringify({ tiiny: { url: `${at}/v1`, model: "tiiny-9b" } }) });
  });
  afterAll(() => { server.close(); fake.close(); });
  const post = (p: string, b: unknown) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const settled = async (id: string, pages: number) => {
    let s: any = null;
    for (let i = 0; i < 150; i++) {
      s = (await fetch(`${base}/api/stories/${id}`).then((x) => x.json())).story;
      if (s.state === "failed" || (s.pages.length >= pages && s.pages.every((p: any) => p.state === "done" || p.state === "failed"))) break;
      await new Promise((x) => setTimeout(x, 30));
    }
    return s;
  };

  it("plans a story as the daemon, tells and paints page one, NEXT the page after, and THE END after the plan", async () => {
    const r = await post("/api/story", { kind: "bedtime", personality: 4242 }).then((x) => x.json());
    expect(r.story).toMatchObject({ state: "planning", nickname: "SPARK", kind: "bedtime" });
    let s = await settled(r.story.id, 1);
    expect(s).toMatchObject({ state: "ready", title: "The Kite", outline: ["It rises.", "It flies home."] });
    expect(s.pages).toEqual([{ text: "Page 1 words.", scene: "A kite, page 1.", state: "done" }]);
    const plan = asked.find((a) => a.system.includes("Plan the story"))!;
    expect(plan.user).toContain("You are SPARK");                    // its persona of the day
    expect(plan.user).toContain("bedtime");
    expect(painted.some((p) => p.includes("A picture book illustration, "))).toBe(true);   // its scene through the enhancer (C-372)
    const png = await fetch(`${base}/art/stories/${s.id}-0.png`);
    expect(png.status).toBe(200);
    expect([...new Uint8Array(await png.arrayBuffer())].slice(0, 4)).toEqual([137, 80, 78, 71]);

    expect((await post("/api/story/next", { id: s.id })).status).toBe(200);
    s = await settled(s.id, 2);
    expect(s.pages[1]).toEqual({ text: "Page 2 words.", scene: "A kite, page 2.", state: "done" });
    const page2 = asked.filter((a) => a.system.includes("one page at a time")).at(-1)!.user;
    expect(page2).toContain("It is the last page");
    expect(page2).toContain("So far: Page 1 words.");
    const end = await post("/api/story/next", { id: s.id });
    expect(end.status).toBe(409);
    expect((await end.json()).error).toBe("THE END.");

    expect((await fetch(`${base}/api/stories`).then((x) => x.json())).stories[0].id).toBe(s.id);
    const dev = await fetch(`${base}/api/stories?brief=1`).then((x) => x.json());   // a handheld's: the newest whole, the rest by title
    expect(dev).toMatchObject({ teller: "SPARK", story: { id: s.id, title: "The Kite" }, others: [] });
    expect((await fetch(`${base}/api/device/art?story=${s.id}&page=9`)).status).toBe(404);   // no such page
    expect((await post("/api/stories/forget", { id: s.id })).status).toBe(200);
    expect((await fetch(`${base}/art/stories/${s.id}-0.png`)).status).toBe(404);
  });
  it("tells YOUR OWN story from its words", async () => {
    const r = await post("/api/story", { kind: "own", prompt: "a kite that wanted to be a cloud", personality: 4242 }).then((x) => x.json());
    await settled(r.story.id, 1);
    expect(asked.filter((a) => a.system.includes("Plan the story")).at(-1)!.user).toContain("a kite that wanted to be a cloud");
  });
  it("says what is missing", async () => {
    expect((await post("/api/story", {})).status).toBe(400);
    expect((await post("/api/story", { kind: "own" })).status).toBe(400);
    expect((await post("/api/story", { kind: "bedtime", personality: 1 })).status).toBe(409);
    expect((await post("/api/story/next", { id: "nope" })).status).toBe(404);
    expect((await fetch(`${base}/art/stories/../../x.png`)).status).toBe(404);
  });
});
