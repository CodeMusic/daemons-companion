// BRAIN: none -- storage: the videos each node says it holds, and their facts
// The hub's only: never imported by core.ts, routes.ts, carry.ts, party.ts or tvs.ts (those reach the phone's bundle).
// C-860: a node's paths are relative to the folder it offers; the hub opens none of them. Titles are the hub's own.
import { createHash } from "node:crypto";
import type { Store } from "../shared/store.js";
import { VIDEO_FILE, titleOf, type Facts, type Title } from "./facts.js";

export const OFFER_MOST = 50, GONE_MOST = 500, FACTS_MOST = 16 * 1024, PATH_MOST = 1024, LIST_MOST = 200;
/** `version`: the FACTS_VERSION its facts were read at; 0 before there was one */
export type Held = { path: string; size: number; mtime: number; version: number };
export type Video = { id: string; node: string; nodeName: string; path: string; size: number; title: Title; facts: Facts; added: number; seen: number };

type Row = Omit<Video, "title" | "facts"> & { facts: string };
type Item = Held & { facts: string };
const isObj = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
const size = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0;

const COLUMNS = `id, node, node_name AS "nodeName", path, size, facts, added, seen`;

const idOf = (node: string, path: string) => createHash("sha256").update(`${node}\0${path}`).digest("hex").slice(0, 16);
const videoOf = (r: Row): Video => ({ ...r, title: titleOf(r.path), facts: JSON.parse(r.facts) as Facts });
const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
/** a path that stays under the folder it is of */
export const inside = (path: string) => !path.startsWith("/") && !path.includes("\0") && !path.split("/").some((p) => p === ".." || p === ".");

/** an offered item as it is kept; null: refused */
function itemOf(raw: unknown): Item | null {
  const { path, size: bytes, mtime, facts, version } = (raw ?? {}) as Record<string, any>;
  if (typeof path !== "string" || path.length > PATH_MOST || !VIDEO_FILE.test(path) || !inside(path)) return null;
  if (!whole(bytes) || !whole(mtime) || !isObj(facts) || !isObj(facts.video)) return null;
  if (facts.container != null && typeof facts.container !== "string") return null;
  // what the readout cannot do without; the rest of the facts are the worker's to state
  if (typeof facts.video.codec !== "string" || !size(facts.video.width) || !size(facts.video.height)) return null;
  if (!Array.isArray(facts.audio) || !facts.audio.every(isObj) || !Array.isArray(facts.subs) || !facts.subs.every(isObj)) return null;
  const json = JSON.stringify(facts);
  return json.length > FACTS_MOST ? null : { path, size: bytes, mtime, facts: json, version: whole(version) ? version : 0 };
}

const byName = (a: string, b: string) => a.toLowerCase().localeCompare(b.toLowerCase());
/** films by name then year, then episodes by show, season, episode */
function byTitle(a: Title, b: Title): number {
  if (a.kind === "film") return b.kind === "film" ? byName(a.name, b.name) || (a.year ?? Infinity) - (b.year ?? Infinity) || 0 : -1;
  return b.kind === "film" ? 1 : byName(a.show, b.show) || a.season - b.season || a.episode - b.episode;
}

export class Library {
  private store: Store;

  constructor(store: Store) {
    this.store = store;
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS daevo_videos (id TEXT PRIMARY KEY, node TEXT NOT NULL, node_name TEXT NOT NULL, path TEXT NOT NULL,
        size INTEGER NOT NULL, mtime INTEGER NOT NULL, facts TEXT NOT NULL, added INTEGER NOT NULL, seen INTEGER NOT NULL,
        version INTEGER NOT NULL DEFAULT 0, UNIQUE(node, path));`);
    const columns = store.db.prepare("PRAGMA table_info(daevo_videos)").all() as { name: string }[];
    if (!columns.some((c) => c.name === "version")) store.db.exec("ALTER TABLE daevo_videos ADD COLUMN version INTEGER NOT NULL DEFAULT 0");
  }

  held(node: string): Held[] {
    const rows = this.store.db.prepare("SELECT path, size, mtime, version FROM daevo_videos WHERE node = ? ORDER BY path").all(node) as Held[];
    return rows.map((r) => ({ ...r }));
  }

  /** keeps each item it can; `refused` counts the ones it could not */
  offer(node: string, name: string, add: unknown, gone: unknown): { kept: number; refused: number; gone: number } {
    if (!Array.isArray(add) || add.length > OFFER_MOST || !Array.isArray(gone) || gone.length > GONE_MOST) throw new Error("offer");
    const out = { kept: 0, refused: 0, gone: 0 };
    this.store.together(() => {
      const keep = this.store.db.prepare(`INSERT INTO daevo_videos (id, node, node_name, path, size, mtime, facts, version, added, seen)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(node, path) DO UPDATE SET node_name = excluded.node_name, size = excluded.size, mtime = excluded.mtime,
          facts = excluded.facts, version = excluded.version, seen = excluded.seen`);
      const drop = this.store.db.prepare("DELETE FROM daevo_videos WHERE node = ? AND path = ?");
      const now = this.store.now();
      for (const raw of add) {
        const item = itemOf(raw);
        if (!item) { out.refused++; continue; }
        keep.run(idOf(node, item.path), node, name, item.path, item.size, item.mtime, item.facts, item.version, now, now);
        out.kept++;
      }
      for (const path of gone) if (typeof path === "string") out.gone += Number(drop.run(node, path).changes);
    });
    return out;
  }

  /** by title */
  list(): Video[] {
    const rows = this.store.db.prepare(`SELECT ${COLUMNS} FROM daevo_videos ORDER BY path, node`).all() as Row[];
    return rows.map(videoOf).sort((a, b) => byTitle(a.title, b.title));
  }

  one(id: string): Video | null {
    const row = this.store.db.prepare(`SELECT ${COLUMNS} FROM daevo_videos WHERE id = ?`).get(id) as Row | undefined;
    return row ? videoOf(row) : null;
  }

  /** every video of that node; how many */
  forget(node: string): number {
    return Number(this.store.db.prepare("DELETE FROM daevo_videos WHERE node = ?").run(node).changes);
  }
}
