// C-870: what the DAEVO card decides (app/state/daevo.ts)
import { describe, expect, it } from "vitest";

const app = (f: string) => import(/* @vite-ignore */ new URL(`../../app/${f}`, import.meta.url).pathname) as Promise<any>;
const { bringable, movedLine, refusalWords, pairedSince, peopleChanged, DAEVO_WORDS } = await app("state/daevo.ts");

const away = [
  { personality: 101, slot: 0, species: 1, nickname: "EMBER", name: "EMBERLING", level: 5 },
  { personality: 102, slot: 1, species: 2, nickname: "", name: "MOSSBACK", level: 5 },
  { personality: 103, slot: 2, species: 3, nickname: "ROOK", name: "ROOKLET", level: 5 },
  { personality: 104, slot: 3, species: 4, nickname: "PIP", name: "PIPKIN", level: 5 },
];
const device = (id: string, daemon: any) => ({ id, kind: "cardputer", via: "wifi", lastSeen: "", here: true, firmware: null, battery: null, daemon }) as any;
const tvs = [{ device: "tv-1", name: "Living room", added: 10 }, { device: "tv-2", name: "Den", added: 20 }];
const sofa = (daemons: number[], readable = true) => ({ party: { lead: daemons[0] ?? null, daemons }, most: 6, shown: [], readable });
const sofas = { "tv-1": sofa([101]), "tv-2": sofa([104]) };
const nameOf = () => "the Cardputer";

describe("C-870: the DAEVO card's decisions", () => {
  it("offers every daemon out of the game that is not on this sofa, saying where each is", () => {
    expect(bringable("tv-1", away, [device("card-1", away[2])], tvs, sofas, nameOf)).toEqual([
      { personality: 102, name: "MOSSBACK", from: null, label: "MOSSBACK" },
      { personality: 103, name: "ROOK", from: "the Cardputer", label: "ROOK, in the Cardputer" },
      { personality: 104, name: "PIP", from: "Den's sofa", label: "PIP, on Den's sofa" },
    ]);
  });
  it("lets the sofa win if the data puts one in two places", () => {
    const [pip] = bringable("tv-1", [away[3]], [device("card-1", away[3])], tvs, sofas, nameOf);
    expect(pip.from).toBe("Den's sofa");
  });
  it("offers nobody when all are on this sofa, or none is out", () => {
    expect(bringable("tv-1", away.slice(0, 1), [], tvs, sofas, nameOf)).toEqual([]);
    expect(bringable("tv-1", [], [], tvs, sofas, nameOf)).toEqual([]);
  });
  it("reads a TV with no sofa yet as an empty one", () => {
    expect(bringable("tv-3", away, [], tvs, {}, nameOf)).toHaveLength(4);
  });
  it("says where a daemon came from, and nothing when it came from nowhere", () => {
    expect(movedLine("ROOK", "the Cardputer")).toBe("ROOK left the Cardputer for the sofa.");
    expect(movedLine("PIP", "Den's sofa")).toBe("PIP left Den's sofa for this one.");
    expect(movedLine("MOSSBACK", null)).toBeNull();
  });
  it("gives each of the hub's bare refusals a sentence, and leaves other words alone", () => {
    for (const bare of ["full", "home", "taken", "name", "not here", "tv", "unknown member"]) {
      expect(refusalWords(bare)).not.toBe(bare);
      expect(refusalWords(bare)).toMatch(/[.]$/);
    }
    expect(refusalWords("only a phone or the hub names people")).toBe("only a phone or the hub names people");
    expect(refusalWords("toString")).toBe("toString");
  });
  it("tells a full household from a full sofa", () => {
    expect(refusalWords("full", "people")).toBe(DAEVO_WORDS.householdFull);
    expect(refusalWords("full")).not.toBe(DAEVO_WORDS.householdFull);
    expect(refusalWords("taken", "people")).toBe(refusalWords("taken"));
  });
  it("sees a change to the people that landed though its answer was a failure", () => {
    const ada = { id: "p1", name: "Ada" }, bea = { id: "p2", name: "Bea" };
    const now = { members: [ada, bea], me: "p1" };
    expect(peopleChanged({ op: "add", name: " Bea " }, [ada], now)).toBe(true);
    expect(peopleChanged({ op: "add", name: "Bea" }, [ada, bea], now)).toBe(false);   // someone had that name already
    expect(peopleChanged({ op: "rename", id: "p2", name: "Bea" }, [ada, { id: "p2", name: "Bee" }], now)).toBe(true);
    expect(peopleChanged({ op: "rename", id: "p2", name: "Ada" }, [ada, bea], now)).toBe(false);
    expect(peopleChanged({ op: "remove", id: "p3" }, [ada, bea, { id: "p3", name: "Den" }], now)).toBe(true);
    expect(peopleChanged({ op: "remove", id: "p2" }, [ada, bea], now)).toBe(false);
    expect(peopleChanged({ op: "me", id: "p1" }, [ada, bea], now)).toBe(true);
    expect(peopleChanged({ op: "me", id: null }, [ada, bea], now)).toBe(false);
  });
  it("sees a new TV, and the same TV pairing again", () => {
    expect(pairedSince(tvs, tvs)).toBeNull();
    expect(pairedSince(tvs, [...tvs, { device: "tv-3", name: "Attic", added: 30 }])?.device).toBe("tv-3");
    expect(pairedSince(tvs, [tvs[0], { ...tvs[1], added: 99 }])?.device).toBe("tv-2");
    expect(pairedSince(tvs, [tvs[0]])).toBeNull();            // one forgotten meanwhile is not a pairing
    expect(pairedSince([], [])).toBeNull();
  });
  it("keeps its words free of the long dash", () => {
    const all = JSON.stringify(DAEVO_WORDS, (_k, v) => typeof v === "function" ? v("x", "y") : v);
    expect(all).not.toContain("\u2014");
  });
});
