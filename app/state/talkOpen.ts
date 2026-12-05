// C-739: TALK asked for -- from the lock screen's TALK, a lock-screen key set to TALK, or the widget -- opens the wave
// (shared/ui/TalkWave.tsx) over whatever is showing.
import { useEffect, useState } from "react";

let open = false, seed: string | null = null;
const heard = new Set<(on: boolean) => void>();
export function openTalk(words?: string) { seed = words ?? null; open = true; heard.forEach((f) => f(true)); }
/** C-739: what the lock screen heard, to be done as the wave opens -- taken once */
export function takeSeed(): string | null { const s = seed; seed = null; return s; }
export function closeTalk() { open = false; heard.forEach((f) => f(false)); }
export function useTalkOpen(): boolean {
  const [on, setOn] = useState(open);
  useEffect(() => { heard.add(setOn); return () => { heard.delete(setOn); }; }, []);
  return on;
}
