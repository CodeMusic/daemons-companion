// C-739 (the user, 2026-12-04: "a wave pattern allowing u to speak, then it is processed like speaking to the daemon and
// u hear the response ... it would remember context such that you could have a real conversation"): TALK, full screen.
// It listens at once -- the wave is what the microphone hears -- and stops on a breath of quiet after you speak (or a tap,
// or half a minute). What was heard is read for a trigger word first (server/src/shared/voicecommands.ts): paint or draw,
// sing about, sing along or sing your song (about ...), open, dream; anything else is said to the daemon through THE MIND
// (meshTalk), which keeps the thread, and its answer is spoken. Then it listens again. Two turns with nothing said, or ✕,
// end it. Opened from the lock screen's TALK, a lock-screen key set to TALK, or the widget. Every word DRAFT.
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable } from "../pad/native";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { fileBase64 } from "../../platform/files";
import { Text, XStack, YStack } from "../pad/controls";
import { command } from "../../../server/src/shared/voicecommands";
import { SPOKEN_PLACES } from "../../state/places";
import { closeTalk, takeSeed, useTalkOpen } from "../../state/talkOpen";
import { meshHear, meshTalk } from "../../platform/mesh";
import { run, stopSinging } from "../../platform/commandsRun";
import { voiceFile } from "../../platform/voiceFile";
import { followVoice } from "../../sound/speaking";
import { jingle } from "../../sound/jingles";
import { api, ON_PHONE } from "../../platform/net";
import { playerId } from "../../state/data";
import type { TABS } from "../../state/types";

const QUIET_DB = -38, ENOUGH_QUIET_MS = 1200, MOST_MS = 30000, FIRST_WORD_MS = 8000, BARS = 40;
type Stage = "listening" | "hearing" | "thinking" | "answering" | "ended";

export function TalkWave({ setTab }: { setTab: (t: (typeof TABS)[number]) => void }) {
  const open = useTalkOpen();
  if (!open || !ON_PHONE) return null;
  return <Wave setTab={setTab} />;
}

function Wave({ setTab }: { setTab: (t: (typeof TABS)[number]) => void }) {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 80);
  const voice = useAudioPlayer(null);
  const [stage, setStage] = useState<Stage>("listening");
  const [heard, setHeard] = useState(""), [said, setSaid] = useState(""), [why, setWhy] = useState("");
  const [name, setName] = useState("Your daemon");
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const turn = useRef({ t0: 0, spoke: false, quietSince: 0, empty: 0, alive: true });

  const end = () => {
    turn.current.alive = false;
    try { recorder.stop(); } catch { /* not recording */ }
    stopSinging(); jingle("close"); closeTalk();
  };

  const listen = async () => {
    if (!turn.current.alive) return;
    const ok = await requestRecordingPermissionsAsync();
    if (!ok.granted) { setWhy("The microphone is off for this app (Settings, then DAEMONS)."); setStage("ended"); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync(); recorder.record();
    Object.assign(turn.current, { t0: Date.now(), spoke: false, quietSince: 0 });
    setStage("listening");
  };

  // a turn heard: read for a trigger word, else said to the daemon; then listen again
  const heardTurn = async () => {
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    const uri = recorder.uri;
    if (!turn.current.spoke || !uri) {
      if (++turn.current.empty >= 2) { setStage("ended"); setWhy("Nothing heard for a while. Tap to talk again."); return; }
      return listen();
    }
    turn.current.empty = 0;
    setStage("hearing"); setSaid(""); setWhy("");
    try {
      const words = await meshHear(uri, () => fileBase64(uri));
      if (!words) { setWhy("Nothing was heard."); return listen(); }
      return answer(words);
    } catch (e) {
      setWhy((e as Error).message); setStage("ended");
    }
  };
  // what was said: a trigger word done, or said to the daemon and its answer spoken; then listen again
  const answer = async (words: string) => {
    try {
      setHeard(words);
      const cmd = command(words, SPOKEN_PLACES);
      setStage("thinking");
      if (cmd.kind !== "talk") {
        const done = await run(cmd, { name, setTab, close: end });
        if (!turn.current.alive) return;
        setSaid(done.line); setStage("answering");
        await new Promise((ok) => setTimeout(ok, Math.max(2500, done.ms ?? 0)));
        return listen();
      }
      const r = await meshTalk({ kind: "talk", name, text: words });
      if (!turn.current.alive) return;
      setSaid(r.answer ?? r.error ?? ""); setStage("answering");
      const v = await r.voice;
      const uri2 = v?.stream ?? (v?.audioBase64 ? voiceFile("talkwave", v.audioBase64).uri : null);
      if (uri2) {
        voice.replace({ uri: uri2 }); voice.play(); followVoice(voice);
        await finished(voice);
      } else await new Promise((ok) => setTimeout(ok, 2500));
      return listen();
    } catch (e) {
      setWhy((e as Error).message); setStage("ended");
    }
  };

  useEffect(() => {
    playerId().then((id) => api<{ daemon?: { nickname?: string; name?: string } | null }>(`/api/device/state?device=${encodeURIComponent(id)}`))
      .then((st) => { const d = st.daemon; if (d) setName(d.nickname || d.name || "Your daemon"); }).catch(() => {});
    jingle("talk");
    const seeded = takeSeed();                  // heard on the lock screen, done here
    if (seeded) answer(seeded); else listen();
    return () => { turn.current.alive = false; try { recorder.stop(); } catch { /* stopped */ } };
  }, []);

  // the wave, and the quiet that ends a turn
  useEffect(() => {
    if (stage !== "listening" || !state.isRecording) return;
    const db = state.metering ?? -160, now = Date.now(), t = turn.current;
    setLevels((l) => [...l.slice(1), Math.max(0, Math.min(1, (db + 60) / 60))]);
    if (db > QUIET_DB) { t.spoke = true; t.quietSince = 0; } else if (!t.quietSince) t.quietSince = now;
    if ((t.spoke && t.quietSince && now - t.quietSince >= ENOUGH_QUIET_MS) || (!t.spoke && now - t.t0 >= FIRST_WORD_MS) || now - t.t0 >= MOST_MS)
      { setStage("hearing"); heardTurn(); }
  }, [state.durationMillis]);

  const line = stage === "listening" ? `${name} is listening…` : stage === "hearing" ? "…" : stage === "thinking" ? `${name} is thinking…`
    : stage === "ended" ? "" : "";
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={end}>
      <YStack flex={1} backgroundColor="#0b0d14" paddingTop={56} paddingHorizontal={22} paddingBottom={40}>
        <XStack justifyContent="space-between" alignItems="center">
          <Text fontFamily="$mono" fontSize={12} letterSpacing={2} color="#8b90a0">{`TALK WITH ${name.toUpperCase()}`}</Text>
          <Pressable onPress={end} accessibilityRole="button" accessibilityLabel="close" hitSlop={12}>
            <Text fontSize={20} color="#c9ccd3">✕</Text>
          </Pressable>
        </XStack>
        <YStack flex={1} justifyContent="center" gap={22}>
          <Pressable onPress={() => { if (stage === "listening") { setStage("hearing"); heardTurn(); } else if (stage === "ended") { turn.current.empty = 0; listen(); } }}
                     accessibilityRole="button" accessibilityLabel={stage === "listening" ? "done speaking" : "talk"}>
            <XStack height={140} alignItems="center" justifyContent="center" gap={3}>
              {levels.map((v, i) => (
                <YStack key={i} width={5} borderRadius={3} backgroundColor={stage === "listening" ? "#8fd3ff" : "#3a4256"}
                        height={Math.max(4, (stage === "listening" ? v : 0.08 + 0.06 * Math.sin(i / 2)) * 130)} />))}
            </XStack>
          </Pressable>
          {line ? <Text textAlign="center" fontFamily="$mono" fontSize={13} letterSpacing={1} color="#8b90a0">{line}</Text> : null}
          {heard ? <Text textAlign="center" fontSize={15} color="#8b90a0">{`“${heard}”`}</Text> : null}
          {said ? <Text textAlign="center" fontSize={19} lineHeight={27} color="#eef0f5">{said}</Text> : null}
          {why ? <Text textAlign="center" fontSize={13} color="#c98b8b">{why}</Text> : null}
        </YStack>
        <Text textAlign="center" fontFamily="$mono" fontSize={10} letterSpacing={1} color="#5b6170">
          {stage === "ended" ? "TAP THE WAVE TO TALK AGAIN" : "PAINT · SING ABOUT · SING YOUR SONG · OPEN · DREAM"}
        </Text>
      </YStack>
    </Modal>
  );
}

// until a player has played its sound through (or a minute)
function finished(p: ReturnType<typeof useAudioPlayer>): Promise<void> {
  return new Promise((ok) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      let playing = false, at = 0;
      try { playing = p.playing; at = p.currentTime; } catch { /* released */ }
      if ((!playing && at > 0) || Date.now() - t0 > 60000 || (!playing && Date.now() - t0 > 4000)) { clearInterval(iv); ok(); }
    }, 300);
  });
}
