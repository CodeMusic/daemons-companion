// BRAIN: none -- storage: the HOME space that holds DAEVO's people and ratings, so the household's backup does
// The hub's only: never imported by core.ts, routes.ts, carry.ts, party.ts or tvs.ts (those reach the phone's bundle).
// C-863: what is on PRAXIS is backed up and synced to paired phones, so no key of any kind goes in here: which phone is
// whose, who is watching, the TVs, the party and the library stay in tables, and start empty after a restore.
import type { Form, Praxis } from "@daemons/praxis";
import { ensureSpace, spaceOf } from "../lifemanagement/practice.js";
import type { Store } from "../shared/store.js";

const TEXT = { type: "text" as const }, NUM = { type: "number" as const }, KEPT = [{ name: "kept", phase: "open" as const }];
/** times are ms. A person is titled by its name, a rating by its film's title; `words` is a title the engine would not
 *  take (nothing but spaces). `step` is a number because the engine's own "rating" is 0 to 5. */
export const DAEVO_FORM: Form = { name: "daevo", version: 1, kinds: {
  person: { title: "Person", prefix: "PERSON", states: KEPT, fields: { person: TEXT, added: NUM, gone: NUM } },                      // DRAFT
  rating: { title: "Rating", prefix: "RATING", states: KEPT, fields: { member: TEXT, step: NUM, at: NUM, by: NUM, words: TEXT } },   // DRAFT
} };

/** DAEVO's space; null when there is none and it is not to be made */
export const daevoSpace = (px: Praxis, make: boolean): string | null =>
  make ? ensureSpace(px, DAEVO_FORM, { title: "DAEVO", prefix: "DAEVO" }) : spaceOf(px, DAEVO_FORM);

export function keepPerson(px: Praxis, p: { id: string; name: string; added: number; gone: number | null }): void {
  px.make(daevoSpace(px, true)!, "person", { title: p.name, person: p.id, added: p.added, gone: p.gone });
}
export function keepRating(px: Praxis, r: { member: string; title: string; step: number; at: number; by: number | null }): void {
  const title = r.title.trim() ? { title: r.title } : { title: "-", words: r.title };
  px.make(daevoSpace(px, true)!, "rating", { ...title, member: r.member, step: r.step, at: r.at, by: r.by });
}

/** the tables people and ratings were kept in before: every row made an item and both tables dropped, or nothing changed */
export function moveOldTables(store: Store): void {
  const px = store.life.px;   // made before the transaction: a rollback must not take LIFE from under it
  const has = (table: string) => !!store.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  const people = has("daevo_people"), ratings = has("daevo_ratings");
  if (!people && !ratings) return;
  const count = (kind: string) => { const s = daevoSpace(px, false); return s ? px.items(s, { kind }).length : 0; };
  try {
    store.together(() => {
      const move = <R>(kind: string, rows: R[], keep: (px: Praxis, row: R) => void) => {
        const before = count(kind);
        for (const row of rows) keep(px, row);
        if (count(kind) !== before + rows.length) throw new Error(`DAEVO: ${rows.length} ${kind} rows did not all move`);
      };
      if (people) move("person", store.db.prepare("SELECT id, name, added, gone FROM daevo_people ORDER BY added, rowid").all() as
        Parameters<typeof keepPerson>[1][], keepPerson);
      if (ratings) move("rating", store.db.prepare(`SELECT member, title, step, at, asked_by AS "by" FROM daevo_ratings ORDER BY at, id`).all() as
        Parameters<typeof keepRating>[1][], keepRating);
      store.db.exec("DROP TABLE IF EXISTS daevo_people; DROP TABLE IF EXISTS daevo_ratings;");
    });
  } catch (e) {
    throw new Error(`DAEVO: its people and ratings could not be moved, and nothing was changed: ${(e as Error)?.message ?? e}`, { cause: e });   // DRAFT
  }
}
