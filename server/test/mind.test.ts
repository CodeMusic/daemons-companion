// C-254: the mind portal's NOW (each feeling, its colour, the room's weather, the event behind the strongest) and the
// dream the save carries, read back from VAR_0x40D4..0x40D7 as SYNC wrote it. Synthetic saves (build_save.ts).
import { describe, expect, it } from "vitest";
import { sync, type Host } from "../src/core.js";
import { Store } from "../src/shared/db.js";
import { checkNight, DREAM_TITLES, dreamImage, keepLenses, keepNight, TONE_BITS, toneOfBits, type Night } from "../src/damagotchi/dreams.js";
import { DEFAULT_CONFIG, mindNew, mindRead, type Cause, type Mood, type State } from "../src/psyche/mind/index.js";
import { FELT, gameDream, LOW_COLOUR, LOW_WEATHER, mindNow, ORDINARY } from "../src/damagotchi/mind.js";
import { buildSave } from "./build_save.js";

// T-831: NOW reads ONE MIND's State -- each mood as a face sees it (a mood less half its base), on 0..100
const T = Date.parse("2026-11-11T08:00:00Z");
const REST = mindRead(mindNew({ O: 0, C: 0, E: 0, A: 0, N: 0 }, T), T, DEFAULT_CONFIG);
const f = (o: Partial<Mood> & { restless?: number; strongest?: Cause | null }): State => {
  const { restless = 0, strongest = null, ...mood } = o;
  return { ...REST, mood: { ...REST.mood, ...mood }, restless, strongest };
};

describe("C-254: NOW", () => {
  it("lists the moods strongest first, each in the words a model is given and its colour", () => {
    const n = mindNow(f({ glad: 6.2, sad: 2.2, afraid: -3 }));
    expect(n.felt.map((x) => x.name).slice(0, 3)).toEqual(["GLAD", "CALM", "SAD"]);
    expect(n.felt[0]).toEqual({ name: "GLAD", value: 62, said: "GLAD", colour: FELT.GLAD.colour });
    expect(n.felt[2].said).toBe("a little SAD");
    expect(n.felt).toHaveLength(8);
    expect(n.weather).toBe(FELT.GLAD.weather);
    expect(n.colour).toBe(FELT.GLAD.colour);
  });
  it("names afraid's far side CALM, and adds RESTLESS only once it is felt", () => {
    const n = mindNow(f({ afraid: 4, restless: 1.9 }));
    expect(n.felt[0].name).toBe("AFRAID");
    expect(n.felt.map((x) => x.name)).not.toContain("RESTLESS");
    expect(n.weather).toBe(FELT.AFRAID.weather);
    expect(mindNow(f({ restless: 4.8 })).felt[0]).toMatchObject({ name: "RESTLESS", said: "a little RESTLESS" });
  });
  it("lists a lonely daemon's COMPANIONSHIP first, at its low value, with its colour and its low word", () => {
    const n = mindNow(f({ companionship: -6 }));
    expect(n.felt[0]).toEqual({ name: "COMPANIONSHIP", value: 60, said: "LONELY", colour: FELT.COMPANIONSHIP.colour });
    expect(FELT.COMPANIONSHIP.colour).toBe("#d98bb0");
    expect(FELT.EXCITEMENT.weather).toBe("bright gusts");
  });
  it("gives a low end its own weather and a muted room, never its high end's (review)", () => {
    const n = mindNow(f({ glad: -4 }));
    expect(n.felt[0]).toMatchObject({ name: "GLAD", said: "a little JOYLESS" });
    expect(n.weather).toBe(LOW_WEATHER.glad);
    expect(n.weather).not.toBe(FELT.GLAD.weather);
    expect(n.colour).toBe(LOW_COLOUR);
    expect(mindNow(f({ companionship: -5 })).weather).toBe(LOW_WEATHER.companionship);
  });
  it("keeps an ordinary sky when nothing is felt", () => {
    const n = mindNow(f({ glad: 1.96, sad: 0.6 }));
    expect(n.felt[0]).toMatchObject({ name: "GLAD", said: "at ease" });       // too slight to be said, however it rounds
    expect(n.felt.find((x) => x.name === "SAD")!.said).toBe("not SAD");
    expect(n.weather).toBe(ORDINARY);
    expect(n.colour).toBeNull();
    expect(n.cause).toBeNull();
  });
  it("tells the event behind the strongest push in words", () => {
    const at = Date.parse("2026-11-11T08:00:00Z"), iso = new Date(at).toISOString();
    expect(mindNow(f({ glad: 2, strongest: { kind: "feed", why: "", at, axis: "glad", size: 1 } })).cause)
      .toEqual({ said: "it ate", at: iso, name: "GLAD" });
    expect(mindNow(f({ strongest: { kind: "woken", why: "", at, axis: "afraid", size: 1 } })).cause?.name).toBe("AFRAID");
    expect(mindNow(f({ strongest: { kind: "sleep", why: "", at, axis: "afraid", size: -2 } })).cause?.name).toBe("CALM");
  });
});

const OT = 0x00ab1234;
const host = (): Host & { bytes: Uint8Array } => {
  const h = { edition: "CONTENT" as const, bytes: buildSave({ player: "ROVER", trainerId: OT, slots: [{ counter: 8, party: [
    { personality: 0x2f, otId: OT, species: 4, nickname: "LABEL", level: 9 }] }] }),
    save: { read: () => h.bytes, write: (b: Uint8Array) => { h.bytes = b; return null; } } };
  return h;
};
const night = (to: string, hours: number, stirs: number, tucked = false) =>
  checkNight({ from: new Date(Date.parse(to) - hours * 3600000).toISOString(), to, stirs, tucked }) as Night;
const who = { nickname: "LABEL", species: 4, personality: 0x2f, device: "t-watch-ultra-f351d4" };

describe("C-254: the game's dream", () => {
  it("is null before any dream is carried", () => {
    const h = host(), store = new Store(":memory:");
    sync(h, store);
    expect(gameDream(h.bytes)).toBeNull();
  });
  it("reads back the dream SYNC wrote: its title, how it went, its hours and the nights", () => {
    const h = host(), store = new Store(":memory:");
    sync(h, store);
    keepNight(store, night("2026-10-28T11:00:00Z", 3, 0), who);
    const last = keepNight(store, night("2026-10-29T11:00:00Z", 8, 1, true), who);
    sync(h, store);
    expect(gameDream(h.bytes)).toEqual({ title: DREAM_TITLES[dreamImage(last)], quality: "vivid", tucked: true, hours: 8,
                                         nights: 2, rested: 1, tone: "still" });
  });
  it("carries the night's tone in bits 3-4, and the quality and image read as before (the dreams plan, Task 7)", () => {
    const h = host(), store = new Store(":memory:");
    sync(h, store);
    const last = keepNight(store, night("2026-10-29T11:00:00Z", 8, 1, true), who);
    keepLenses(store, last.id, { title: "A DOOR", left: "I dreamt a.", right: "I dreamt b.", text: "I dreamt a door.", tone: "uneasy" });
    sync(h, store);
    expect(gameDream(h.bytes)).toMatchObject({ title: DREAM_TITLES[dreamImage(last)], quality: "vivid", tucked: true, tone: "uneasy" });
    expect(toneOfBits((3 << 8) | 3 | 4 | (TONE_BITS.bright << 3))).toBe("bright");
    expect(toneOfBits(3)).toBe("still");
  });
});
