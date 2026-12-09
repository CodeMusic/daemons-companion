// C-795: the microphone -- said, heard, and put in the box to be read over: never sent by itself (sound/dictation.ts, given this phone's
// recorder). A sound asked for ends it too, and what was said is kept. Heard no further than THE MIND's ring (mesh.ts meshHear).
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { chatSound } from "../../platform/chatVoice";
import { fileBase64 } from "../../platform/files";
import { meshHear } from "../../platform/mesh";
import { Dictation } from "../../sound/dictation";

export function useDictation(onWords: (words: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const put = useRef(onWords);
  useEffect(() => { put.current = onWords; });
  const d = useMemo(() => new Dictation({
    allowed: async () => (await requestRecordingPermissionsAsync()).granted,
    ready: async () => { await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }); await recorder.prepareToRecordAsync(); },
    record: () => recorder.record(),
    quiet: async () => {
      try { await recorder.stop(); } catch { /* not recording, or gone with its screen (C-440) */ }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    },
    hear: async () => { const uri = recorder.uri; return uri ? meshHear(uri, () => fileBase64(uri), { chat: true }) : ""; },
    put: (words) => put.current(words),
    hush: () => chatSound.stop(),
  }), [recorder]);
  useEffect(() => {
    d.here(true); chatSound.before.add(d.before);
    return () => { d.here(false); chatSound.before.delete(d.before); };
  }, [d]);
  return { ...useSyncExternalStore(d.subscribe, d.look, d.look), press: d.press, clear: d.clear };
}
