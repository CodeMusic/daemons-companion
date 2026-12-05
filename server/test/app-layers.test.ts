import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// C-752 (the user, 2026-12-05: "as we grow ... code modular and components reused"): the app's layers, as LAYOUT.md has
// them, kept by a test rather than by memory. A piece more than one tab uses lives in shared/, and shared/ never reaches
// up into a tab's folder; platform/ talks to the phone, the devices and the network and imports no UI.
const APP = fileURLToPath(new URL("../../app", import.meta.url));
const SKIP = new Set(["node_modules", "ios", "android", "dist", "targets", "modules", ".expo"]);
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
  d.isDirectory() ? (SKIP.has(d.name) || d.name.startsWith(".") ? [] : files(join(dir, d.name)))
                  : /\.tsx?$/.test(d.name) ? [join(dir, d.name)] : []);
const ALL = files(APP).map((f) => ({ rel: relative(APP, f), src: readFileSync(f, "utf8") }));
const imports = (src: string) => [...src.matchAll(/(?:from|import|require\()\s*["']([^"']+)["']/g)].map((m) => m[1]);
const resolved = (rel: string, spec: string) => spec.startsWith(".") ? join(rel, "..", spec) : null;
const under = (p: string | null, ...tops: string[]) => !!p && tops.some((t) => p === t || p.startsWith(`${t}/`));
const reaching = (from: string[], to: string[]) => ALL.filter((f) => under(f.rel, ...from))
  .flatMap((f) => imports(f.src).map((s) => resolved(f.rel, s)).filter((p) => under(p, ...to)).map((p) => `${f.rel} -> ${p}`));

describe("the app's layers", () => {
  it("shared/ never imports from a tab's folder", () => {
    expect(reaching(["shared"], ["screens", "damagotchi", "lifemanagement"])).toEqual([]);
  });
  it("platform/ imports no UI", () => {
    expect(reaching(["platform"], ["screens", "damagotchi", "lifemanagement", "shared", "App"])).toEqual([]);
  });
  // the phone's own stores and files belong in platform/ (or state/, which keeps what this phone remembers). These screens
  // reached them before C-752 and are to move; a new one is not to join them.
  const NATIVE = /^(expo-file-system(\/.*)?|expo-secure-store|expo-document-picker|expo-battery|expo-print|expo-sharing|@react-native-async-storage\/async-storage)$/;
  const BEFORE = new Set([
    "damagotchi/Daemon.tsx", "damagotchi/Meetings.tsx", "lifemanagement/Notes.tsx", "lifemanagement/Research.tsx",
    "lifemanagement/page.ts", "screens/aether/HoardLook.tsx", "screens/aether/HoardPut.tsx", "screens/game/Game.tsx",
    "screens/library/AskSubtle.tsx", "screens/library/Library.tsx", "screens/library/Manual.tsx", "screens/places/Places.tsx",
    "screens/settings/Pair.tsx", "screens/you/SpeakAsk.tsx", "shared/ui/TalkWave.tsx", "shared/ui/bookAudio.tsx",
    "shared/ui/useVoice.ts",
  ]);
  it("no new screen reaches the phone's stores and files itself", () => {
    const now = ALL.filter((f) => under(f.rel, "screens", "damagotchi", "lifemanagement", "shared") && imports(f.src).some((s) => NATIVE.test(s)))
      .map((f) => f.rel).filter((r) => !BEFORE.has(r));
    expect(now, "go through platform/ (or state/) for these").toEqual([]);
  });
});
