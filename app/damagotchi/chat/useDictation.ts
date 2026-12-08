// C-795: 🎤 -- said, heard, and put in the box to be read over: never sent by itself. Tapped to begin and again to end; a sound
// asked for ends it too, and what was said is kept. Heard no further than THE MIND's ring (mesh.ts meshHear). Every word DRAFT.
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { chatSound } from "../../platform/chatVoice";
import { fileBase64 } from "../../platform/files";
import { meshHear } from "../../platform/mesh";

const MOST_MS = 60_000;

export function useDictation(onWords: (words: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState<"" | "listening" | "hearing">(""), [why, setWhy] = useState("");
  const on = useRef({ step: "idle" as "idle" | "starting" | "on" | "hearing", here: true, cut: false, begun: Promise.resolve(), timer: undefined as ReturnType<typeof setTimeout> | undefined }).current;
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

  const hear = async () => {
    try {
      const uri = on.here ? recorder.uri : null;
      const words = uri ? await meshHear(uri, () => fileBase64(uri)) : "";
      if (words) put.current(words); else if (on.here) setWhy("Nothing was heard.");
    } catch (e) { if (on.here) setWhy((e as Error).message); }
    idle();
  };
  /** over when the recording is, not yet when it has been heard */
  const end = async () => {
    if (on.step !== "on") return;
    on.step = "hearing"; setState("hearing");
    await quiet();
    void hear();
  };
  const start = async () => {
    on.step = "starting"; on.cut = false; setWhy(""); chatSound.stop();
    const left = () => !on.here || on.cut;
    try {
      const ok = await requestRecordingPermissionsAsync();
      if (left()) return idle();
      if (!ok.granted) { setWhy("The microphone is off for this app (Settings, then DAEMONS)."); return idle(); }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (left()) { await quiet(); return idle(); }
      recorder.record();
      on.step = "on"; setState("listening");
      on.timer = setTimeout(() => { void end(); }, MOST_MS);
    } catch (e) { if (on.here) setWhy((e as Error).message); await quiet(); idle(); }
  };
  const begin = () => { if (on.step === "idle") on.begun = start(); };
  // a sound is about to be made, which would cut the recording off: it is ended first
  const over = useRef(end);
  useEffect(() => { over.current = end; });
  useEffect(() => {
    const before = async () => { if (on.step === "starting") { on.cut = true; await on.begun; } await over.current(); };
    chatSound.before.add(before);
    return () => { chatSound.before.delete(before); };
  }, [on]);
  return { state, why, press: () => { if (on.step === "on") void end(); else begin(); } };
}
