// A talk with the daemon, held: let go and it is heard, thought about and answered. One talk, two places to hold -- TALK's
// own key (TalkCard) and the daemon itself in its den (LifeCard, C-684).
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { type ReactNode, useRef, useState } from "react";
import { fileBase64 } from "../platform/files";
import { meshTalk, trailSaid } from "../platform/mesh";   // C-307
import { keepStreamed, keepVoice } from "../platform/voiceFile";
import { useVoice } from "../shared/ui/useVoice";   // C-752: TALK's voice, which the LIBRARY and THE MIND play too
import { Spoken } from "../state/types";

const SHORTEST_MS = 400;   // shorter than this nothing was said: a thumb resting before a scroll

export type Talk = ReturnType<typeof useTalk>;
export function useTalk(name: string) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const speak = useVoice();
  const [state, setState] = useState<"" | "listening" | "thinking">("");
  const [said, setSaid] = useState<Spoken | null>(null);
  const [trail, setTrail] = useState("");   // C-307: which minds took part
  const [heard, setHeard] = useState<{ uri: string } | null>(null);   // the answer's voice, kept on the phone to hear again
  const answered = (r: Spoken) => {
    const f = r.audioBase64 && r.answer ? keepVoice(`talk:${r.answer}`, r.audioBase64) : null;
    setHeard(f); speak(f ?? r.audioBase64);
  };
  // C-317: a streamed answer played as it comes, and kept whole once it has all come, to hear again
  const streamed = (answer: string, stream: string) => {
    setHeard(null); speak({ stream });
    keepStreamed(`talk:${answer}`, stream).then((f) => { if (f) setHeard(f); });
  };
  // held is the finger, step is how far this talk has come. Let go before the microphone is ready (its permission asked, the
  // first time) and nothing is recorded: the recorder is never left running with no finger to stop it.
  const held = useRef(false), step = useRef<"idle" | "starting" | "on" | "thinking">("idle"), turn = useRef(0), began = useRef(0);
  // Put away unrecorded: stopped, so the next hold may prepare it again (Android refuses a recorder already prepared).
  const putAway = async () => {
    await recorder.stop().catch(() => {});
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  };
  const idle = () => { step.current = "idle"; setState(""); };
  const failed = (e: unknown) => setSaid({ error: (e as Error).message });
  const start = async () => {
    if (step.current !== "idle") return;
    held.current = true; step.current = "starting";
    try {
      const ok = await requestRecordingPermissionsAsync();
      if (!ok.granted) { setSaid({ error: "The microphone is off for this app (Settings, then DAEMONS)." }); return idle(); }
      if (!held.current) return idle();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!held.current) { await putAway(); return idle(); }
      recorder.record(); turn.current++; began.current = Date.now(); step.current = "on"; setState("listening");
    } catch (e) { failed(e); await putAway(); idle(); }
  };
  const stop = async () => {
    held.current = false;
    if (step.current !== "on") return;
    step.current = "thinking";
    const mine = turn.current;
    const still = () => turn.current === mine && step.current !== "starting";   // not held again since
    if (Date.now() - began.current < SHORTEST_MS) { await putAway(); return idle(); }   // a touch, not a talk
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri;
      if (!uri) return idle();
      setState("thinking");
      // C-307: THE MIND -- heard, thought and said by whichever minds the ring allows; the words shown as soon as thought
      const r = await meshTalk({ kind: "talk", name, recording: uri, audioBase64: () => fileBase64(uri), audioMime: "audio/mp4" });
      setSaid(r); setTrail(trailSaid(r.trail)); idle();   // it may be held again while its voice is made
      const v = await r.voice;
      if (!still()) return;                               // held again since: not talked over
      setTrail(trailSaid(r.trail));
      if (v?.stream && r.answer) streamed(r.answer, v.stream);
      else if (v?.audioBase64) answered({ ...r, audioBase64: v.audioBase64 });
    } catch (e) { if (still()) { failed(e); idle(); } }
  };
  return { name, state, said, trail, heard, speak, start, stop };
}

/** Where a phone can talk: its one talk, handed to what is drawn inside. */
export function Talking({ name, children }: { name: string; children: (t: Talk) => ReactNode }) { return <>{children(useTalk(name))}</>; }
