// C-111 (the user, 2026-10-11: "the phone and game ... self-contained so u dont need buy anything"; the save: "Delta on
// the same phone, share the save through Files"): the phone hosting on its own. No computer: the companion's own rules
// (server/src/core.ts and routes.ts -- the same code the server runs) over the phone's own SQLite, and a COPY of the
// save Delta shared through Files, kept in the app's documents. SYNC writes that copy (the one before it kept beside
// it), and the phone hands it back to Delta through the share sheet. Delta's own save is never touched.
import { editionOf, GAMES, isGame, isTesting } from "../../server/src/game/games";
import { savePoint } from "../../server/src/game/mirror";
import { readProfile } from "../../server/src/game/save/profile";   // C-837
import { followedSave, placed, putSave, saveFile as slotSave, settlePlace } from "../game/slots";
import { journalOf, writeChapter, writeSigns } from "../../server/src/lifemanagement/journal";   // C-298; C-356
import { GATE } from "../game/gate";
import * as SQLite from "expo-sqlite";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { Asset } from "expo-asset";
import { Directory, File, Paths } from "expo-file-system";
import speciesJson from "../../server/data/species.json";
import { Store, type Db } from "../../server/src/shared/store";
import { handles, route, takeFix, takeNight, takeSubtle, type Reply } from "../../server/src/routes";
import { show as glassShow } from "../../server/src/devices/glass";   // C-262
import { awayNow, deviceSettings, deviceState, ENTRY_LIMIT, type Edition, type Host, type SaveFile } from "../../server/src/core";
import { assign, carryView, setYours, yoursOf } from "../../server/src/damagotchi/carry";
import { kindOf, validDeviceId } from "../../server/src/devices/deviceid";
import { repaint, streakColours } from "../../server/src/paint";
import { EXPRESSIONS, SHADED, shadePalette, type Expression } from "../../server/src/damagotchi/expressions";
import { readSave } from "../../server/src/game/save/reader";
import { afterSync, beforeSync, remoteLink, setHub, TRADE_PATHS, tradeRoute } from "../../server/src/game/tradelink";   // C-219
import { BATTLE_PATHS, battleRoute } from "../../server/src/game/battleroute";   // C-328
import { SPECIES_ART } from "../art/speciesArt";
import { handOver as handOverTo, hubPeer, keepInStep as keepCopyInStep, type HandedOver, type KeptInStep } from "../../server/src/shared/praxissync";   // C-431, C-666
import { Praxis, type BlobStore } from "@daemons/praxis";

const SPECIES = speciesJson as unknown as Record<string, any>;

// The Store over expo-sqlite's synchronous calls -- the same SQL the server runs over Node's SQLite
function phoneDb(name = "companion.db"): Db & { close: () => void } {
  const d = SQLite.openDatabaseSync(name);
  const args = (a: unknown[]) => a as SQLite.SQLiteBindValue[];
  return {
    exec: (sql) => d.execSync(sql),
    prepare: (sql) => ({
      get: (...a) => d.getFirstSync(sql, args(a)) ?? undefined,
      all: (...a) => d.getAllSync(sql, args(a)),
      run: (...a) => { const r = d.runSync(sql, args(a)); return { lastInsertRowid: r.lastInsertRowId, changes: r.changes }; },
    }),
    close: () => d.closeSync(),
  };
}
let STORE: Store | null = null;
const store = () => (STORE ??= new Store(phoneDb()));

// The save: a copy, in the app's documents. Writing keeps the one before it in save-backups/ first.
// C-837: the followed game's, once each game has its own
const saveFile = () => followedSave();
function put(f: File, bytes: Uint8Array) { if (!f.exists) f.create(); f.write(bytes); }
const phoneSave: SaveFile = {
  read: () => { const f = saveFile(); return f.exists ? f.bytesSync() : null; },
  write: (bytes, now) => {
    const f = saveFile();
    let backup: string | null = null;
    if (f.exists) {
      const dir = new Directory(Paths.document, "save-backups");
      if (!dir.exists) dir.create();
      backup = `daemons.sav.${now.toISOString().replace(/[:.]/g, "-")}`;
      put(new File(dir, backup), f.bytesSync());
    }
    putSave(bytes, placed()?.follow ?? null);
    return backup;
  },
};

export const hasSave = () => saveFile().exists;

// C-431: PRAXIS's blobs on the phone -- each a file named by its SHA-256, in the app's documents (blobs/ab/ab12...)
const blobFile = (h: string) => new File(Paths.document, "blobs", h.slice(0, 2), h);
const phoneBlobs: BlobStore = {
  has: (h) => /^[0-9a-f]{64}$/.test(h) && blobFile(h).exists,
  get: (h) => { const f = blobFile(h); return /^[0-9a-f]{64}$/.test(h) && f.exists ? f.bytesSync() : null; },
  put: (h, bytes) => {
    const f = blobFile(h);
    if (f.exists) return;
    const dir = new Directory(Paths.document, "blobs", h.slice(0, 2));
    if (!dir.exists) dir.create({ intermediates: true });
    put(f, bytes);
  },
};

// C-431 (docs/PROJECTS.md 5: "a phone that hosted alone joins a hub later and loses nothing"): paired with a hub, the
// phone hands it what it made here -- its goals, what it finished and the ARETE each earned -- and the hub reads them in
// its own LIFE (server/src/shared/praxissync.ts). Only a phone that ever hosted alone has a database to hand over; one that
// could not reach the hub, or whose clock ran too far ahead of it, tries again the next time the app opens.
const HANDOVER = "praxis.handover";
const hostedAlone = () => STORE !== null || new File(Paths.document, "SQLite", "companion.db").exists;
export async function handOver(base: string, token: string): Promise<HandedOver | null> {
  if (!hostedAlone()) return null;
  const s = store();
  s.setSetting(HANDOVER, base);                         // owed, until the hub holds all of it
  const r = await handOverTo(s, hubPeer(base, token), phoneBlobs);
  if (!r.ahead) s.setSetting(HANDOVER, null);
  return r;
}
/** the app opened, paired: a hand-over still owed to this hub, tried again */
export async function handOverOwed(base: string, token: string): Promise<HandedOver | null> {
  if (!hostedAlone() || store().getSetting(HANDOVER) !== base) return null;
  return handOver(base, token);
}
// C-666 (PROJECTS.md 5): paired, the phone keeps its own COPY of the household's spaces -- GOALS today -- in a database
// of its own (copy.db, apart from companion.db, which is a phone hosting alone), kept in step with the hub in the
// background (at open, every few minutes, after a GOALS write, and when home answers again: net.ts). When the hub
// cannot be reached, GOALS are answered from it (fromCopy): read, and a step ticked or undone; the next exchange carries
// it home, where the daemon is given what the finish gives. A goal or a step MADE away still waits for home (C-87):
// only the hub numbers them. The copy is answered from only once a whole exchange has filled it (copy.json), so a
// half-made one is never read as the household's -- and its Store is made only then, so it never starts a LIFE of its own.
const COPY_DB = "copy.db", copyMark = () => new File(Paths.document, "copy.json");
let COPY: { db: Db & { close: () => void }; store: Store | null } | null = null;
const copyDb = () => (COPY ??= { db: phoneDb(COPY_DB), store: null }).db;
const copyReady = () => { try { return copyMark().exists; } catch { return false; } };
const copyStore = () => (copyReady() ? (COPY?.store ?? (copyDb(), COPY!.store = new Store(COPY!.db))) : null);
let keeping: Promise<KeptInStep | null> | null = null;
/** the copy and the hub, in step: both ways, safe to repeat; one at a time. Null while a hand-over is still owed (that
 *  goes first: a phone that hosted alone hands its own LIFE over before it keeps a copy of the household's). */
export function keepInStep(base: string, token: string, device: string | null = null, f: typeof fetch = fetch): Promise<KeptInStep | null> {
  return (keeping ??= (async () => {
    if (hostedAlone() && store().getSetting(HANDOVER) === base) return null;
    const px = copyStore()?.life.px ?? new Praxis(copyDb());
    const r = await keepCopyInStep(px, hubPeer(base, token, f, { copy: true, device }));   // events only: no blob is fetched to the phone yet
    if (!copyReady()) { const f = copyMark(); f.create(); f.write(JSON.stringify({ at: new Date().toISOString() })); }
    return r;
  })().finally(() => { keeping = null; }));
}
/** GOALS from the copy, for when the hub cannot be reached -- the same answers routes.ts gives -- or null for anything
 *  else, or before the copy is whole. A step ticked here is paid its ARETE here; the daemon's share is given at home. */
export function fromCopy(path: string, body?: unknown): Reply | null {
  const at = path.split("?")[0];
  const get = /^\/api\/goals?$/.test(at), step = /^\/api\/steps\/(\d+)\/(done|undo)$/.exec(at);
  if (get ? body !== undefined : !step || body === undefined) return null;   // making a goal or a step waits for home
  const s = copyStore();
  if (!s) return null;
  const ok = (b: unknown): Reply => ({ status: 200, body: b }), no = (error: string): Reply => ({ status: 404, body: { error } });
  if (at === "/api/goals") return ok(s.goals());
  if (at === "/api/goal") return ok({ goal: s.currentGoal(), limit: ENTRY_LIMIT });
  const [, n, how] = step!;
  if (how === "undo") return s.undoStep(Number(n)) ? ok({ next: s.nextStep() }) : no("no such step");
  const r = s.completeStep(Number(n));
  return r.ok ? ok({ ...r, next: s.nextStep() }) : no("no such step");
}
/** C-477: the copy's engine, for THE VAULT's exchange away from home (vault.ts) -- or null before it is whole */
export const copyPraxis = () => copyStore()?.life.px ?? null;
/** paired again (net.ts pairAgain): the copy is the household's that this phone left, so it goes */
export function dropCopy() {
  try { COPY?.db.close(); } catch { /* not open */ }
  COPY = null;
  try { SQLite.deleteDatabaseSync(COPY_DB); } catch { /* there was none */ }
  try { if (copyMark().exists) copyMark().delete(); } catch { /* there was none */ }
}
export function edition(): Edition { const p = placed(); if (p) return editionOf(p.follow); return store().getSetting("phone.edition") === "CONTEXT" ? "CONTEXT" : "CONTENT"; }
export function setEdition(e: Edition) { store().setSetting("phone.edition", e); }
// C-837: the four games' saves on this phone, as the hub tells its own (/api/save/games)
function gamesHere() {
  const p = placed();
  return { placed: p?.placed ?? null, followed: p?.follow ?? null, games: !p ? [] : GAMES.flatMap((game) => {
    const f = slotSave(game);
    if (!f.exists) return [];
    try {
      const bytes = f.bytesSync(), who = readProfile(bytes), at = savePoint(bytes);
      return [{ game, name: who.name, playTime: at?.playTime ?? "", place: at?.place ?? null, marks: (who.marks ?? []).filter(Boolean).length }];
    } catch { return []; }
  }) };
}
const host = (): Host => ({ edition: edition(), save: phoneSave });

// From Files -- Delta's EXPORT SAVE FILE, saved there or shared straight to this app. Only a DAEMONS save is kept.
export async function importSave(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const bytes = new File(r.assets[0].uri).bytesSync();
  try { readSave(bytes); } catch { throw new Error("That file is not a DAEMONS save. In Delta, choose the game, then Export Save File."); }
  await GATE.hold();
  try { phoneSave.write(bytes, new Date()); } finally { GATE.release(); }
  return r.assets[0].name;
}

// Back to Delta: the share sheet, with a copy named for it. In Delta, the game's Import Save File takes it.
export async function shareSave() {
  const f = saveFile();
  if (!f.exists) throw new Error("There is no save on this phone yet.");
  const out = new File(Paths.cache, "DAEMONS.sav");
  if (out.exists) out.delete();
  put(out, f.bytesSync());
  await Sharing.shareAsync(out.uri, { UTI: "public.data", mimeType: "application/octet-stream", dialogTitle: "Give the save back to Delta" });
}

// The devices on a phone alone: its home-screen widget (C-100). The app says which id it has.
let DEVICES: { id: string; since: string }[] = [];
export function hereAre(ids: string[]) {
  const now = new Date().toISOString();
  DEVICES = ids.filter(validDeviceId).map((id) => DEVICES.find((d) => d.id === id) ?? { id, since: now });
}
function devicesView() {
  const away = awayNow(host()), { byDevice, unplaced } = carryView(store(), away);
  const brief = (d: (typeof away)[number]) => ({ personality: d.personality, slot: d.slot, species: d.species,
    nickname: d.nickname, name: d.name, level: d.level, art: `/art/party/${d.slot}.png` });
  const now = new Date().toISOString();
  return { devices: DEVICES.map((d) => ({ id: d.id, kind: kindOf(d.id), via: "phone" as const, firstSeen: d.since, lastSeen: now,
                                          here: true, firmware: null, battery: null, daemon: byDevice[d.id] ? brief(byDevice[d.id]) : null })),
           away: away.map(brief), unplaced: unplaced.map(brief),
           yours: (() => { const y = yoursOf(store(), away); return y ? { ...brief(y.daemon), by: y.by } : null; })() };   // C-470
}
// The DEVICE tab's link, when there is no handheld to link: nothing linked, and the devices there are
const NO_LINK = { linked: false, via: null, lastSeen: null, firmware: "", routines: [], pending: [], results: [],
                  remotes: { active: 0, remotes: [] }, networks: [], currentNetwork: "", shared: [], battery: null,
                  lan: { address: null, port: 0, open: false } };

// A daemon's picture, painted as the server paints it (paint.ts): its own streaks for a daemon in the save, the body's
// mid tone for a species in the INDEX.
async function speciesPng(species: string, moves: number[] | null, e: Expression | null = null,
                          season: string | null = null): Promise<string | null> {   // C-310: or a seasonal form
  const row = SPECIES[species];
  const name = season ? (row?.seasons?.[season]?.art as string | undefined)?.split("/").pop()?.replace(".png", "")
                      : row?.art?.front?.split("/").pop()?.replace("_front.png", "");
  const mod = name && SPECIES_ART[name];
  if (!mod) return null;
  const asset = await Asset.fromModule(mod).downloadAsync();
  if (!asset.localUri) return null;
  let png: Uint8Array = new File(asset.localUri).bytesSync();
  if (row.streaks) png = repaint(png, (pal) => streakColours(pal, row.bodyType, moves ?? [0, 0, 0, 0]));
  if (e) png = repaint(png, (pal) => shadePalette(pal, e), SHADED.first);         // C-119: in its expression's shade
  return base64(png);
}
function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const ok = (body: unknown, status = 200): Reply => ({ status, body });
const no = (status: number, error: string): Reply => ({ status, body: { error } });

// Every request the app makes, answered on the phone. What only a computer does (a handheld's cable, pairing, the
// relay, a voice) is answered "not on a phone alone", and the screens that ask for it say so or step aside.
export async function localApi(pathAndQuery: string, body?: any): Promise<Reply> {
  const [path, q] = pathAndQuery.split("?");
  const query = new URLSearchParams(q ?? "");
  const method = body === undefined ? "GET" : "POST";
  const deviceId = query.get("device") ?? "";
  const s = store(), h = host();
  // C-219: TRADE through the hub named in THE HUB -- the phone is a player like any companion, its exchange the hub's
  const hub = s.getSetting("trade.hub"), link = hub ? remoteLink(s, hub) : null;
  if (method === "POST" && path === "/api/trade/hub") { const r = setHub(s, body?.url); return typeof r === "string" ? no(400, r) : ok(r); }
  // C-328: BATTLE -- a phone alone has no boards of its own; its battles are the exchange's, through the hub
  if (BATTLE_PATHS.includes(path)) return battleRoute({ save: phoneSave.read(), boards: () => [], link }, s, method, path, deviceId, Object.fromEntries(query), body ?? {});
  if (TRADE_PATHS.includes(path)) return tradeRoute(link, s, phoneSave.read(), h.edition, method, path, body ?? {});
  if (method === "POST" && path === "/api/sync") {          // C-189: the game paused, its save handed over, around SYNC
    await GATE.hold();
    try {
      const traded = s.getSetting("trade.token") ? link : null;   // C-219: what the hub sent, fetched first; told after
      await beforeSync(traded, s, phoneSave.read());
      const r = route(h, s, { method, path, body: body ?? {}, deviceId, query: Object.fromEntries(query) });
      await afterSync(traded, s);
      return r;
    } finally { GATE.release(); }
  }
  if (path === "/api/save/games" && method === "GET") return ok(gamesHere());                    // C-837
  if (path === "/api/save/games/follow" && method === "POST") {
    const here = placed(), g = body?.game;
    if (!here || !isGame(g) || isTesting(g)) return no(400, "the companion follows a release: content or context");
    if (g === here.follow) return ok(gamesHere());
    const next = slotSave(g);
    if (!next.exists) return no(409, "that game has no save yet: play it and save once first");   // DRAFT
    if (phoneSave.read()) {
      const r = await localApi("/api/sync", {});
      if (r.status !== 200) return no(409, "the game it follows now could not be SYNCed first, so nothing changed");   // DRAFT
      const out = awayNow(h).map((d) => d.nickname);
      if (out.length) return no(409, `${out.join(", ")} must come home first`);   // DRAFT
    }
    const p = readProfile(next.bytesSync());
    settlePlace({ placed: here.placed, follow: g });
    s.marry({ name: p.name, trainerId: p.trainerId, secretId: p.secretId });
    return ok(gamesHere());
  }
  if (handles(method, path)) {
    const r = route(h, s, { method, path, body: body ?? {}, deviceId, query: Object.fromEntries(query) });
    // C-298: a journal's chapter closed with no hub to think it through -- its page laid out plainly, here and now
    const writing = (r.body as { writing?: number; id?: number } | null)?.writing;
    const signing = (r.body as { signing?: number } | null)?.signing;   // C-356: the signs, from the lexicon (no mind on the phone here)
    if (writing) await writeChapter(s, writing, null);
    if (signing) await writeSigns(s, signing, null);
    if (writing || signing) { const j = journalOf(s, (r.body as { id: number }).id); if (j) return ok({ ...j, writing, signing }); }
    return r;
  }
  if (method === "GET") {
    if (path === "/api/devices") return ok(devicesView());
    if (path === "/api/device/link") return ok({ ...NO_LINK, ...devicesView() });
    if (path === "/api/device/state") return ok(deviceState(h, s, new Date(), deviceId, null));
    if (path === "/api/device/settings") return ok(deviceSettings(s));
    if (path === "/api/version") return ok({ server: null, appChanged: null });
    if (path === "/api/hub") return ok({ hub: false });                // C-190: no hub; everything here but the AI
    if (path === "/api/settings/away") return ok({ url: null });
    if (path === "/api/settings")
      return ok({ savePath: hasSave() ? "On this phone" : null, dir: null, exists: hasSave(), valid: hasSave(), source: "phone", canPick: false });
    if (path === "/api/art") {
      if (query.has("party")) {
        const bytes = phoneSave.read();
        const slot = Number(query.get("party"));
        const d = bytes ? [...readSave(bytes).party, ...awayNow(h)].find((p) => p.slot === slot) : null;
        const png = d ? await speciesPng(String(d.species), d.moves, EXPRESSIONS[query.get("expression") ?? ""] ?? null) : null;
        return png ? ok({ png }) : no(404, "no art for that slot");
      }
      if (query.has("species")) {
        const png = await speciesPng(String(query.get("species")), null, null, query.get("season"));   // C-310
        return png ? ok({ png }) : no(404, "no art for that species");
      }
    }
  }
  // C-200, C-174: a watch's night and its fixes, carried here over its cable or Bluetooth; the written dream, never the
  // module's (there is none on a phone alone)
  if (method === "POST" && path === "/api/device/interact" && body?.kind === "glass") {   // C-262: the glasses' own button
    const r = glassShow(s, { show: body.detail });
    return typeof r === "string" ? no(400, r) : ok({ glass: r });
  }
  if (method === "POST" && path === "/api/device/interact" && (body?.kind === "read" || body?.kind === "lean"))   // C-203
    return takeSubtle(s, body.kind, typeof body.detail === "string" ? body.detail : "", deviceId);
  if (method === "POST" && path === "/api/device/interact" && (body?.kind === "night" || body?.kind === "where")) {
    const detail = typeof body.detail === "string" ? body.detail : "";
    if (body.kind === "where") { const f = takeFix(s, detail, deviceId); return typeof f === "string" ? no(400, f) : ok({ fix: f }); }
    const r = takeNight(h, s, detail, deviceId);
    if (typeof r === "string") return no(400, r);
    return ok({ dream: { id: r.dream.id, text: r.dream.text, by: r.dream.by, quality: r.dream.quality } });
  }
  if (method === "POST" && path === "/api/devices/yours") {             // C-470: your daemon, when no device is named
    const p = body?.personality === null || body?.personality === undefined ? null : Number(body.personality);
    if (p !== null && !awayNow(h).some((d) => d.personality === p))
      return no(400, "yours {personality}: a daemon that is away, or null for the one in the device used last");   // DRAFT
    setYours(s, p);
    return ok(devicesView());
  }
  if (method === "POST" && path === "/api/devices/carry") {
    const p = body?.personality === null ? null : Number(body?.personality);
    if (!validDeviceId(body?.id) || (p !== null && !awayNow(h).some((d) => d.personality === p)))
      return no(400, "carry {id, personality}: a device to host it, and a daemon that is away (SEND it in the game, then SYNC)");
    assign(s, body.id, p);
    return ok(devicesView());
  }
  return no(404, "A phone hosting on its own does not do that -- it needs the companion on a computer.");
}
