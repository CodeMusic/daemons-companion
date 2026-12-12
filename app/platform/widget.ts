// C-100: the daemon on the home screen (targets/widget). The widget is a device of its own, `iphone-widget-xxxxxx`: the
// first time it asks the companion it appears under YOUR DEVICES, and the companion gives it a daemon that is away and
// carried by nothing else (C-80) -- choose another there. The app hands it what it needs to reach the companion on its
// own -- the address, the key, the way from away -- through the App Group, and sends what it kept while out of reach.
import { CARE, pressId } from "./press";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { ExtensionStorage } from "@bacons/apple-targets";

const ON_IOS = Platform.OS === "ios";
const shared = new ExtensionStorage("group.com.codemusic.daemonscompanion");
const KEEP = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export async function widgetId(): Promise<string> {
  let id = await SecureStore.getItemAsync("widget-id");
  if (!id) {
    id = `iphone-widget-${Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, "0")}`;
    await SecureStore.setItemAsync("widget-id", id, KEEP);
  }
  return id;
}

// Called whenever the app learns (or loses) its way to the companion; null drops it, and the widget asks to pair.
export async function shareWithWidget(c: { server: string; token: string; away: string | null } | null) {
  if (!ON_IOS) return;
  shared.set("alone", undefined); shared.set("aloneSnapshot", undefined);   // C-111: a companion again, not the phone alone
  shared.set("server", c?.server); shared.set("token", c?.token); shared.set("away", c?.away ?? undefined);
  shared.set("device", c ? await widgetId() : undefined);
  if (!c) shared.set("snapshot", undefined);
  ExtensionStorage.reloadWidget();
}

// Draw it again -- after the daemon it carries was changed, or when the app comes back to the front.
export function redrawWidget() { if (ON_IOS) ExtensionStorage.reloadWidget(); }

// C-739: WIDGET SETTINGS, handed to the widget as one JSON (Shared.swift WidgetConfig): its sites, its fourth key, SLEEP FROM,
// the lock-screen keys and SOUND EFFECTS
export function shareConfig(c: object) {
  if (!ON_IOS) return;
  shared.set("widgetConfig", JSON.stringify(c));
  ExtensionStorage.reloadWidget();
  try { (require("../modules/daemons-hide").default as { reloadControls(): void } | null)?.reloadControls(); } catch { /* an older build */ }
}
// C-739: a trigger word the lock screen heard ("paint ...") that the app does when it opens (LockTalk.swift) -- taken once
export function takePending(): string | null {
  if (!ON_IOS) return null;
  const t = (shared.get("pendingCommand") as string | undefined) ?? null;
  if (t) shared.remove("pendingCommand");
  return t;
}
// C-739: SITES or CARE on the widget. ✕ in the site pane leaves it in SITES (keepSites); the app going away any other way
// puts it back to CARE
export function keepSitesOnce() { if (ON_IOS) shared.set("keepSites", "1"); }
export function leaving() {
  if (!ON_IOS) return;
  if (shared.get("keepSites")) { shared.remove("keepSites"); return; }
  if (shared.get("widgetMode") === "sites") { shared.set("widgetMode", "care"); ExtensionStorage.reloadWidget(); }
}

// C-301: the widget's JOURNEY key opens the app and leaves the tab it asked for in the App Group (Care.swift JourneyIntent);
// taken once, so the next time the app comes forward it stays where it was
export function takeOpen(): string | null {
  if (!ON_IOS) return null;
  const t = shared.get("open") ?? null;
  if (t) shared.remove("open");
  return t;
}

// C-87: buttons pressed on the home screen while the companion was out of reach, sent in order once it answers.
// C-738: the send had been commented out (the comment ran over it), so the app emptied the queue and sent nothing; now each
// is sent oldest first and taken off as it goes, and the first that fails stops it, it and those after staying kept. It
// waits while the widget is sending (the "sending" lease, Shared.swift claimSending), so no press is sent twice.
type Kept = { path: string; at?: string; id?: string };
const readKept = (): Kept[] => { try { return JSON.parse(shared.get("queue") ?? "[]"); } catch { return []; } };
const same = (a: Kept, b: Kept) => (a.id && b.id ? a.id === b.id : a.path === b.path && a.at === b.at);
export async function sendWidgetKept(api: <T>(path: string, body?: unknown) => Promise<T>) {
  if (!ON_IOS || !readKept().length) return;
  const lease = shared.get("sending");
  if (lease && Date.now() - Date.parse(lease) < 60_000) return;
  shared.set("sending", new Date().toISOString().replace(/\.\d{3}Z$/, "Z"));   // as Swift's ISO8601DateFormatter reads it
  try {
    for (let k = readKept()[0]; k; k = readKept()[0]) {
      if (CARE.test(k.path)) { try { await api(k.path, k.id ? { press: k.id, at: k.at } : {}); } catch { break; } }   // counted once (routes.ts)
      shared.set("queue", JSON.stringify(readKept().filter((x) => !same(x, k))));
    }
  } finally { shared.remove("sending"); }
  ExtensionStorage.reloadWidget();
}

// C-122: a care pressed in the app while the companion was out of reach joins the widget's kept presses, so it is sent
// with them (sendWidgetKept) the next time the companion answers -- the same queue, in the shape Shared.keep writes.
export function keepForLater(care: "feed" | "water" | "train" | "sleep") {
  if (!ON_IOS) return;
  const q = readKept();
  q.push({ path: `/api/daemon/${care}`, at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"), id: pressId() });
  shared.set("queue", JSON.stringify(q));
}

// C-111: the phone hosting on its own. The widget cannot run the companion's rules, so the app draws it: the daemon the
// widget hosts, its day and its picture, kept in the App Group as one snapshot. Its buttons are kept there too (C-87's
// queue), counted on top of the snapshot until the app next opens and tends the daemon with them (sendWidgetKept).
type Reply = { status: number; body: any };
export async function hostAlone(on: boolean) {
  if (!ON_IOS) return;
  shared.set("server", undefined); shared.set("token", undefined); shared.set("away", undefined); shared.set("snapshot", undefined);
  shared.set("alone", on ? "1" : undefined); shared.set("aloneSnapshot", undefined);
  shared.set("device", on ? await widgetId() : undefined);
  ExtensionStorage.reloadWidget();
}
const SINCE_2001 = 978307200;   // Swift's Date counts seconds from 2001
export async function drawAlone(local: (path: string) => Promise<Reply>) {
  if (!ON_IOS) return;
  const id = await widgetId();
  const st = await local(`/api/device/state?device=${id}`);
  const d = st.status === 200 ? st.body.daemon : null;
  const look = d?.expression?.name ?? "awake";                       // C-119: its picture in its expression's shade
  const art = d ? await local(`/api/art?party=${d.slot}${look === "awake" ? "" : `&expression=${look}`}`) : null;
  const snap = d ? { carries: true, name: d.nickname || d.name, level: d.level, word: d.life.word, fed: d.life.fed.today,
                     watered: d.life.watered.today, trained: d.life.trained, tired: d.life.tired, cue: d.life.cue ?? undefined,
                     png: art?.status === 200 ? art.body.png : undefined, artKey: `${d.artKey}/${look}`, den: d.den,   // C-113: its den
                     expr: d.expression, rest: d.life.care?.rest, sky: st.body.sky }             // C-119: its expression; C-279: its sleep; C-312: the aurora's
                 : { carries: false, name: "", level: 0, word: "", fed: 0, watered: 0, trained: false, tired: "awake" };
  shared.set("aloneSnapshot", JSON.stringify({ ...snap, at: Date.now() / 1000 - SINCE_2001 }));
  ExtensionStorage.reloadWidget();
}

// C-585: what the widget's last care press did about its sound (Care.swift CareSound.report) -- which process played it,
// the phone's volume, and any step that failed -- shown under This phone's widget, so a silent press says why
export function widgetSoundReport(): string | null {
  if (!ON_IOS) return null;
  return (shared.get("careSound") as string | undefined) ?? null;
}

// C-803: THE DAEMON SPEAKS -- the voice of a bubble with words, handed to the widget as soon as the phone has it, so its 📣
// plays at once there too (Bubble.swift); only the newest few are kept. And a bubble closed here is closed there.
export function shareBubbleVoice(id: string, b64: string) {
  if (!ON_IOS) return;
  let kept: { id: string; b64: string }[] = [];
  try { kept = JSON.parse((shared.get("bubbleVoices") as string | undefined) ?? "[]"); } catch { kept = []; }
  kept = [{ id, b64 }, ...kept.filter((k) => k.id !== id)].slice(0, 3);
  shared.set("bubbleVoices", JSON.stringify(kept));
}
export function closeBubbleOnWidget(id: string) {
  if (!ON_IOS) return;
  let ids: string[] = [];
  try { ids = JSON.parse((shared.get("bubblesClosed") as string | undefined) ?? "[]"); } catch { ids = []; }
  shared.set("bubblesClosed", JSON.stringify([id, ...ids.filter((x) => x !== id)].slice(0, 40)));
  ExtensionStorage.reloadWidget();
}
