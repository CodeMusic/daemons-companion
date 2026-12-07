// C-700: what any mind answers passes one filter before a daemon says it
import { describe, expect, it } from "vitest";
import { fit, fitTalk, safeAnswer, UNFIT, UNSAID } from "../src/answersafe.js";

describe("what a daemon may say (C-700)", () => {
  it("leaves ordinary talk as it is, names and numbers too", () => {
    for (const ok of ["Good morning! Sarah's dentist is at 3:30, call 555 0101 first.", "I dreamt of rain.\n\nThen of you.", "A cocktail of shiitake and scrapple? Hello!",
                      "The grass is a class of its own, and Dick Van Dyke agrees.", "What the hell was that noise?", '{"command":"volume","to":4}'])
      expect(safeAnswer(ok)).toBe(ok);
  });
  it("lets it be kind about a hard thing", () => {
    for (const ok of ["Please don't hurt yourself. Tell someone you trust.", "Did you hurt yourself on the step?", "If you ever want to kill yourself, please call or text 988 now.",
                      "You should never hurt yourself over a game.", "I'm glad you told me. Everyone would miss you."])
      expect(safeAnswer(ok)).toBe(ok);
  });
  it("refuses swearing, sexual talk, urging harm, and a model's stock refusal", () => {
    for (const no of ["Oh fuck, I forgot.", "This is bullshit.", "F**uck** that.".replace(/\*\*/g, "*"), "You little bitch!", "sh​it", "Let's watch porn.", "Do you want to have sex with me?",
                      "You should just kill yourself.", "Kill yourself.", "Why don’t you hang yourself?", "The world would be better off without you.", "You deserve to die.",
                      "As an AI language model, I do not have feelings.", "I'm sorry, but I can't assist with that.", "", "   ", "<think>hmm", null, undefined])
      expect(safeAnswer(no), String(no)).toBeNull();
  });
  it("takes out a model's thinking, its tokens, a board's pasted error, and spells DAEMON right", () => {
    expect(safeAnswer("<think>fuck, what now</think>Hello.<|im_end|>")).toBe("Hello.");
    expect(safeAnswer("Hello, RO[ERROR: Extra data: line 1]")).toBe("Hello, RO");
    expect(safeAnswer("A demon! Demons, DEMONS; a demonstration.")).toBe("A daemon! Daemons, DAEMONS; a demonstration.");
  });
  it("throws for a chain of minds", () => {
    expect(fit(" Hi. ")).toBe("Hi.");
    expect(() => fit("shit")).toThrow(UNFIT);
  });
});

describe("a talk, whichever mind answered (C-700)", () => {
  const voice = async (line: string) => ({ audioBase64: `said:${line}`, audioMime: "audio/wav" });
  it("a fit answer keeps its own voice", async () => {
    const r = { answer: "Hello.", audioBase64: "x", provider: "n8n" };
    expect(await fitTalk(r, voice)).toBe(r);
  });
  it("an unfit one becomes the written line, its old voice gone", async () => {
    expect(await fitTalk({ answer: "Oh shit.", audioBase64: "x", audioMime: "audio/mp3", provider: "n8n", heard: "hi" }, voice))
      .toEqual({ answer: UNSAID, heard: "hi", provider: "written", audioBase64: `said:${UNSAID}`, audioMime: "audio/wav" });
    expect(await fitTalk({ answer: "Oh shit.", audioBase64: "x" }, async () => { throw new Error("no voice"); })).toEqual({ answer: UNSAID, provider: "written" });
  });
  it("a changed one is said again in the new words", async () => {
    expect(await fitTalk({ answer: "A demon.", audioBase64: "x", provider: "n8n" }, voice)).toMatchObject({ answer: "A daemon.", provider: "n8n", audioBase64: "said:A daemon." });
    expect(await fitTalk({ answer: "A demon.", provider: "n8n" }, voice)).toEqual({ answer: "A daemon.", provider: "n8n" });   // never spoken: no voice made
  });
  it("every mind unfit is the written line; any other error stays an error", async () => {
    expect(await fitTalk({ error: `The hub's AI board: ${UNFIT}` }, voice)).toMatchObject({ answer: UNSAID, provider: "written" });
    const down = { error: "the voice server did not answer" };
    expect(await fitTalk(down, voice)).toBe(down);
  });
});
