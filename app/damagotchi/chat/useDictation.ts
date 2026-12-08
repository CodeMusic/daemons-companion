// C-795: 🎤 -- said, heard, and put in the box to be read over: never sent by itself. Tapped to begin and again to end. Heard by
// THE MIND (mesh.ts meshHear), which under ONLY THIS PHONE never lets the recording leave it. Every word DRAFT.
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { chatSound } from "../../platform/chatVoice";
import { fileBase64 } from "../../platform/files";
import { meshHear } from "../../platform/mesh";

const MOST_MS = 60_000;

export function useDictation(onWords: (words: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState<"" | "listening" | "hearing">(""), [why, setWhy] = useState("");
  const on = useRef({ step: "idle" as "idle" | "starting" | "on" | "hearing", here: true, timer: undefined as ReturnType<typeof setTimeout> | undefined }).current;
  const put = useRef(onWords);
  useEffect(() => { put.current = onWords; });
  const quiet = useCallback(async () => {
    clearTimeout(on.timer);
    try { await recorder.stop(); } catch { /* not recording, or gone with its screen (C-440) */ }
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  }, [recorder, on]);
  useEffect(() => {
    on.here = true;
    return () => { on.here = false; if (on.step === "starting" || on.step === "on") void quiet(); };
  }, [on, quiet]);
  const idle = () => { on.step = "idle"; if (on.here) setState(""); };

  const end = async () => {
    if (on.step !== "on") return;
    on.step = "hearing"; setState("hearing");
    try {
      await quiet();
      const uri = on.here ? recorder.uri : null;
      const words = uri ? await meshHear(uri, () => fileBase64(uri)) : "";
      if (words) put.current(words); else if (on.here) setWhy("Nothing was heard.");
    } catch (e) { if (on.here) setWhy((e as Error).message); }
    idle();
  };
  const begin = async () => {
    if (on.step !== "idle") return;
    on.step = "starting"; setWhy(""); chatSound.stop();
    try {
      const ok = await requestRecordingPermissionsAsync();
      if (!on.here) return idle();
      if (!ok.granted) { setWhy("The microphone is off for this app (Settings, then DAEMONS)."); return idle(); }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!on.here) { await quiet(); return idle(); }
      recorder.record();
      on.step = "on"; setState("listening");
      on.timer = setTimeout(() => { void end(); }, MOST_MS);
    } catch (e) { if (on.here) setWhy((e as Error).message); await quiet(); idle(); }
  };
  return { state, why, press: () => { void (on.step === "on" ? end() : begin()); } };
}
