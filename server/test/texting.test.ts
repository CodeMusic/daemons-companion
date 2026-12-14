// TEXTING (docs/TEXTING.md): who can be texted, the self each is given, the history kept apart, and the switchboard
// a group chat and a guest go through. A thinker that echoes what it was handed stands in for the Tiiny.
import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/shared/db.js";
import { Texts } from "../src/shared/texts.js";
import { textables, textSelf, whom, named, NOT_HELD, GUEST_HELLO, WHERE_LINE, type Textable } from "../src/damagotchi/textself.js";
import { switchboard, type Thinker } from "../src/damagotchi/texting.js";
import type { SelfFacts } from "../src/damagotchi/self.js";

const store = () => new Store(join(mkdtempSync(join(tmpdir(), "texting-")), "t.db"));
const held = (personality: number, nickname: string, away = false, extra: object = {}) =>
  ({ personality, nickname, species: 1, level: 10, away, ...extra });

const HELD = textables(
  [held(1, "ROVERCUB", true), held(2, "PING"), held(3, "ROVERCUB")],
  [held(4, "QUILL", false, { box: 2 }), held(1, "ROVERCUB", true, { box: 0 }), held(5, "EGG", false, { egg: true, box: 0 })]);

const FACTS = (d: Textable): SelfFacts => ({
  nickname: d.nickname, types: "CONTENT/VECTOR", entry: "Asks one question.", level: d.level, trainer: "SAGE",
  friendship: 200, feelings: { glad: 70, mad: 0, sad: 0, calm: 20, restless: 0 } as any, dream: "a long lake",
  yesterday: "We walked to the lake.", goal: { goal: "Run a 5K", step: "run 2 km" }, day: { day: "Monday" } });

// the thinker: answers with who it was told it is, and how many turns it was handed
const echo: Thinker = async (system, history) => `${system.match(/You are ([A-Z0-9-]+)/)?.[1]} (${history.length})`;
function ctx(s: Store, think: Thinker = echo) {
  const texts = new Texts(s);
  texts.trust("+1 555 0100");
  return { texts, held: HELD, factsOf: (d: Textable) => FACTS(d), think };
}
const ME = "+1 555 0100", GUEST = "friend@example.com";

describe("who can be texted", () => {
  it("is the party and the boxes, each daemon once, an egg never, two of one name told apart", () => {
    expect(HELD.map((d) => [d.name, d.kind])).toEqual([["rovercub", "away"], ["ping", "party"], ["rovercub-2", "party"], ["quill", "boxed"]]);
    expect(HELD.find((d) => d.name === "quill")!.box).toBe(2);
  });
  it("is found by its texted name or its nickname, an @ allowed; and never as DAEMONS", () => {
    expect(whom(HELD, "@RoverCub")!.personality).toBe(1);
    expect(whom(HELD, "rovercub-2")!.personality).toBe(3);
    expect(whom(HELD, "nobody")).toBeNull();
    expect(textables([held(9, "DAEMONS")])[0].name).toBe("daemons-2");
  });
  it("is named in a message in the order it is named", () => {
    expect(named(HELD, "PING and @quill, what do you think?").map((d) => d.name)).toEqual(["ping", "quill"]);
  });
});

describe("the self for a text", () => {
  const away = HELD[0], party = HELD[1], boxed = HELD[3];
  it("gives a daemon away the full self, its dream and its yesterday", () => {
    const t = textSelf(FACTS(away), "away");
    expect(t).toContain("a long lake");
    expect(t).toContain("We walked to the lake.");
    expect(t).toContain("text message");
  });
  it("gives a daemon in the party or a box no days of the companion's, only its own memory, and says where it is", () => {
    for (const d of [party, boxed]) {
      const t = textSelf(FACTS(d), d.kind);
      expect(t).not.toContain("a long lake");        // no dream of the companion's
      expect(t).not.toContain("Run a 5K");           // no goal
      expect(t).not.toContain("GLAD");               // no feelings
      expect(t).toContain("We walked to the lake.");  // its own yesterday, made at night from its texts
      expect(t).toContain(WHERE_LINE[d.kind as "party" | "boxed"]);
      expect(t).toContain("Asks one question.");
    }
  });
  it("gives a guest the short self: never the trainer's name, a dream, a memory or a goal", () => {
    const t = textSelf(FACTS(away), "away", { guest: true });
    for (const never of ["SAGE", "lake", "5K"]) expect(t).not.toContain(never);
    expect(t).toContain("not your trainer");
  });
});

describe("the switchboard", () => {
  it("leaves a message to no daemon to DAEMONS", async () => {
    expect(await switchboard(ctx(store()), { from: ME, text: "who is in my party?" })).toEqual({ route: "daemons" });
  });
  it("brings a daemon into a direct chat, and it answers until DAEMONS is asked back", async () => {
    const c = ctx(store());
    expect(await switchboard(c, { from: ME, text: "talk to RoverCub" })).toMatchObject({ note: "ROVERCUB is here.", answers: [] });
    const r = await switchboard(c, { from: ME, text: "what did you dream?" });
    expect(r).toMatchObject({ route: "here", answers: [{ daemon: "rovercub", kind: "away", answer: "ROVERCUB (0)" }] });
    expect((await switchboard(c, { from: ME, text: "and then?" }) as any).answers[0].answer).toBe("ROVERCUB (1)");
    expect(await switchboard(c, { from: ME, text: "back to DAEMONS" })).toMatchObject({ note: "DAEMONS is here." });
    expect(await switchboard(c, { from: ME, text: "hello" })).toEqual({ route: "daemons" });
  });
  it("answers a name not held in the world", async () => {
    expect(await switchboard(ctx(store()), { from: ME, text: "talk to MISSINGNO" })).toMatchObject({ note: NOT_HELD });
  });
  it("keeps each daemon's history apart, by daemon and by chat", async () => {
    const c = ctx(store());
    await switchboard(c, { from: ME, text: "@rovercub: hi" });
    await switchboard(c, { from: ME, text: "@rovercub: hi again" });
    expect((await switchboard(c, { from: ME, text: "@ping: hi" }) as any).answers[0].answer).toBe("PING (0)");
    expect((await switchboard(c, { from: ME, chat: "another", text: "@rovercub: hi" }) as any).answers[0].answer).toBe("ROVERCUB (0)");
    expect((await switchboard(c, { from: ME, text: "@rovercub: third" }) as any).answers[0].answer).toBe("ROVERCUB (2)");
  });
  it("lets a group chat hold several daemons, each answering when named, in turn, told who answered first", async () => {
    const asked: string[] = [];
    const c = ctx(store(), async (system) => { asked.push(system); return system.match(/You are ([A-Z0-9-]+)/)![1]; });
    const g = { from: ME, chat: "the group", group: true };
    expect(await switchboard(c, { ...g, text: "bring in RoverCub and PING" })).toMatchObject({ note: "ROVERCUB and PING are here." });
    const r = await switchboard(c, { ...g, text: "PING and RoverCub, good morning" }) as any;
    expect(r.answers.map((a: any) => a.answer)).toEqual(["PING", "ROVERCUB"]);
    expect(asked[1]).toContain("PING has already answered");
    expect(asked[0]).toContain("Also here: ROVERCUB");
    // none named: the one who spoke last
    expect((await switchboard(c, { ...g, text: "anyone?" }) as any).answers.map((a: any) => a.answer)).toEqual(["ROVERCUB"]);
    // anyone else in the group shares the daemons there
    expect((await switchboard(c, { ...g, from: "+1 555 0199", text: "PING?" }) as any).answers[0].answer).toBe("PING");
    expect(await switchboard(c, { ...g, text: "PING, go" })).toMatchObject({ note: "PING has gone." });
  });
  it("holds three daemons in a group at most", async () => {
    const c = ctx(store()), g = { from: ME, chat: "g", group: true };
    await switchboard(c, { ...g, text: "bring in rovercub, ping and quill" });
    expect(await switchboard(c, { ...g, text: "bring in rovercub-2" })).toMatchObject({ note: "A chat holds 3 daemons at most." });
  });
  it("gives a guest the short self and its own history, never DAEMONS", async () => {
    const asked: string[] = [];
    const c = ctx(store(), async (system) => { asked.push(system); return "hi"; });
    expect(await switchboard(c, { from: GUEST, text: "who is in your party?" })).toMatchObject({ note: GUEST_HELLO, guest: true });
    await switchboard(c, { from: GUEST, text: "talk to rovercub" });
    expect(await switchboard(c, { from: GUEST, text: "hello!" })).toMatchObject({ guest: true, answers: [{ answer: "hi" }] });
    expect(asked[0]).not.toContain("SAGE");
    expect(c.texts.day(1, new Date(0))).toEqual([]);   // a guest's texts are never the night's
  });
  it("answers a blocked sender with nothing at all", async () => {
    const c = ctx(store());
    c.texts.block(GUEST);
    expect(await switchboard(c, { from: GUEST, text: "talk to rovercub" })).toEqual({ route: "quiet" });
  });
  it("drops a daemon traded away since it was brought in", async () => {
    const s = store(), c = ctx(s);
    await switchboard(c, { from: ME, text: "talk to quill" });
    expect(await switchboard({ ...c, held: HELD.filter((d) => d.name !== "quill") }, { from: ME, text: "hi" })).toMatchObject({ note: NOT_HELD });
  });
  it("keeps no number: a sender and a chat are hashes", async () => {
    const s = store(), c = ctx(s);
    await switchboard(c, { from: ME, text: "@ping: hi" });
    const rows = JSON.stringify(s.db.prepare("SELECT * FROM texts").all()) + JSON.stringify(s.db.prepare("SELECT * FROM settings").all());
    // the whole number and its digits, never a bare "555": a timestamp's milliseconds (".555Z") or a hash can hold that
    for (const kept of [ME, ME.replace(/\D/g, ""), "5550100"]) expect(rows).not.toContain(kept);
  });
});

describe("the night reads the day's texts (docs/TEXTING.md 3.3)", async () => {
  const { dayMaterial, textsSaid, TEXTS_QUOTED } = await import("../src/psyche/memory.js");
  const day = { from: new Date("2026-12-01T00:00:00"), to: new Date("2026-12-02T00:00:00") };
  const at = (h: number, d = 1) => new Date(`2026-12-0${d}T${String(h).padStart(2, "0")}:00:00`);

  it("reads the trainer's texts with that daemon from that day, and only counts a guest's", () => {
    const s = store(), t = new Texts(s);
    t.keep(1, ME, ME, "did you sleep?", "like a stone on the lake", false, at(9));
    t.keep(1, ME, ME, "what's tomorrow?", "the 5K, slowly", false, at(23));
    t.keep(1, ME, ME, "yesterday's", "not tonight's", false, at(9, 3));   // another day
    t.keep(2, ME, ME, "hi ping", "hi", false, at(10));                   // another daemon
    t.keep(1, GUEST, GUEST, "who are you?", "a daemon", true, at(11));   // a guest
    expect(t.day(1, day.from, day.to).map((x) => x.said)).toEqual(["did you sleep?", "what's tomorrow?"]);
    expect(t.guests(1, day.from, day.to)).toBe(1);
    const m = dayMaterial(s, day.from, day.to, { texts: t.day(1, day.from, day.to), guestTexts: t.guests(1, day.from, day.to) });
    expect(m).toContain(`Your trainer wrote to you by text 2 times: they wrote "did you sleep?" and you answered "like a stone on the lake"`);
    expect(m).toContain("Someone who is not your trainer wrote to you once.");
    expect(m).not.toContain("who are you");
    expect(m).not.toContain("hi ping");
  });
  it("says nothing of texts on a day with none", () => {
    expect(textsSaid([], 0)).toBe("");
    expect(dayMaterial(store(), day.from, day.to, {})).not.toContain("text");
  });
  it("keeps a long day to its first and last texts, each clipped", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ said: `message ${i} ${"x".repeat(300)}`, answer: `reply ${i}` }));
    const said = textsSaid(many);
    expect(said).toContain("20 times; the first and the last of it");
    expect(said.match(/they wrote/g)).toHaveLength(TEXTS_QUOTED);
    expect(said).toContain("message 0 ");
    expect(said).toContain("reply 19");
    expect(said).not.toContain("reply 10");
    expect(said).toContain("…");
  });
});
