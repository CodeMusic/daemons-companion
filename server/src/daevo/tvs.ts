// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- storage: DAEVO's TVs, the key each one paired with
// Shared with the phone through damagotchi/carry.ts: keep it free of node: imports.
// C-860: a TV pairs like a robot body does, and its key opens only DAEVO's routes, at home. One key to a TV.
import type { Store } from "../shared/store.js";

/** all that a TV's key may reach */
export const DAEVO_DOOR = (path: string): boolean => path.startsWith("/api/daevo/");

function db(store: Store) {
  store.db.exec("CREATE TABLE IF NOT EXISTS daevo_tvs (token TEXT PRIMARY KEY, device TEXT NOT NULL UNIQUE, name TEXT NOT NULL, added INTEGER NOT NULL)");
  return store.db;
}

/** pairing the same TV again replaces its key */
export function addTv(store: Store, token: string, device: string, name: string): void {
  db(store).prepare("INSERT OR REPLACE INTO daevo_tvs (token, device, name, added) VALUES (?, ?, ?, ?)").run(token, device, name, store.now());
}
export function tvOfKey(store: Store, token: string): { device: string; name: string } | null {
  const r = db(store).prepare("SELECT device, name FROM daevo_tvs WHERE token = ?").get(token) as { device: string; name: string } | undefined;
  return r ? { device: r.device, name: r.name } : null;
}
export function isTv(store: Store, device: string): boolean {
  return db(store).prepare("SELECT 1 FROM daevo_tvs WHERE device = ?").get(device) !== undefined;
}
