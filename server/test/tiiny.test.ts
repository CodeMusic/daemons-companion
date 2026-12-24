// C-249 / C-252: the Tiiny as a thinker, and the daemon's self in words
import { describe, expect, it } from "vitest";
import { lastHearing, pickQuick, pickThinker, tiinyChat, tiinyIn, tiinyModels, tiinySpeak, tiinyUrl, TIINY_SAY_MOST, TIINY_VOICE_PLAIN, lastAnswer, noteAnswer, sameModel, standIn, STAND_IN_MS, tiinyHear, tiinyWhy, unloaded, tiinyEnhance } from "../src/machine/tiiny.js";
import { voicePieces, PIECE_MOST, TIINY_PIECE_MOST } from "../src/machine/voice.js";
import { bandOf, bondTrend, feelingsSaid, keepBondDay, selfOf, shortSelf } from "../src/damagotchi/self.js";
import { DEFAULT_CONFIG, mindNew, mindRead } from "../src/psyche/mind/index.js";

const settings = (o: Record<string, string>) => (k: string) => o[k] ?? null;
const at = tiinyIn(settings({ "tiiny.url": "http://tiiny.test/openai/v1", "tiiny.key": "k", "tiiny.tts": "qwen3-tts", "tiiny.asr": "qwen3-asr" }))!;

describe("the Tiiny's address", () => {
  it("takes a base that ends in /v1, either way", () => {
    expect(tiinyUrl("http://roverbyteseer:4000/v1/")).toBe("http://roverbyteseer:4000/v1");
    expect(tiinyUrl("http://10.0.0.50/openai/v1")).toBe("http://10.0.0.50/openai/v1");
    expect(tiinyUrl("http://10.0.0.50")).toBeNull();
    expect(tiinyUrl("roverbyteseer:4000/v1")).toBeNull();
  });
  it("is nothing until an address is given", () => expect(tiinyIn(settings({}))).toBeNull());
});

describe("talking to it", () => {
  it("lists its models with the key, and is null when away", async () => {
    let auth = "";
    const f = (async (_u: string, init: RequestInit) => { auth = (init.headers as Record<string, string>).authorization;
      return new Response(JSON.stringify({ data: [{ id: "Qwen3-ASR-1.7B" }, { id: "Qwen3.6-35B-A3B" }] })); }) as typeof fetch;
    const held = await tiinyModels(at, f);
    expect(held).toEqual(["Qwen3-ASR-1.7B", "Qwen3.6-35B-A3B"]);
    expect(auth).toBe("Bearer k");
    expect(pickThinker(at, held!)).toBe("Qwen3.6-35B-A3B");
    expect(await tiinyModels(at, (async () => { throw new Error("away"); }) as typeof fetch)).toBeNull();
  });
  it("sends the self as the system message and leaves out a model's thinking", async () => {
    let sent: any;
    const f = (async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ choices: [{ message: { content: "<think>hm</think> Good morning." } }] })); }) as typeof fetch;
    expect(await tiinyChat(at, "m", "You are PING.", [{ said: "hi", answer: "hello" }], "how are you?", f)).toBe("Good morning.");
    expect(sent.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(sent.messages[0].content).toBe("You are PING.");
  });
  it("asks again without thinking when a background answer went all on reasoning", async () => {
    const bodies: any[] = [];
    const f = (async (_u: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: bodies.length === 1 ? "" : "Said at last." } }] })); }) as typeof fetch;
    expect(await tiinyChat(at, "m", "s", [], "hi", f, 1000, 100, true)).toBe("Said at last.");
    expect(bodies.map((b) => b.chat_template_kwargs.enable_thinking)).toEqual([true, false]);
  });
  it("picks the quick thinker for the foreground, else the big one", () => {
    expect(pickQuick({ ...at, model: "big", quick: "small" }, [])).toBe("small");
    expect(pickQuick({ ...at, model: "big", quick: "" }, [])).toBe("big");
  });
  it("throws when it fails, so the talk goes elsewhere", async () => {
    const f = (async () => new Response("no", { status: 503 })) as typeof fetch;
    await expect(tiinyChat(at, "m", "s", [], "hi", f)).rejects.toThrow("503");
    await expect(tiinyChat(at, "", "s", [], "hi", f)).rejects.toThrow("no model");
  });
  it("speaks and hears with its own models", async () => {
    const f = (async (u: string) => u.endsWith("/audio/speech")
      ? new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/wav" } })
      : new Response(JSON.stringify({ text: " hello there " }))) as typeof fetch;
    expect((await tiinySpeak(at, "hi", "", f))!.audio.length).toBe(3);
    const mislabelled = (async () => new Response(new TextEncoder().encode("RIFF\0\0\0\0WAVEfmt "), { headers: { "content-type": "audio/mpeg" } })) as typeof fetch;
    expect((await tiinySpeak(at, "hi", "", mislabelled))!.mime).toBe("audio/wav");
    expect(await tiinyHear(at, new Uint8Array([0]), f)).toBe("hello there");
    expect(await tiinySpeak({ ...at, tts: "" }, "hi", "", f)).toBeNull();
  });
  it("keeps the whole of a hearing, not the pieces run together before it", () => {
    expect(lastHearing("There.That was me.Did anything see?There, that was me. Did anything see? I will do it again."))
      .toBe("There, that was me. Did anything see? I will do it again.");
    expect(lastHearing("I used to stop in between.Yeah.I do not stop now.It is all one long.Long one.I used to stop in between. I do not stop now. It is all one long one."))
      .toBe("I used to stop in between. I do not stop now. It is all one long one.");
    expect(lastHearing(" hello there ")).toBe("hello there");
    // C-316: a long hearing with one run-together end is not cut to its last words
    const memo = "Okay team, quick sync. The garden beds are ready, but we still need soil. Sam will order ten bags by Friday. Let's meet.Again on Monday.";
    expect(lastHearing(memo)).toBe(memo);
    // and the whole, with the piece heard after it (the Tiiny, 2026-11-10)
    expect(lastHearing("Okay, team. Quick sync.The garden beds are ready, but we.Still need soil.And the basil.Okay, team. Quick sync: the garden beds are ready, but we still need soil, and the basil.Let's meet again on Monday."))
      .toBe("Okay, team. Quick sync: the garden beds are ready, but we still need soil, and the basil. Let's meet again on Monday.");
    expect(lastHearing("Version 3.5 is out. Go.Now")).toBe("Version 3.5 is out. Go.Now");
  });
  it("hands its voice DAEMON as it is said (C-270)", async () => {
    let input = "";
    const f = (async (_u: string, o: RequestInit) => { input = JSON.parse(String(o.body)).input;
      return new Response(new Uint8Array([1]), { headers: { "content-type": "audio/wav" } }); }) as typeof fetch;
    await tiinySpeak(at, "My DAEMON says hello.", "", f);
    expect(input).toBe("My Daymon says hello.");
  });
  it("always describes the voice: VoiceDesign answers 500 without one (2026-11-14)", async () => {
    const sent: string[] = [];
    const f = (async (_u: string, o: RequestInit) => { sent.push(JSON.parse(String(o.body)).instructions);
      return new Response(new Uint8Array([1]), { headers: { "content-type": "audio/wav" } }); }) as typeof fetch;
    await tiinySpeak(at, "hi", "", f);
    await tiinySpeak(at, "hi", "A small bright voice.", f);
    expect(sent).toEqual([TIINY_VOICE_PLAIN, "A small bright voice."]);
  });
});

describe("C-373: never a silent stand-in", () => {
  it("knows a model by its own name or its full one", () => {
    expect(sameModel("tiiny-35b", "tiiny-35b")).toBe(true);
    expect(sameModel("Qwen3.6-35B-A3B", "Qwen/Qwen3.6-35B-A3B")).toBe(true);
    expect(sameModel("tiiny-35b", "google/gemma-3-4b")).toBe(false);
  });
  it("keeps who answered, and names a stand-in for a quarter hour", async () => {
    const f = (async () => new Response(JSON.stringify({ model: "google/gemma-3-4b", choices: [{ message: { content: "OK" } }] }),
      { headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    noteAnswer(null);
    expect(await tiinyChat(at, "tiiny-35b", "s", [], "hi", f)).toBe("OK");
    expect(lastAnswer()).toMatchObject({ asked: "tiiny-35b", by: "google/gemma-3-4b" });
    expect(standIn()).toBe("google/gemma-3-4b");
    expect(standIn(Date.now() + STAND_IN_MS + 1)).toBeNull();
    noteAnswer({ asked: "tiiny-35b", by: "tiiny-35b", at: Date.now() });
    expect(standIn()).toBeNull();
  });
});

describe("C-374: what a restart left behind", () => {
  it("says the Tiiny's host can't be reached, or which models are not loaded", async () => {
    noteAnswer(null);
    expect(tiinyWhy("http://roverbyteseer:4000/v1", null)).toBe("roverbyteseer can't be reached");
    expect(tiinyWhy("http://roverbyteseer:4000/v1", ["tiiny-35b"])).toBeNull();
    const refused = (async () => new Response('{"error":{"message":"\\"Qwen/Qwen3-ASR-1.7B\\" is not loaded."}}', { status: 404 })) as unknown as typeof fetch;
    expect(await tiinyHear(at, new Uint8Array([1, 2]), refused)).toBeNull();
    expect(unloaded()).toEqual(["qwen3-asr"]);
    expect(tiinyWhy("http://roverbyteseer:4000/v1", ["tiiny-35b"])).toBe("not loaded: qwen3-asr");
    const heard = (async () => new Response(JSON.stringify({ text: "hello" }), { headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    await tiinyHear(at, new Uint8Array([1, 2]), heard);
    expect(unloaded()).toEqual([]);
    const bare = (async () => new Response("Internal Server Error", { status: 500 })) as unknown as typeof fetch;
    expect(await tiinySpeak(at, "hi", "", bare)).toBeNull();
    expect(unloaded()).toEqual(["qwen3-tts"]);   // the voice's bare 500 counts too (C-375)
  });
});

describe("C-372: the covers' prompts enhanced", () => {
  const answer = (content: string, status = 200) => (async () => new Response(
    JSON.stringify({ model: "tiiny-prompt", choices: [{ message: { content } }] }), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  it("takes the description from the enhancer's JSON", async () => {
    const said = 'Here it is.\n```json\n{"description": "A dark room, a parchment sky, a small watcher.", "tags": ["a"]}\n```';
    expect(await tiinyEnhance(at, "rain upward", answer(said))).toBe("A dark room, a parchment sky, a small watcher.");
  });
  it("keeps the scene when the enhancer is not loaded", async () => {
    expect(await tiinyEnhance(at, "rain upward", answer("", 404))).toBe("rain upward");
  });
});

describe("the self", () => {
  const feel = { glad: 62, mad: 0, sad: 3, calm: -12, restless: 15, strongest: null };
  // T-831: the words are said from ONE MIND's State: eight moods and RESTLESS
  const T = Date.parse("2026-10-31T12:00:00Z"), rest = mindRead(mindNew({ O: 0, C: 0, E: 0, A: 0, N: 0 }, T), T, DEFAULT_CONFIG);
  const state = { ...rest, mood: { ...rest.mood, glad: 8.2, afraid: 1.2, companionship: -2.5 }, restless: 2.2 };
  it("bands numbers into words", () => {
    expect([0, 9, 10, 29, 30, 54, 55, 79, 80, 100].map(bandOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it("says the moods, strongest first, in every platform's words, then which of mad, sad and afraid it is not", () => {
    expect(feelingsSaid(state)).toBe("very GLAD, a little LONELY, a little RESTLESS, not MAD, not SAD, and not AFRAID");
    expect(feelingsSaid(rest)).toBe("at ease, not MAD, not SAD, and not AFRAID");
    expect(feelingsSaid({ ...rest, mood: { ...rest.mood, mad: -4, excitement: -3 } })).toBe("AT PEACE, a little FLAT, not SAD, and not AFRAID");
    expect(feelingsSaid({ ...rest, mood: { ...rest.mood, sad: 6, companionship: -5 }, blend: "homesick" })).toBe("HOMESICK, not MAD, and not AFRAID");
    expect(feelingsSaid({ ...rest, mood: { ...rest.mood, afraid: -2 } })).toMatch(/^a little CALM, /);   // as the portal says it (review)
  });
  it("reads the bond's week", () => {
    const days = { "2026-10-24": 200, "2026-10-29": 205 };
    expect(bondTrend(days, "2026-10-31", 210)).toBe("STRONGER");
    expect(bondTrend(days, "2026-10-31", 201)).toBe("the SAME");
    expect(bondTrend({}, "2026-10-31", 201)).toBeNull();
    expect(Object.keys(keepBondDay(Object.fromEntries([...Array(12)].map((_, i) => [`2026-10-${10 + i}`, i])), "2026-10-31", 1)))
      .toHaveLength(10);
  });
  it("writes the user's template from the numbers", () => {
    const text = selfOf({ nickname: "PING", types: "SIGNAL", trainer: "TRAINER", device: "WATCH", friendship: 204, bondTrend: "STRONGER",
                          life: { fed: { today: 2 }, watered: { today: 3 }, trained: true, rested: true }, feelings: feel, state,
                          dream: "a long hallway of doors", yesterday: "We walked to the lake." }, "day");
    expect(text).toContain("You are PING, a DAEMON process running on a BOX (a SIGNAL daemon).");
    expect(text).toContain("You are hosted on their WATCH right now.");
    expect(text).toContain("friendship bond of 80%, and over the last week it has grown STRONGER.");
    expect(text).toContain("You are WELL fed, VERY WELL watered, and WELL trained today.");
    expect(text).toContain('this is what you dreamt: "a long hallway of doors"');
    expect(text).toContain("Yesterday: We walked to the lake.");
    expect(text).not.toContain("Over the last month");
    expect(text).toContain("Today you feel very GLAD, a little LONELY");
  });
  it("gives a daemon what it says of itself beside its record; the short self, as the module's, gives the telling in its place (C-303, C-252)", () => {
    const f = { nickname: "PING", entry: "Asks one question and requires an answer.", said: "Are you there? Good. I will ask again." };
    const day = selfOf(f, "day");
    expect(day).toContain("Your INDEX entry: Asks one question and requires an answer.");
    expect(day).toContain('You say of yourself, in your own words: "Are you there? Good. I will ask again."');
    expect(day.indexOf("Your INDEX entry")).toBeLessThan(day.indexOf("You say of yourself"));
    expect(selfOf(f, "short")).toContain('You say of yourself: "Are you there? Good. I will ask again."');
    expect(selfOf(f, "short")).not.toContain("Your INDEX entry");
    expect(selfOf(f, "short")).toBe(shortSelf(f));                    // one short self: the module's persona is this
    expect(selfOf({ nickname: "PING", entry: "Asks." }, "day")).not.toContain("You say of yourself");
  });
  it("keeps the short self short, and the month for the full one", () => {
    const f = { nickname: "PING", trainer: "TRAINER", feelings: feel, month: "A quiet month.", kept: ["the first walk"] };
    const short = selfOf(f, "short");
    expect(short.split(/\s+/).length).toBeLessThan(80);
    expect(short).not.toContain("TRAINER");
    expect(selfOf(f, "full")).toContain("Over the last month: A quiet month.");
    expect(selfOf(f, "full")).toContain("Moments you keep: the first walk");
  });
});

describe("C-323's longer pieces", () => {
  it("the Tiiny says a long piece whole, and a whole piece is cut for it in longer parts", async () => {
    let sent = "";
    const f = (async (_u: string, o: { body: string }) => { sent = JSON.parse(o.body).input; return new Response(new Uint8Array([1, 2, 3])); }) as unknown as typeof fetch;
    const long = "The sea was dark and the moon lay on it. ".repeat(25);           // about a thousand characters
    await tiinySpeak(at, long, "", f);
    expect(sent.length).toBeGreaterThan(600);
    expect(sent.length).toBeLessThanOrEqual(TIINY_SAY_MOST);
    expect(TIINY_PIECE_MOST).toBeLessThanOrEqual(TIINY_SAY_MOST);
    expect(voicePieces(long, TIINY_PIECE_MOST)).toHaveLength(1);
    expect(voicePieces(long, PIECE_MOST).length).toBeGreaterThan(1);
  });
});
