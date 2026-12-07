// TALK: hold to speak to it, and it answers in its voice. (C-753: out of Daemon.tsx.)
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { fileBase64 } from "../platform/files";
import { keepStreamed, keepVoice } from "../platform/voiceFile";
import { useState } from "react";
import { Button, Text } from "tamagui";
import { useVoice } from "../shared/ui/useVoice";   // C-752: TALK's voice, which the LIBRARY and THE MIND play too
import { Spoken } from "../state/types";
import { Action, Card, Eyebrow, Small } from "../shared/ui/ui";
import { meshTalk, trailSaid } from "../platform/mesh";   // C-307

// C-66: push to talk -- hold TALK, say something, let go. The companion hears it (speech to text on the user's own
// server), the daemon answers as itself, and the INDEX voice says it.
export function TalkCard({ ink, name }: { ink: string; name: string }) {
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
  const start = async () => {
    const ok = await requestRecordingPermissionsAsync();
    if (!ok.granted) { setSaid({ error: "The microphone is off for this app (Settings, then DAEMONS)." }); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync(); recorder.record(); setState("listening");
  };
  const stop = async () => {
    if (state !== "listening") return;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) { setState(""); return; }
    setState("thinking");
    try {
      // C-307: THE MIND -- heard, thought and said by whichever minds the ring allows; the words shown as soon as thought
      const uri = recorder.uri;
      const r = await meshTalk({ kind: "talk", name, recording: uri, audioBase64: () => fileBase64(uri), audioMime: "audio/mp4" });
      setSaid(r); setTrail(trailSaid(r.trail)); setState("");
      const v = await r.voice;
      setTrail(trailSaid(r.trail));
      if (v?.stream && r.answer) streamed(r.answer, v.stream);
      else if (v?.audioBase64) answered({ ...r, audioBase64: v.audioBase64 });
    } catch (e) { setSaid({ error: (e as Error).message }); } finally { setState(""); }
  };
  return (
    <Card borderLeftWidth={6} borderLeftColor="$color9">
      <Eyebrow>{`TALK WITH ${name}`}</Eyebrow>
      <Button onPressIn={start} onPressOut={stop} backgroundColor={state === "listening" ? "$color9" : "$color3"}
              borderColor="$color9" disabled={state === "thinking"}>
        <Text color={state === "listening" ? ink : "$color12"} fontFamily="$mono" letterSpacing={1.5}>
          {state === "listening" ? "LISTENING…" : state === "thinking" ? "THINKING…" : "HOLD TO TALK"}
        </Text>
      </Button>
      {said?.heard ? <Small color="$color10">{`“${said.heard}”`}</Small> : null}
      {said?.answer ? <Text fontSize={16} lineHeight={24} color="$color12">{said.answer}</Text> : null}
      {said?.answer && trail ? <Small color="$color8">{trail}</Small> : null}{/* C-307, DRAFT */}
      {heard && state === "" ? <Action label="HEAR IT AGAIN" ink={ink} onPress={() => speak(heard)} /> : null}{/* DRAFT */}
      {said?.error ? <Small color="$color8">{said.error}</Small> : null}
    </Card>
  );
}
