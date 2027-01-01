// BRAIN: none -- the hub's ambient sets, kept on a sleep shelf of their own
// C-849: every (season, month) set the coming days need is grown through twilight ahead of time (psyche/ambient.ts
// names them), a year ahead, so a year's sets (sixteen, a season turning in four months) are all kept; a piece is a sleep piece in all but its words, so it is made, kept, served and survives a restart as one.
import { SleepTracks, type SleepDoor, type SleepFile } from "./sleeptracks.js";
import type { Lanes } from "./musicsets.js";
import { AMBIENT_PARTS, ambientRecipe, setFor, setsAhead, type AmbientPart, type SetName } from "../psyche/ambient.js";
import type { Edition, Season } from "../psyche/seasons.js";

export type AmbientSet = SetName & { keyscale: string; today: boolean; pieces: { id: string; part: AmbientPart; seconds?: number }[] };
const WHO = { species: 0, nickname: "THE HOUSE", said: "C-849" };

export class AmbientSets {
  readonly shelf: SleepTracks;
  constructor(dir: string, door: () => SleepDoor | null, lanes: Lanes,
              wait?: (ms: number) => Promise<unknown>, pollMs?: number) {
    this.shelf = new SleepTracks(dir, door, wait, pollMs, lanes, Infinity);   // bounded by its keys, never let go by age
  }
  // asks, through twilight, every piece the coming year needs and the shelf has not got, nearest first; how many
  ensure(edition: Edition, now = new Date(), days = 366): number {
    let asked = 0;
    for (const s of setsAhead(edition, now, days))
      for (const part of AMBIENT_PARTS) {
        const r = ambientRecipe(s.season, s.month, part);
        if (this.shelf.list().some((t) => t.key === r.key && t.state !== "failed")) continue;
        try { this.shelf.ask(r, WHO, false, "twilight"); asked++; } catch { return asked; }   // no door yet
      }
    return asked;
  }
  // today's set when all of it is ready, else the newest set that is
  current(edition: Edition, now = new Date()): AmbientSet | null {
    const ready = this.shelf.list().filter((t) => t.state === "ready" && t.key.startsWith("amb-"));
    const setOf = (s: SetName): AmbientSet | null => {
      const pieces = AMBIENT_PARTS.map((part) => {
        const t = ready.find((x) => x.key === ambientRecipe(s.season, s.month, part).key);
        return t ? { id: t.id, part, ...(t.seconds ? { seconds: t.seconds } : {}) } : null;
      });
      if (pieces.some((p) => !p)) return null;
      return { ...s, keyscale: ambientRecipe(s.season, s.month, "bed").keyscale, today: false, pieces: pieces as AmbientSet["pieces"] };
    };
    const today = setOf(setFor(edition, now));
    if (today) return { ...today, today: true };
    for (const t of ready) {   // newest first
      const m = /^amb-(winter|spring|summer|autumn)-m(\d+)-/.exec(t.key);
      const s = m ? setOf({ season: m[1] as SetName["season"], month: Number(m[2]) }) : null;
      if (s) return s;
    }
    return null;
  }
  // lets a month's pieces go, or one part, or one season's (not one being made), so ensure grows them again; how many
  regrow(month: number, part?: AmbientPart, season?: Season): number {
    return this.shelf.list().filter((t) => new RegExp(`^amb-${season ?? "[a-z]+"}-m${month}-${part ? `${part}$` : ""}`).test(t.key))
      .filter((t) => this.shelf.forget(t.id)).length;
  }
  making(): number { return this.shelf.list().filter((t) => t.state === "making" || t.state === "waiting").length; }
  file(id: string, name: string): string | null { return this.shelf.file(id, name as SleepFile); }
}
