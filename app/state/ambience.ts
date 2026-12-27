// C-849: whether this device plays the hub's ambient set (sound/ambience.ts). Kept on this device; off until chosen.
import { Directory, File, Paths } from "expo-file-system";

let on: boolean | null = null;
const file = () => new File(new Directory(Paths.document, "sound"), "ambience.json");

export function ambienceOn(): boolean {
  if (on !== null) return on;
  on = false;
  try { const f = file(); if (f.exists) on = JSON.parse(f.textSync()).on === true; } catch { /* off */ }
  return on;
}
export function setAmbienceOn(v: boolean) {
  on = v;
  try {
    const d = new Directory(Paths.document, "sound");
    if (!d.exists) d.create();
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify({ on: v }));
  } catch { /* kept for this run only */ }
}
