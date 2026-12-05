// C-302 (the user, 2026-11-05: "Drinking we could show a small glass of water that goes from full to 2/3 to 1/3 to empty
// while the sound plays. For food we could have a sprite of some food that is fully drawn then 2/3 (bites out of it) to
// 1/3 to empty ... In the future we might add ability to choose what u feed or drink so keep that in mind"): what the
// daemon is given, drawn in the den beside it and eaten or drunk in four stages over the care's phrase, then gone.
//
// Each is a PROVISION: an id, food or drink, its four frames (full, two thirds, a third, empty) as rows of pixels, and the
// colour of each letter in them. A choice of what to feed or drink, later, is a longer list and a remembered id -- nothing
// here changes. The frames may be drawn by hand; the two below are made from one drawing each, so a new one can be too.
import { tuneNotes } from "../sound/tuneSound";
import type { Provision } from "../shared/ui/served";   // C-752: the shape of what is served, with the den that draws it

// A red fruit, bitten from the right, then down to the core, then only crumbs on the floor -- drawn by hand, 'f' the
// inside where it was bitten (DRAFT; the user kept this look, 2026-11-05)
const FRUIT = [
  "......s.....",
  "......sll...",
  "...rrrsrr...",
  "..rrrrrrrr..",
  ".rhhrrrrrrr.",
  ".rhrrrrrrrr.",
  ".rrrrrrrrrr.",
  ".rrrrrrrrrr.",
  ".rrrrrrrrrd.",
  "..rrrrrrdd..",
  "...rrrrdd...",
  "....rr.rr...",
];
const TWO_BITES = [
  "......s.....",
  "......sll...",
  "...rrrsrr...",
  "..rrrrrrrf..",
  ".rhhrrrrf...",
  ".rhrrrrf....",
  ".rrrrrrf....",
  ".rrrrrrrf...",
  ".rrrrrrrrf..",
  "..rrrrrrdf..",
  "...rrrrdd...",
  "....rr.rr...",
];
const CORE = [
  "......s.....",
  "......sll...",
  "....rrsr....",
  "....frrf....",
  ".....frf....",
  ".....frf....",
  ".....frf....",
  ".....frf....",
  "....frrrf...",
  "...frrrrdf..",
  "...rrrrdd...",
  "....rr.rr...",
];
const CRUMBS = [...Array(10).fill("............"), "............", "..f....f..f."];

// A small glass of water, the water going down a third at a time (DRAFT)
const glass = (level: number) => Array.from({ length: 12 }, (_, y) => {
  if (y === 11) return ".gggggggg.";
  if (y === 0) return "g........g";
  const wet = y >= 11 - level;
  return "g" + (wet ? (y === 11 - level ? "hwwwwwwh" : "wwwwwwww") : "........") + "g";
});

export const PROVISIONS: Record<string, Provision> = {
  fruit: { id: "fruit", kind: "food", name: "a fruit", frames: [FRUIT, TWO_BITES, CORE, CRUMBS],
           ink: { r: "#d8443c", h: "#f39486", d: "#a8302b", s: "#6b4a2b", l: "#5cae4a", f: "#f4e3b0" } },
  water: { id: "water", kind: "drink", name: "a glass of water", frames: [glass(9), glass(6), glass(3), glass(0)],
           ink: { g: "rgba(225,240,250,0.85)", w: "#4fa3e0", h: "#bfe3fa" } },
};
// what each care gives until the player can choose (C-302: a remembered id will stand here)
export const GIVEN: Record<"feed" | "water", string> = { feed: "fruit", water: "water" };

// how long the care's phrase plays (server/data/tunes.json), so the stages keep to it
export const phraseMs = (care: "feed" | "water") =>
  (tuneNotes(care === "feed" ? "FED" : "WATERED") ?? []).reduce((n, [, ms]) => n + ms, 0) || 1100;

