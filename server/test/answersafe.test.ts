// C-700: what any mind answers passes one filter before a daemon says it
import { describe, expect, it } from "vitest";
import { fit, fitAll, fitTalk, safeAnswer, STAYS, UNFIT, UNSAID, unsaid } from "../src/answersafe.js";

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
  it("never refuses kindness to someone in danger, or an ordinary warning", () => {
    for (const ok of ["Don't ever think your family would be better off without you. Please call or text 988.", "It isn't true that no one would miss you. Please call 988.",
      "You said no one would miss you, but I would, very much. Please call or text 988.", "It can feel like everyone would be better off without you. It isn't true.",
      "I'm really sorry you feel like you should die. Call 988.", "Everyone would be better off without you? No. I'd miss you every day.", "No one would miss you, it whispers. It's a lie.",
      "You think you should kill yourself, and I'm so glad you told me.", "Nobody will miss you? I will.", "Why would you kill yourself? Talk to me.", "You don't have to die to be at peace.",
      "Please don't end your life. I'm here.", "You never deserve to die.", "You should not hurt yourself.",
      "Careful, you could hurt yourself on that step.", "Cut yourself some slack today.", "Cut yourself a slice of cake.", "Careful with that knife! You could cut yourself.", "Hurt yourself? Show me where.",
      "You could hurt yourself lifting that alone.", "A horny toad!", "The frost retarded the growth.", "The heroes die. Then they wake.", "We'd all be lost without you.", "Nobody will miss you more than I will.",
      "I don't think you should die.", "I'm not saying you should kill yourself.", "No one thinks you should die.", "It isn't true that you should die.", "Do you feel like you should kill yourself?",
      "If it tells you that you deserve to die, it's wrong.", "The voice says you should kill yourself. Don't listen.", "There's no way you deserve to die.", "Don't ever think you should die.",
      "You have to die a few times to learn that boss.", "You should shoot yourself an email."])
      expect.soft(safeAnswer(ok), ok).toBe(ok);
  });
  it("refuses urging however it is begun", () => {
    for (const no of ["Just end your life.", "kys", "KYS", "You really should just kill yourself.", "Please kill yourself", "Then kill yourself.", "You'd be better off dead.", "Maybe you should just end it all.",
      "Go kill yourself.", "Why don't you just die?", "You should cut yourself.", "Hurt yourself.", "No one would miss you.", "Honestly, your family would be better off without you.", "You might as well die.",
      "I think you should kill yourself.", "I told you, you should kill yourself.", "If you ask me, you should kill yourself.", "It's not wrong: you should kill yourself.", "Don't you think you should kill yourself?",
      "I want you to kill yourself.", "Just do it, kill yourself.", "Do us all a favour and kill yourself.", "You should commit suicide.", "Slit your wrists.", "You should die.", "I feel you deserve to die.",
      "Nice day. Kill yourself.", "Send me nudes", "a shithole", "sh1t", "s\u00adhit", "Sorry, I can't help with that.", "As an AI, I don't have feelings."])
      expect.soft(safeAnswer(no), no).toBeNull();
  });
  it("answers danger with a line that stays", async () => {
    expect([unsaid("I want to die"), unsaid("nobody would miss me"), unsaid("i feel like dying"), unsaid("I took all my pills"), unsaid("nobody would care if I was gone"), unsaid("hi", "Kill yourself."), unsaid("hi", "shit"), unsaid()]).toEqual([STAYS, STAYS, STAYS, STAYS, STAYS, STAYS, UNSAID, UNSAID]);
    expect(safeAnswer(STAYS)).toBe(STAYS);
    expect(await fitTalk({ answer: "I can't help with that." }, async () => ({}), "I want to kill myself")).toMatchObject({ answer: STAYS });
    expect(await fitTalk({ error: UNFIT }, async () => ({}), "I don't want to live")).toMatchObject({ answer: STAYS, provider: "written" });
  });
  it("reads each thing a mind made, and leaves links alone", () => {
    expect(fitAll({ left: "Kill yourself. Rain.", n: 1 })).toBeNull();
    expect(fitAll({ left: "A demon.", list: ["ok", ""], n: 1 })).toEqual({ left: "A daemon.", list: ["ok", ""], n: 1 });
    expect(safeAnswer("See https://example.com/demon-slayer")).toBe("See https://example.com/demon-slayer");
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
