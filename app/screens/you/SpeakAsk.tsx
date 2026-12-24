// C-586 (the user, 2026-11-26: "In YOU, under each MARK's and each root's symbol and title: a play button in the voice the
// INDEX grew ... and press and hold to ask a question with the MARK or root as context. On release a dialog shows three
// dots: red while thinking, blue while making the voice, purple while speaking; then a purple play button to hear it
// again"): a MARK or a root speaks. HEAR IT reads its lesson in the INDEX voice (POST /api/ai/speak), a piece at a time;
// HOLD TO ASK records a question on the phone (typed on the site, which may not record), and on letting go the dialog
// asks the hub (POST /api/ai/ask-about, the MARK or root as context), then the INDEX voice says the answer. Every word DRAFT.
import { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import { Modal, Pressable } from "../../shared/pad/native";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from "expo-audio";
import { fileBase64 } from "../../platform/files";
import { Input, Text, XStack, YStack } from "../../shared/pad/controls";
import { apiLater, ON_PHONE } from "../../platform/net";
import { readingVoice } from "../../platform/voiceFile";
import type { Spoken } from "../../state/types";
import { Card, Eyebrow, Small } from "../../shared/ui/ui";

const RED = "#e0524a", BLUE = "#4f86e0", PURPLE = "#9b5fe0";
type Phase = "thinking" | "voicing" | "speaking" | "done";
const COLOUR: Record<Phase, string> = { thinking: RED, voicing: BLUE, speaking: PURPLE, done: PURPLE };

/** The INDEX voice for some words, as a uri to play: kept on the phone, straight from the hub on the site. */
async function indexVoice(text: string): Promise<string | null> {
  if (ON_PHONE) return (await readingVoice({ text }))?.uri ?? null;
  const s = await apiLater<Spoken & { audioMime?: string }>("/api/ai/speak", { text });
  return s.audioBase64 ? `data:${s.audioMime ?? "audio/wav"};base64,${s.audioBase64}` : null;
}
// what is said, in pieces the voice takes at once (as READ ALOUD cuts them)
const pieces = (text: string, max = 520) => {
  const out: string[] = []; let cur = "";
  for (const s of text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]*\s*/g) ?? [text]) {
    if ((cur + s).length > max && cur) { out.push(cur.trim()); cur = ""; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};

function useSay() {
  const player = useAudioPlayer(null);
  const run = useRef(0);
  const ended = () => new Promise<void>((done) => {
    const sub = player.addListener("playbackStatusUpdate", (s) => { if (s.didJustFinish) { sub.remove(); done(); } });
  });
  useEffect(() => () => { run.current++; }, []);
  const stop = () => { run.current++; try { player.pause(); } catch { /* gone */ } };
  /** Say it: `onVoiced` once the first piece's voice is made (it is speaking from then). False if no voice came. */
  const say = async (text: string, onVoiced?: () => void): Promise<boolean> => {
    const mine = ++run.current, ps = pieces(text);
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    let coming = ps.length ? indexVoice(ps[0]) : null, any = false;
    for (let i = 0; i < ps.length && run.current === mine; i++) {
      const uri = coming ? await coming.catch(() => null) : null;
      coming = i + 1 < ps.length ? indexVoice(ps[i + 1]) : null;
      if (!uri || run.current !== mine) break;
      if (!any) { any = true; onVoiced?.(); }
      player.replace({ uri }); player.play();
      await ended();
    }
    return any;
  };
  return { say, stop };
}

function Dots({ phase }: { phase: Phase }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(t, { toValue: 3, duration: 1200, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [t]);
  const c = COLOUR[phase];
  return (
    <XStack gap={10} justifyContent="center" paddingVertical={14}>
      {[0, 1, 2].map((k) => (
        <Animated.View key={k} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: c,
          opacity: phase === "done" ? 0.5 : t.interpolate({ inputRange: [0, k, k + 0.5, k + 1, 3], outputRange: [0.3, 0.3, 1, 0.3, 0.3], extrapolate: "clamp" }) }} />
      ))}
    </XStack>
  );
}

export function SpeakAsk({ kind, i, title, words }: { kind: "mark" | "root"; i: number; title: string; words: string[] }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const reading = useSay(), answering = useSay();
  const [hearing, setHearing] = useState(false);
  const [listening, setListening] = useState(false);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("thinking");
  const [said, setSaid] = useState<{ heard?: string | null; answer?: string | null; error?: string | null } | null>(null);
  const [typed, setTyped] = useState("");

  const hear = async () => {
    if (hearing) { reading.stop(); setHearing(false); return; }
    setHearing(true);
    try { await reading.say(`${title}. ${words.join(" ")}`); } finally { setHearing(false); }
  };
  const ask = async (q: { text?: string; audioBase64?: string }) => {
    setOpen(true); setPhase("thinking"); setSaid(null);
    try {
      const r = await apiLater<{ heard?: string | null; answer?: string | null; error?: string | null }>("/api/ai/ask-about",
        { about: { kind, i }, ...q, ...(q.audioBase64 ? { audioMime: "audio/mp4" } : {}) });
      setSaid(r);
      if (!r.answer) { setPhase("done"); return; }
      setPhase("voicing");
      const spoke = await answering.say(r.answer, () => setPhase("speaking"));
      setPhase("done");
      if (!spoke) setSaid({ ...r, error: "The INDEX voice did not come; the answer is here to read." });   // DRAFT
    } catch (e) { setSaid({ error: (e as Error).message }); setPhase("done"); }
  };
  const start = async () => {
    if (!ON_PHONE) return;
    const ok = await requestRecordingPermissionsAsync();
    if (!ok.granted) { setOpen(true); setPhase("done"); setSaid({ error: "The microphone is off for this app (Settings, then DAEMONS)." }); return; }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync(); recorder.record(); setListening(true);
  };
  const stop = async () => {
    if (!listening) return;
    setListening(false);
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) return;
    void ask({ audioBase64: await fileBase64(recorder.uri) });
  };
  const close = () => { answering.stop(); setOpen(false); };

  return (
    <YStack gap={6} marginVertical={4}>
      <XStack gap={8} alignItems="center" flexWrap="wrap">
        <Pressable onPress={() => void hear()} accessibilityLabel={hearing ? "stop" : `hear ${title}`}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: PURPLE, alignItems: "center", justifyContent: "center" }}>
            <Text color="#fff" fontSize={14}>{hearing ? "■" : "▶"}</Text>
          </View>
        </Pressable>
        {ON_PHONE ? (
          <Pressable onPressIn={() => void start()} onPressOut={() => void stop()} accessibilityLabel="press and hold to ask">
            <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 17, borderWidth: 1, borderColor: PURPLE,
                           backgroundColor: listening ? PURPLE : "transparent" }}>
              <Text fontFamily="$mono" fontSize={12} letterSpacing={1.2} color={listening ? "#fff" : "$color12"}>
                {listening ? "LISTENING… LET GO TO ASK" : "PRESS AND HOLD TO ASK"}
              </Text>
            </View>
          </Pressable>
        ) : (
          <XStack gap={6} alignItems="center" flex={1} minWidth={220}>
            <Input flex={1} size="$3" value={typed} onChangeText={setTyped} placeholder={`Ask ${title} a question`}
                   onSubmitEditing={() => { if (typed.trim()) { void ask({ text: typed }); setTyped(""); } }} />
            <Pressable onPress={() => { if (typed.trim()) { void ask({ text: typed }); setTyped(""); } }} accessibilityLabel="ask">
              <Text fontFamily="$mono" fontSize={12} letterSpacing={1.2} color="$color12">ASK ›</Text>
            </Pressable>
          </XStack>
        )}
      </XStack>
      {open ? (
        <Modal transparent animationType="fade" onRequestClose={close}>
          <Pressable onPress={close} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 16 }}>
            <Pressable onPress={() => {}} style={{ maxWidth: 520, width: "100%", alignSelf: "center" }}>
              <Card>
                <XStack justifyContent="space-between" alignItems="center">
                  <Eyebrow>{`ASKED OF ${title.toUpperCase()}`}</Eyebrow>
                  <Text fontSize={22} color="$color11" cursor="pointer" role="button" aria-label="close" onPress={close} paddingHorizontal={6}>✕</Text>
                </XStack>
                {said?.heard ? <Small color="$color10">{`“${said.heard}”`}</Small> : null}
                {said?.error && phase === "done" ? null : <Dots phase={phase} />}
                <Text textAlign="center" fontSize={13} color="$color10">
                  {phase === "thinking" ? "Thinking…" : phase === "voicing" ? "Making the voice…" : phase === "speaking" ? "Speaking…" : ""}
                </Text>
                {said?.answer && phase !== "thinking" ? <Text fontSize={16} lineHeight={24} color="$color12">{said.answer}</Text> : null}
                {said?.error ? <Small color="$color8">{said.error}</Small> : null}
                {phase === "done" && said?.answer ? (
                  <XStack justifyContent="center" marginTop={10}>
                    <Pressable accessibilityLabel="hear it again" onPress={() => { setPhase("voicing"); void answering.say(said.answer!, () => setPhase("speaking")).then(() => setPhase("done")); }}>
                      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: PURPLE, alignItems: "center", justifyContent: "center" }}>
                        <Text color="#fff" fontSize={20}>▶</Text>
                      </View>
                    </Pressable>
                  </XStack>
                ) : null}
              </Card>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </YStack>
  );
}
