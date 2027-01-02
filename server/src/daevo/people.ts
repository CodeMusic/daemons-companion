// BRAIN: none -- storage: the people the family named, and which of them each paired phone says it is
// The hub's only: never imported by core.ts, routes.ts, carry.ts, party.ts or tvs.ts (those reach the phone's bundle).
// C-860: a person is someone the family named, never a key. A removed one is kept, marked gone, so its ratings are nobody else's.
// A re-paired phone has a new key, so its `me` is null until it says again; the person and every rating stay.
// C-863: the people are items in DAEVO's space (space.ts); which phone is whose hangs on its key, and stays in a table.
import { randomBytes } from "node:crypto";
import type { Item, Praxis } from "@daemons/praxis";
import type { Store } from "../shared/store.js";
import { daevoSpace, keepPerson, moveOldTables } from "./space.js";

export const PEOPLE_MOST = 12, NAME_MOST = 40;
export type Person = { id: string; name: string };
const PERSON = /^p[0-9a-f]{12}$/;

/** a name as it is kept; null when it is none */
function cleanName(name: unknown): string | null {
  const kept = typeof name === "string" ? name.normalize("NFC").replace(/\p{White_Space}+/gu, " ").trim() : "";
  // a joiner inside a name is kept (emoji use it); a name of nothing but unseen characters is none
  const unseen = /^[\p{Cf}\p{Default_Ignorable_Code_Point}\p{White_Space}]*$/u.test(kept);
  return unseen || /\p{Cc}/u.test(kept) || kept.length > NAME_MOST ? null : kept;
}

/** items by when the engine says each was made. A phone whose clock is behind writes in the millisecond of the last event
 *  it saw, so within one millisecond this hub's own come first, by `added`, and the others in the engine's order. */
function inOrderMade(px: Praxis, items: Item[]): Item[] {
  return items.flatMap((it) => {
    const e = px.log(it.id).find((x) => x.op === "make");
    if (!e) return [];                                       // made another way (a proposal taken): never by the routes
    const own = e.replica === px.replica, added = Number.isFinite(it.fields.added) ? it.fields.added as number : 0;
    return [{ it, hlc: e.hlc, away: own ? 0 : 1, added: own ? added : 0 }];
  }).sort((a, b) => a.it.made.localeCompare(b.it.made) || a.away - b.away || a.added - b.added || (a.hlc < b.hlc ? -1 : 1)).map((x) => x.it);
}

export class People {
  private store: Store;

  constructor(store: Store) {
    this.store = store;
    store.db.exec("CREATE TABLE IF NOT EXISTS daevo_people_keys (person_key TEXT PRIMARY KEY, id TEXT NOT NULL)");
    moveOldTables(store);
  }

  /** those not removed, in the order they were added; never more than PEOPLE_MOST, and no name twice */
  list(): Person[] {
    return [...this.here()].map(([id, it]) => ({ id, name: it.title }));
  }

  known(id: unknown): boolean {
    return typeof id === "string" && this.here().has(id);
  }

  add(name: unknown): Person {
    const person = { id: `p${randomBytes(6).toString("hex")}`, name: this.free(name) };
    if (this.list().length >= PEOPLE_MOST) throw new Error("full");
    keepPerson(this.store.life.px, { ...person, added: this.store.now(), gone: null });
    return person;
  }

  rename(id: unknown, name: unknown): Person {
    const person = this.one(id);
    const next = this.free(name, id as string);
    this.store.life.px.set(person.id, "title", next);
    return { id: id as string, name: next };
  }

  remove(id: unknown): void {
    this.store.life.px.set(this.one(id).id, "gone", this.store.now());
  }

  /** which person a paired phone says it is; null lets go */
  claim(personKey: string, id: string | null): void {
    if (id === null) this.store.db.prepare("DELETE FROM daevo_people_keys WHERE person_key = ?").run(personKey);
    else {
      this.one(id);
      this.store.db.prepare("INSERT OR REPLACE INTO daevo_people_keys (person_key, id) VALUES (?, ?)").run(personKey, id);
    }
  }

  mine(personKey: string): string | null {
    const row = this.store.db.prepare("SELECT id FROM daevo_people_keys WHERE person_key = ?").get(personKey) as { id: string } | undefined;
    return row && this.known(row.id) ? row.id : null;
  }

  /** the items of those not removed, by person id, in the order made: what list() shows and known() knows. A paired phone
   *  can sync any item in, so only what add, rename and remove could have left is read, and the rest stays unread. */
  private here(): Map<string, Item> {
    const px = this.store.life.px, space = daevoSpace(px, false), each = new Map<string, Item>();
    const all = (space ? px.items(space, { kind: "person" }) : []).filter((it) => typeof it.fields.person === "string" &&
      PERSON.test(it.fields.person));
    const claimed = new Set<string>(), names = new Set<string>();
    for (const it of inOrderMade(px, all)) {
      const id = it.fields.person as string, name = it.title.toLowerCase();
      if (claimed.has(id)) continue;
      claimed.add(id);                                       // the first made is the person, removed or spoiled or not
      if (!Number.isFinite(it.fields.added) || cleanName(it.title) !== it.title) continue;
      if (typeof it.fields.gone === "number" || names.has(name) || each.size >= PEOPLE_MOST) continue;
      names.add(name); each.set(id, it);
    }
    return each;
  }

  private one(id: unknown): Item {
    const it = typeof id === "string" ? this.here().get(id) : undefined;
    if (!it) throw new Error("not here");
    return it;
  }

  /** the name as it is kept, if nobody but `self` has it */
  private free(name: unknown, self?: string): string {
    const kept = cleanName(name);
    if (kept === null) throw new Error("name");
    if (this.list().some((p) => p.id !== self && p.name.toLowerCase() === kept.toLowerCase())) throw new Error("taken");
    return kept;
  }
}
