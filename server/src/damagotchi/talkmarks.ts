// A talk's two marks over a daemon's head (C-138), 8x8 as expressions.ts draws them, two frames each: the BOX-3's whole face
// (face.ts) and the app's den while it is held to talk (C-684). No node: imports -- the phone reads them too.
import type { Mark } from "./expressions.js";

const mark = (rgb: [number, number, number], ...rows: string[]): Mark => ({ rgb, rows });
export const HEARD_MARKS: Mark[] = [                  // sound arriving: one ring, then two
  mark([120, 200, 255], "........", "..##....", "....#...", ".....#..", ".....#..", "....#...", "..##....", "........"),
  mark([120, 200, 255], "##......", "..##....", "#...#...", ".#...#..", ".#...#..", "#...#...", "..##....", "##......"),
];
export const THINKING_MARKS: Mark[] = [               // a thought rising: two dots, then the bubble
  mark([235, 235, 245], "........", "........", "........", "........", "...##...", "...##...", "........", "#......."),
  mark([235, 235, 245], "..####..", ".#oooo#.", ".#oooo#.", "..####..", "...##...", "...##...", "........", "#......."),
];
