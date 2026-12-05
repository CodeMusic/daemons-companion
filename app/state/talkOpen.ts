// C-739: TALK asked for -- from the lock screen's TALK, a lock-screen key set to TALK, or the widget -- opens the wave
// (shared/ui/TalkWave.tsx) over whatever is showing.
import { useEffect, useState } from "react";

let open = false;
const heard = new Set<(on: boolean) => void>();
export function openTalk() { open = true; heard.forEach((f) => f(true)); }
export function closeTalk() { open = false; heard.forEach((f) => f(false)); }
export function useTalkOpen(): boolean {
  const [on, setOn] = useState(open);
  useEffect(() => { heard.add(setOn); return () => { heard.delete(setOn); }; }, []);
  return on;
}
