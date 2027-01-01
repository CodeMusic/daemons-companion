// BRAIN: none -- storage: the people the family named, and which of them each paired phone says it is
// The hub's only: never imported by core.ts, routes.ts, carry.ts, party.ts or tvs.ts (those reach the phone's bundle).
// C-860: a person is someone the family named, never a key. A removed one keeps its row, so its ratings are nobody else's.
// A re-paired phone has a new key, so its `me` is null until it says again; the person and every rating stay.
import { randomBytes } from "node:crypto";
import type { Store } from "../shared/store.js";

export const PEOPLE_MOST = 12, NAME_MOST = 40;
export type Person = { id: string; name: string };

export class People {
  private store: Store;

  constructor(store: Store) {
    this.store = store;
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS daevo_people (id TEXT PRIMARY KEY, name TEXT NOT NULL, added INTEGER NOT NULL, gone INTEGER);
      CREATE TABLE IF NOT EXISTS daevo_people_keys (person_key TEXT PRIMARY KEY, id TEXT NOT NULL);`);
  }

  /** those not removed, in the order they were added */
  list(): Person[] {
    const rows = this.store.db.prepare("SELECT id, name FROM daevo_people WHERE gone IS NULL ORDER BY added, rowid").all() as Person[];
    return rows.map((r) => ({ ...r }));
  }

  known(id: unknown): boolean {
    return typeof id === "string" && !!this.store.db.prepare("SELECT 1 FROM daevo_people WHERE id = ? AND gone IS NULL").get(id);
  }

  add(name: unknown): Person {
    const person = { id: `p${randomBytes(6).toString("hex")}`, name: this.free(name) };
    if (this.list().length >= PEOPLE_MOST) throw new Error("full");
    this.store.db.prepare("INSERT INTO daevo_people (id, name, added) VALUES (?, ?, ?)").run(person.id, person.name, this.store.now());
    return person;
  }

  rename(id: unknown, name: unknown): Person {
    const person = this.here(id);
    const next = this.free(name, person);
    this.store.db.prepare("UPDATE daevo_people SET name = ? WHERE id = ?").run(next, person);
    return { id: person, name: next };
  }

  remove(id: unknown): void {
    this.store.db.prepare("UPDATE daevo_people SET gone = ? WHERE id = ?").run(this.store.now(), this.here(id));
  }

  /** which person a paired phone says it is; null lets go */
  claim(personKey: string, id: string | null): void {
    if (id === null) this.store.db.prepare("DELETE FROM daevo_people_keys WHERE person_key = ?").run(personKey);
    else this.store.db.prepare("INSERT OR REPLACE INTO daevo_people_keys (person_key, id) VALUES (?, ?)").run(personKey, this.here(id));
  }

  mine(personKey: string): string | null {
    const row = this.store.db.prepare("SELECT id FROM daevo_people_keys WHERE person_key = ?").get(personKey) as { id: string } | undefined;
    return row && this.known(row.id) ? row.id : null;
  }

  private here(id: unknown): string {
    if (!this.known(id)) throw new Error("not here");
    return id as string;
  }

  /** the name as it is kept, if nobody but `self` has it */
  private free(name: unknown, self?: string): string {
    const kept = typeof name === "string" ? name.normalize("NFC").replace(/\p{White_Space}+/gu, " ").trim() : "";
    // a joiner inside a name is kept (emoji use it); a name of nothing but unseen characters is none
    const unseen = /^[\p{Cf}\p{Default_Ignorable_Code_Point}\p{White_Space}]*$/u.test(kept);
    if (unseen || /\p{Cc}/u.test(kept) || kept.length > NAME_MOST) throw new Error("name");
    if (this.list().some((p) => p.id !== self && p.name.toLowerCase() === kept.toLowerCase())) throw new Error("taken");
    return kept;
  }
}
