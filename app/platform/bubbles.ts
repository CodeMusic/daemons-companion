// C-803: THE DAEMON SPEAKS, on the phone -- the bubbles the companion says are showing and coming
// (server/src/damagotchi/bubbles.ts), each drawn the moment it is due without asking again, and the voice of any that
// has words fetched and kept on this phone BEFORE its 📣 shimmers or its speech key shows, so a tap plays at once.
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import type { Bubble, Heard } from "../../server/src/damagotchi/bubbles";
import { api, ON_PHONE, WIDGET } from "./net";
import { keepVoice, keptVoice } from "./voiceFile";

export type Shown = Bubble & { voice: boolean };
export type { Heard };
type Answer = { now: Shown | null; next: Shown[] };

const voiceWords = (id: string) => `bubble:${id}`;
const closed = new Set<string>();                   // closed here: gone at once, whatever the companion says next
const fetching = new Map<string, Promise<string | null>>();
const heard = new Set<() => void>();
const changed = () => heard.forEach((f) => f());
let list: Shown[] = [];

/** the voice of a bubble with words, if this phone has it: a file's uri on the phone, the voice itself on the site */
const onSite = new Map<string, string>();
export function bubbleVoice(id: string): string | null {
  if (!ON_PHONE) return onSite.get(id) ?? null;
  return keptVoice(voiceWords(id))?.uri ?? null;
}

// fetched once, kept, and handed to the widget so its 📣 plays at once too
function fetchVoice(b: Shown): Promise<string | null> {
  if (!b.voice || bubbleVoice(b.id)) return Promise.resolve(bubbleVoice(b.id));
  let p = fetching.get(b.id);
  if (!p) {
    p = api<{ audioBase64?: string }>(`/api/daemon/bubble/voice?id=${encodeURIComponent(b.id)}`).then((r) => {
      if (!r.audioBase64) return null;
      if (ON_PHONE) keepVoice(voiceWords(b.id), r.audioBase64); else onSite.set(b.id, `data:audio/mpeg;base64,${r.audioBase64}`);
      try { WIDGET?.shareBubbleVoice(b.id, r.audioBase64); } catch { /* an older build */ }
      changed();
      return bubbleVoice(b.id);
    }).catch(() => null).finally(() => fetching.delete(b.id));
    fetching.set(b.id, p);
  }
  return p;
}

let asking: Promise<void> | null = null;
export function lookAgain(): Promise<void> {
  asking ??= api<Answer>("/api/daemon/bubble").then((r) => {
    const all = [...(r.now ? [r.now] : []), ...r.next];
    if (JSON.stringify(all) !== JSON.stringify(list)) { list = all; changed(); }
    for (const b of all) void fetchVoice(b);         // every one with words, ahead of its time
  }).catch(() => {}).finally(() => { asking = null; });
  return asking;
}

const showing = (b: Shown, t: number) => Date.parse(b.from) <= t && t < Date.parse(b.until) && !closed.has(b.id);

/** the bubble showing now, if any; a speech key only once its voice is on this phone */
export function bubbleNow(t = Date.now()): (Shown & { ready: boolean }) | null {
  for (const b of list) {
    if (!showing(b, t)) continue;
    const ready = !!bubbleVoice(b.id);
    if (b.kind === "speak" && !ready) continue;
    return { ...b, ready };
  }
  return null;
}

export function closeBubble(id: string) {
  closed.add(id); changed();
  api("/api/daemon/bubble/close", { id }).catch(() => {});
  try { WIDGET?.closeBubbleOnWidget(id); } catch { /* an older build */ }
}
export function playedBubble(id: string) { api("/api/daemon/bubble/played", { id }).catch(() => {}); }

/** the bubble showing now, drawn again the moment one comes or goes, and asked of the companion every few minutes */
export function useBubble() {
  const [, again] = useState(0);
  useEffect(() => {
    const f = () => again((n) => n + 1);
    heard.add(f);
    void lookAgain();
    const poll = setInterval(() => void lookAgain(), 4 * 60_000);
    const app = AppState.addEventListener("change", (s) => { if (s === "active") void lookAgain(); });
    return () => { heard.delete(f); clearInterval(poll); app.remove(); };
  }, []);
  // the next edge -- one appearing or going -- redraws it on time, to the second
  useEffect(() => {
    const t = Date.now();
    const edges = list.flatMap((b) => [Date.parse(b.from), Date.parse(b.until)]).filter((x) => x > t);
    if (!edges.length) return;
    const k = setTimeout(() => again((n) => n + 1), Math.min(...edges) - t + 50);
    return () => clearTimeout(k);
  });
  return bubbleNow();
}

/** what it has said, newest first (DAEMON > MESSAGES) */
export const bubblesHeard = () => api<{ heard: Heard[] }>("/api/daemon/bubbles").then((r) => r.heard);
