// C-795: the player's own picture, beside what they say in CHAT. Chosen in iOS's own picker, which shows the app nothing but
// what is chosen and so asks no permission; made small; kept in this app's documents and never sent anywhere. None on the
// site, or in a build without the picker (modules/daemons-photo).
import { useSyncExternalStore } from "react";
import { Directory, File, Paths } from "expo-file-system";
import PICKER from "../modules/daemons-photo";
import { ON_PHONE } from "./net";

const MOST = 400;                      // pixels, on its shorter side
const told = new Set<() => void>();
let now: string | null | undefined;    // undefined until it is looked for
const dir = () => new Directory(Paths.document, "player");
const files = () => (dir().exists ? dir().list() : []).filter((f): f is File => f instanceof File);

function uri(): string | null {
  if (now !== undefined || !ON_PHONE) return now ?? null;
  try { now = files().map((f) => f.uri).sort().at(-1) ?? null; } catch { now = null; }
  return now;
}
function set(next: string | null) {
  now = next;
  try { for (const f of files()) if (f.name !== next?.split("/").pop()) f.delete(); } catch { /* an old one left is never shown */ }
  told.forEach((f) => f());
}
export const canPick = () => ON_PHONE && !!PICKER;
const listen = (f: () => void) => { told.add(f); return () => { told.delete(f); }; }, none = () => null;
export const usePicture = () => useSyncExternalStore(listen, uri, none);
export async function pickPicture(): Promise<void> {
  if (!PICKER) return;
  const d = dir();
  if (!d.exists) d.create({ intermediates: true });
  const f = new File(d, `picture-${Date.now()}.jpg`);                 // a new name, or the old picture would still be drawn
  if (await PICKER.pick(f.uri, MOST)) set(f.uri);
}
export const dropPicture = () => set(null);
