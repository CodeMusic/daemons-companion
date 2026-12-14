// C-739 (the user, 2026-12-04: "little unique short jingles ... action or sites have more notes where as a back or close
// option is like ~2 or 3 notes max"): a motif for each site and a short figure for each button, on the day's note and the
// save's instrument as the care phrases are (tuneSound.ts). SOUND EFFECTS (WIDGET SETTINGS, and the app's SETTINGS) turns
// these off; the care's own phrases, the music and the voice are never these. Notes: [semitones over the day's note, ms].
import { soundOf } from "./tuneSound";
import { sfxOn } from "../state/widgetConfig";

type Notes = [number, number][];
export const JINGLES: Record<string, Notes> = {
  // a site: five to seven notes, its own shape
  "site:gate": [[0, 110], [7, 110], [12, 160], [11, 90], [12, 260]],                          // a door swung open, a fanfare
  "site:dashboard": [[0, 90], [4, 90], [7, 90], [4, 90], [9, 90], [7, 220]],                   // the lanes at their keys
  "site:eudaimonia": [[0, 140], [2, 140], [4, 140], [7, 140], [9, 140], [12, 320]],           // a sprout opening
  "site:engine": [[-12, 100], [-5, 100], [-12, 100], [-5, 100], [0, 100], [-5, 240]],         // the machinery turning over
  "site:hoard": [[12, 90], [16, 90], [19, 90], [24, 90], [19, 90], [16, 90], [12, 260]],      // the chest's glitter
  "site:blog": [[7, 90], [5, 90], [7, 90], [9, 140], [7, 90], [12, 260]],                     // a pen across a page
  "site:downdrift": [[12, 160], [9, 160], [7, 160], [4, 160], [0, 340]],                      // drifting down
  "site:projects": [[0, 90], [0, 90], [5, 90], [5, 90], [9, 90], [12, 220]],                  // one ticket after another
  "site:social": [[4, 90], [7, 90], [4, 90], [9, 120], [12, 90], [16, 240]],                  // chatter, then a laugh
  // a way back or away: two or three
  close: [[7, 110], [0, 220]],
  home: [[4, 110], [0, 200]],
  back: [[5, 100], [0, 180]],
  // the widget's SITES and CARE, and the app's own buttons
  sites: [[0, 90], [4, 90], [7, 160]],
  care: [[7, 90], [4, 90], [0, 160]],
  gear: [[0, 80], [5, 140]],
  show: [[0, 80], [7, 140]],
  hide: [[7, 80], [0, 140]],
  talk: [[0, 90], [12, 160]],
};
export type JingleName = keyof typeof JINGLES;

// the day's note, as tunes.h's dayRoot and the widget's (Care.swift): Sunday C ... Saturday B
const dayRoot = () => [72, 74, 76, 77, 79, 81, 83][new Date().getDay()];

let player: import("expo-audio").AudioPlayer | null = null;
/** play a jingle, unless SOUND EFFECTS is off. Never throws: a jingle is never worth an error. */
export function jingle(name: string) {
  const notes = JINGLES[name];
  if (!notes || !sfxOn()) return;
  try {
    const root = dayRoot();
    const uri = soundOf(`jingle-${name.replace(":", "-")}-${root}`, notes, root, 1);
    const audio: typeof import("expo-audio") = require("expo-audio");
    if (!player) player = audio.createAudioPlayer(null);
    player.replace({ uri }); player.play();
  } catch { /* quiet is fine */ }
}
