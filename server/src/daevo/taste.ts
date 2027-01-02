// BRAIN: none -- storage: who is watching each TV, and every rating each member has given
// The hub's only: never imported by core.ts, routes.ts, carry.ts, party.ts or tvs.ts (those reach the phone's bundle).
// C-860: a rating is one of seven steps, -3 to 3, and every one is kept: the taste map later shows the evidence.
// C-863: the ratings are items in DAEVO's space (space.ts); who is watching stays in a table.
import { AHEAD } from "@daemons/praxis";
import type { Store } from "../shared/store.js";
import { daevoSpace, keepRating, moveOldTables } from "./space.js";

export type Step = -3 | -2 | -1 | 0 | 1 | 2 | 3;
/** `by` is the personality of the daemon that asked, if one did */
export type Rating = { member: string; title: string; step: Step; at: number; by: number | null };
const isStep = (v: unknown): v is Step => Number.isInteger(v) && (v as number) >= -3 && (v as number) <= 3;
const isTitle = (v: unknown): v is string => typeof v === "string" && v.length >= 1 && v.length <= 200;

export class Taste {
  private store: Store;

  constructor(store: Store) {
    this.store = store;
    store.db.exec("CREATE TABLE IF NOT EXISTS daevo_watching (tv TEXT NOT NULL, member TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (tv, member))");
    moveOldTables(store);
  }

  /** members' ids, in the order they were named */
  watching(tv: string): string[] {
    const rows = this.store.db.prepare("SELECT member FROM daevo_watching WHERE tv = ? ORDER BY position").all(tv) as { member: string }[];
    return rows.map((r) => r.member);
  }

  setWatching(tv: string, members: string[], known: (m: string) => boolean): string[] {
    const each = [...new Set(members)];
    if (!each.every((m) => known(m))) throw new Error("unknown member");
    this.store.together(() => {
      this.store.db.prepare("DELETE FROM daevo_watching WHERE tv = ?").run(tv);
      const add = this.store.db.prepare("INSERT INTO daevo_watching (tv, member, position) VALUES (?, ?, ?)");
      each.forEach((m, i) => add.run(tv, m, i));
    });
    return each;
  }

  /** the TV is gone; every rating stays, being the member's */
  forget(tv: string): void { this.store.db.prepare("DELETE FROM daevo_watching WHERE tv = ?").run(tv); }

  /** the person is gone; out of every watching list, every rating stays */
  forgetMember(id: string): void { this.store.db.prepare("DELETE FROM daevo_watching WHERE member = ?").run(id); }

  rate(member: string, title: string, step: number, by: number | null, known: (m: string) => boolean): Rating {
    if (!isStep(step)) throw new Error("step");
    if (!known(member)) throw new Error("unknown member");
    if (!isTitle(title)) throw new Error("title");
    const rating: Rating = { member, title, step, at: this.store.now(), by };
    keepRating(this.store.life.px, rating);
    return rating;
  }

  /** newest first; one row a title, the latest */
  ratings(member: string): Rating[] {
    const latest = new Map<string, Rating>();
    for (const r of this.given(member).reverse()) if (!latest.has(r.title)) latest.set(r.title, r);
    return [...latest.values()];
  }

  /** every rating ever given, oldest first */
  history(member: string, title: string): Rating[] { return this.given(member).filter((r) => r.title === title); }

  /** a member's every rating, oldest first; of two at one moment, in the order they were given. A paired phone can sync
   *  any item in, so only what rate() could have left is read (a clock may be a day ahead), and the rest stays unread. */
  private given(member: string): Rating[] {
    const px = this.store.life.px, space = daevoSpace(px, false), latest = this.store.now() + AHEAD;
    if (typeof member !== "string" || !space) return [];
    const all: { made: string; rating: Rating }[] = [];
    for (const { made, title: named, fields: { member: whose, words, step, at, by = null } } of px.items(space, { kind: "rating" })) {
      const title = typeof words === "string" ? words : named;
      if (whose !== member || !isStep(step) || !isTitle(title)) continue;
      if (typeof at !== "number" || !Number.isFinite(at) || at > latest) continue;
      if (by !== null && !Number.isInteger(by)) continue;
      all.push({ made, rating: { member, title, step, at, by: by as number | null } });
    }
    return all.sort((a, b) => a.rating.at - b.rating.at || a.made.localeCompare(b.made)).map((x) => x.rating);
  }
}
