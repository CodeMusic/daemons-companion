// C-678 (the user, 2026-12-01): BACK UP THIS PHONE -- the phone's photos into its owner's own hoard, kept to them. It
// runs only with the switch on, only at home (the hub reached on the home network: atHome) and only while charging
// (rules.ts mayBackUp: the same answer the hub's tests ask). The hub keeps each photo once: a hash said beforehand
// (/api/hoard/backup/have) is not sent; bytes that arrive and are there already are let go (/api/hoard/backup).
//
// THE NATIVE HALF WAITS: reading the photo library needs expo-media-library, a native module this build does not have,
// so `photoSource()` is null here and the switch says so. A TestFlight build that adds it gives a source with the same
// shape (each photo's local file, name, kind and when it was taken), and nothing else here changes. Every word DRAFT.
import { File } from "expo-file-system";
import { FileSystemUploadType, uploadAsync } from "expo-file-system/legacy";
import { mayBackUp } from "../../server/src/hoard/rules";
import { hoardKept } from "../state/hoard";
import { atHome, pluggedIn, Refused } from "./hoard";
import { apiLive, asThisDevice, homeBase, ON_PHONE, TOKEN } from "./net";

/** a photo as a source hands it over: a file this app may read, its name, kind and when it was taken (ms) */
export type Photo = { id: string; uri: string; name: string; mime: string; taken: number };
/** where the photos come from: the newest first, those after `since` (ms) */
export type PhotoSource = { photos: (since: number, most: number) => Promise<Photo[]> };
/** this build's source: none (no expo-media-library yet -- the TestFlight build brings it) */
export const photoSource = (): PhotoSource | null => null;

export type BackupNow = { ok: boolean; why: string; sent: number; same: number; failed: number; at: number | null };
let last: BackupNow = { ok: false, why: "", sent: 0, same: 0, failed: 0, at: null };
let running = false;
export const backupLast = () => last;

/** may it run now, and if not, what it waits for */
export async function backupMay(): Promise<{ ok: boolean; why: string }> {
  if (!ON_PHONE) return { ok: false, why: "only a phone backs itself up" };
  const on = hoardKept().backup;
  if (!on) return mayBackUp({ on, home: false, charging: false });
  const [home, charging] = await Promise.all([atHome(), pluggedIn()]);
  return mayBackUp({ on, home, charging });
}

// a photo's hash, where this runtime can make one (no new native module: the hub finds the same bytes when they arrive anyway)
async function shaOf(uri: string): Promise<string | null> {
  const subtle = (globalThis.crypto as Crypto | undefined)?.subtle;
  if (!subtle) return null;
  try { const d = await subtle.digest("SHA-256", (await new File(uri).bytes()) as unknown as ArrayBuffer); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
  catch { return null; }
}
/** one pass: the photos since the last one sent, asked of the hub by hash, the rest sent. Stops the moment the phone is
 *  no longer home and charging */
export async function backUpNow(source = photoSource(), o: { since?: number; most?: number } = {}): Promise<BackupNow> {
  if (running) return last;
  const may = await backupMay();
  if (!may.ok || !source) { last = { ...last, ok: false, why: source ? may.why : "this build cannot read your photos yet" }; return last; }
  running = true;
  let sent = 0, same = 0, failed = 0;
  try {
    const photos = await source.photos(o.since ?? 0, o.most ?? 50);
    const shas = await Promise.all(photos.map((p) => shaOf(p.uri)));
    const have = new Set((await apiLive<{ have: string[] }>("/api/hoard/backup/have", { shas: shas.filter(Boolean) })).have);
    for (let i = 0; i < photos.length; i++) {
      if (!(await backupMay()).ok) break;
      const p = photos[i], sha = shas[i];
      if (sha && have.has(sha)) { same++; continue; }
      try {
        const q = new URLSearchParams({ name: p.name, mime: p.mime, taken: String(p.taken), ...(sha ? { sha } : {}) });
        const url = homeBase().replace(/\/+$/, "") + await asThisDevice(`/api/hoard/backup?${q}`);
        const r = await uploadAsync(url, p.uri, { httpMethod: "POST", uploadType: FileSystemUploadType.BINARY_CONTENT,
                                                 headers: { "content-type": p.mime, ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}) } });
        if (r.status < 200 || r.status >= 300) throw new Refused(`the hub answered ${r.status}`);
        if ((JSON.parse(r.body) as { same?: boolean }).same) same++; else sent++;
      } catch { failed++; }
    }
    last = { ok: true, why: "", sent, same, failed, at: Date.now() };
  } catch (e) { last = { ...last, ok: false, why: (e as Error).message }; }
  finally { running = false; }
  return last;
}
